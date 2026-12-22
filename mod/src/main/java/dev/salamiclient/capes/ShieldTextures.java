package dev.salamiclient.capes;

import com.mojang.blaze3d.platform.NativeImage;
import dev.salamiclient.SalamiClient;
import dev.salamiclient.cosmetics.ShieldCatalog.Shield;
import dev.salamiclient.render.Textures;
import net.minecraft.client.Minecraft;
import net.minecraft.resources.Identifier;
import net.minecraft.util.PngInfo;
import org.jetbrains.annotations.Nullable;
import org.lwjgl.system.MemoryUtil;

import java.nio.ByteBuffer;
import java.util.HashMap;
import java.util.Iterator;
import java.util.Map;
import java.util.concurrent.CompletableFuture;

/**
 * Bilder der Schilde ({@link dev.salamiclient.cosmetics.ShieldCatalog}) vom Salami-Server, auch animiert. Wie bei
 * {@link CapeAnimations} liegt je Schild eine Textur auf der Grafikkarte; die Einzelbilder zeigen nur die Platte
 * (links oben {@link #UNITS_W} × {@link #UNITS_H} von 64 × 64 Einheiten), der Griff kommt aus dem Standbild.
 *
 * <p>Alles auf dem Client-Thread; geladen und dekodiert wird im Hintergrund.
 */
public final class ShieldTextures {
	/** Platten-Teil des Layouts in Einheiten, wie auf dem Server ({@code PLATE_UNITS_W}, {@code PLATE_UNITS_H}). */
	static final int UNITS_W = 26;
	static final int UNITS_H = 23;
	/** Höchstens so viel Arbeitsspeicher für die Einzelbilder eines Schildes. */
	private static final long MAX_FRAME_BYTES = 96L * 1024 * 1024;
	/** Nicht mehr gezeigte Schilde nach dieser Zeit wieder freigeben. */
	private static final long IDLE_NANOS = 300_000_000_000L;
	private static final long RETRY_MS = 60_000L;

	private static final Map<String, Entry> ENTRIES = new HashMap<>();
	private static int serial;
	/** Für Tests: Zeit anhalten und ein bestimmtes Bild zeigen ({@code -1} = laufen lassen). */
	private static int frozen = -1;

	private ShieldTextures() {}

	/** Fertig dekodiert: das ganze Layout und – bei einer Animation – die Einzelbilder der Platte. */
	private record Decoded(NativeImage base, int size, @Nullable ByteBuffer frames, int frameWidth, int frameHeight) {
		void close() {
			base.close();
			if (frames != null) {
				MemoryUtil.memFree(frames);
			}
		}
	}

	private static final class Entry {
		final Shield shield;
		boolean loading;
		long retryAt;
		long usedAt = System.nanoTime();
		@Nullable Identifier id;
		@Nullable Decoded decoded;
		int shown = -1;

		Entry(Shield shield) {
			this.shield = shield;
		}

		void show(Decoded next) {
			Identifier texture = Identifier.fromNamespaceAndPath(SalamiClient.MOD_ID, "shield/" + serial++);
			// weich gefiltert: aus der Nähe bleiben die Kästchen scharf genug, aus der Ferne flimmert nichts.
			// Das Standbild gehört danach der Textur
			Textures.register(texture, () -> "salami shield", next.base(), Textures.Filter.LINEAR_CLAMP);
			id = texture;
			decoded = next;
		}

		void animate(boolean animated) {
			Decoded now = decoded;
			if (id == null || now == null || now.frames() == null || shield.anim() == null || !animated && shown >= 0) {
				return;
			}
			int count = shield.anim().frames();
			int wanted = !animated ? 0 : frozen >= 0 ? frozen % count : (int) (System.currentTimeMillis() / shield.anim().ms() % count);
			if (wanted != shown) {
				int size = now.frameWidth() * now.frameHeight() * 4;
				Textures.write(id, MemoryUtil.memSlice(now.frames(), wanted * size, size), now.frameWidth(), now.frameHeight());
				shown = wanted;
			}
		}

		void close() {
			if (id != null) {
				Textures.release(id);
			}
			if (decoded != null && decoded.frames() != null) {
				MemoryUtil.memFree(decoded.frames());
			}
			id = null;
			decoded = null;
			shown = -1;
		}
	}

	/** Textur eines Schildes im aktuellen Bild oder {@code null}, solange sie noch lädt. Nur im Render-Thread. */
	public static @Nullable Identifier texture(Shield shield, boolean animated) {
		Entry entry = ENTRIES.get(shield.id());
		if (entry == null || !entry.loading && !sameImages(entry.shield, shield)) {
			// neu oder auf dem Server geändert
			if (entry != null) {
				entry.close();
			}
			entry = new Entry(shield);
			ENTRIES.put(shield.id(), entry);
		}
		entry.usedAt = System.nanoTime();
		if (entry.id == null) {
			if (!entry.loading && System.currentTimeMillis() >= entry.retryAt) {
				download(entry);
			}
			return null;
		}
		entry.animate(animated);
		return entry.id;
	}

	/** Breite (= Höhe) des ganzen Bildes in Pixeln, 0 = noch nicht geladen. */
	public static int size(Shield shield) {
		Entry entry = ENTRIES.get(shield.id());
		return entry == null || entry.decoded == null ? 0 : entry.decoded.size();
	}

	private static boolean sameImages(Shield a, Shield b) {
		return a.version().equals(b.version()) && java.util.Objects.equals(a.anim(), b.anim());
	}

	private static void download(Entry entry) {
		CapeServer server = SharedCapes.currentServer();
		if (server == null) {
			entry.retryAt = System.currentTimeMillis() + RETRY_MS;
			return;
		}
		entry.loading = true;
		Shield shield = entry.shield;
		CompletableFuture<byte[]> image = server.shieldImage(shield.id());
		CompletableFuture<byte[]> strip = shield.anim() == null ? CompletableFuture.completedFuture(null) : server.shieldAnim(shield.id());
		image.thenCombineAsync(strip, (base, frames) -> decode(shield, base, frames), CapeAnimations.DECODER)
			.whenComplete((decoded, error) -> Minecraft.getInstance().execute(() -> {
				entry.loading = false;
				if (error != null || decoded == null) {
					entry.retryAt = System.currentTimeMillis() + RETRY_MS;
					SalamiClient.LOG.debug("Schild {} nicht geladen: {}", shield.id(), error == null ? "Bild passt nicht" : CapeServer.unwrap(error).getMessage());
				} else if (ENTRIES.get(shield.id()) == entry) {
					entry.show(decoded);
				} else {
					decoded.close(); // inzwischen vergessen
				}
			}));
	}

	/** Bilder prüfen und dekodieren (Hintergrund-Thread); {@code null}, wenn etwas nicht passt. */
	private static @Nullable Decoded decode(Shield shield, byte[] basePng, byte @Nullable [] stripPng) {
		NativeImage base = null;
		try {
			// Maße aus dem PNG-Kopf prüfen, bevor etwas dekodiert wird
			PngInfo info = PngInfo.fromBytes(basePng);
			int size = info.width();
			if (size != info.height() || size < 64 || size > 2048 || size % 64 != 0) {
				return null;
			}
			int width = UNITS_W * size / 64;
			int height = UNITS_H * size / 64;
			ByteBuffer frames = null;
			if (stripPng != null && shield.anim() != null) {
				int count = shield.anim().frames();
				PngInfo stripInfo = PngInfo.fromBytes(stripPng);
				if (stripInfo.width() != width || stripInfo.height() != height * count || (long) width * height * 4 * count > MAX_FRAME_BYTES) {
					return null;
				}
				int[] pixels;
				try (NativeImage strip = NativeImage.read(stripPng)) {
					if (strip.getWidth() != width || strip.getHeight() != height * count) {
						return null;
					}
					pixels = strip.getPixelsABGR();
				}
				base = NativeImage.read(basePng);
				frames = MemoryUtil.memAlloc(pixels.length * 4);
				// ABGR als Zahl = R, G, B, A als Bytes (wie die Grafikkarte sie erwartet)
				frames.asIntBuffer().put(pixels);
			} else {
				base = NativeImage.read(basePng);
			}
			return new Decoded(base, size, frames, width, height);
		} catch (Exception | OutOfMemoryError e) {
			if (base != null) {
				base.close();
			}
			SalamiClient.LOG.warn("Schild {} ist kein gültiges Bild: {}", shield.id(), e.toString());
			return null;
		}
	}

	/** Jeden Client-Tick: Schilde freigeben, die niemand mehr trägt. */
	public static void tick() {
		if (ENTRIES.isEmpty()) {
			return;
		}
		long now = System.nanoTime();
		for (Iterator<Entry> it = ENTRIES.values().iterator(); it.hasNext(); ) {
			Entry entry = it.next();
			if (!entry.loading && now - entry.usedAt > IDLE_NANOS) {
				entry.close();
				it.remove();
			}
		}
	}

	/** Für Tests: Zeit anhalten und ein bestimmtes Bild zeigen ({@code -1} = wieder laufen lassen). */
	public static void freeze(int frame) {
		frozen = frame;
	}

	/** Für Tests: das Bild, das gerade in der Textur liegt ({@code -1} = keins). */
	public static int shownFrame(String id) {
		Entry entry = ENTRIES.get(id);
		return entry == null ? -1 : entry.shown;
	}
}
