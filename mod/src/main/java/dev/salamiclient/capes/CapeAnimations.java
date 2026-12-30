package dev.salamiclient.capes;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.mojang.blaze3d.platform.NativeImage;
import dev.salamiclient.SalamiClient;
import dev.salamiclient.modules.visual.CapesModule;
import dev.salamiclient.render.Textures;
import net.minecraft.client.Minecraft;
import net.minecraft.core.ClientAsset;
import net.minecraft.resources.Identifier;
import net.minecraft.util.PngInfo;
import org.jetbrains.annotations.Nullable;
import org.lwjgl.system.MemoryUtil;

import java.nio.ByteBuffer;
import java.util.HashMap;
import java.util.Iterator;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Pattern;

/**
 * Animierte Cape-Bilder vom Salami-Server. Ein Cape-Bild bleibt ein Standbild; der Server kann
 * dazu einen Streifen aus Einzelbildern mitbringen ({@code "anims"} im Cape-Katalog, der Streifen
 * unter {@code v1/capes/anim/<Bild-ID>.png}). So bekommt ein Cape ohne Update eine Animation –
 * beim Träger selbst und bei allen, die ihn sehen.
 *
 * <p>Jedes Einzelbild zeigt nur den Cape-Teil des Layouts (links oben {@link #UNITS_W} ×
 * {@link #UNITS_H} von 64 × 32 Einheiten), der Elytra-Teil kommt aus dem Standbild. Auf der
 * Grafikkarte liegt je Cape eine Textur; die Einzelbilder bleiben im Arbeitsspeicher und der
 * Render-Thread lädt bei jedem Wechsel nur den kleinen Ausschnitt hoch.
 *
 * <p>Alles hier läuft auf dem Client-Thread; geladen und dekodiert wird im Hintergrund.
 */
public final class CapeAnimations {
	/** Angaben aus dem Katalog: Zahl der Bilder, Dauer eines Bildes und Stand des Streifens. */
	public record Info(int frames, int frameMs, String version) {}

	/** Cape-Teil des Layouts in Einheiten (das ganze Bild hat 64 × 32). */
	public static final int UNITS_W = 22;
	public static final int UNITS_H = 17;
	/** Wie auf dem Server ({@code MAX_ANIM_FRAMES}, {@code MAX_ANIM_BYTES}). */
	private static final int MAX_FRAMES = 64;
	static final int MAX_STRIP_BYTES = 8 * 1024 * 1024;
	private static final int MAX_ANIMS = 128;
	/** Höchstens so viel Arbeitsspeicher für die Einzelbilder eines Capes. */
	private static final long MAX_FRAME_BYTES = 96L * 1024 * 1024;
	/** Nicht mehr benutzte Animationen nach dieser Zeit wieder freigeben. */
	private static final long IDLE_NANOS = 300_000_000_000L;
	private static final long RETRY_MS = 5 * 60_000L;
	private static final Pattern CAPE_ID = Pattern.compile("[0-9a-f]{64}");

	private static Map<String, Info> known = Map.of();
	private static final Map<String, Entry> ENTRIES = new HashMap<>();
	static final ExecutorService DECODER = Executors.newSingleThreadExecutor(task -> {
		Thread thread = new Thread(task, "Salami Cape Frames");
		thread.setDaemon(true);
		thread.setPriority(Thread.MIN_PRIORITY);
		return thread;
	});
	private static int serial;
	/** Für Tests: Zeit anhalten und ein bestimmtes Bild zeigen ({@code -1} = laufen lassen). */
	private static volatile int frozen = -1;
	private static volatile @Nullable String testOwnId;

	private CapeAnimations() {}

	/** Fertig dekodierte Animation: Standbild fürs ganze Layout und die Einzelbilder des Cape-Teils. */
	private record Decoded(NativeImage base, ByteBuffer frames, int frameWidth, int frameHeight, int count) {
		void close() {
			base.close();
			MemoryUtil.memFree(frames);
		}
	}

	private static final class Entry {
		final Info info;
		boolean loading;
		long retryAt;
		long usedAt = System.nanoTime();
		@Nullable Identifier id;
		ClientAsset.@Nullable Texture asset;
		@Nullable ByteBuffer frames;
		ByteBuffer @Nullable [] slices;
		int frameWidth;
		int frameHeight;
		int shown = -1;

		Entry(Info info) {
			this.info = info;
		}

		void show(Decoded decoded) {
			close();
			Identifier texture = Identifier.fromNamespaceAndPath(SalamiClient.MOD_ID, "cape/anim/" + serial++);
			// das Standbild liegt danach auf der Grafikkarte und gehört der Textur
			Textures.register(texture, () -> "salami animated cape", decoded.base());
			id = texture;
			asset = new ClientAsset.ResourceTexture(texture, texture);
			frames = decoded.frames();
			frameWidth = decoded.frameWidth();
			frameHeight = decoded.frameHeight();
			int size = frameWidth * frameHeight * 4;
			slices = new ByteBuffer[decoded.count()];
			for (int i = 0; i < slices.length; i++) {
				slices[i] = MemoryUtil.memSlice(decoded.frames(), i * size, size);
			}
			shown = -1;
		}

		ClientAsset.@Nullable Texture current(boolean advance) {
			ByteBuffer[] all = slices;
			if (id == null || all == null) {
				return null;
			}
			int frozenAt = frozen;
			int wanted = frozenAt >= 0 ? frozenAt % all.length : (int) (System.currentTimeMillis() / info.frameMs() % all.length);
			if (wanted != shown && (advance || shown < 0)) {
				Textures.write(id, all[wanted], frameWidth, frameHeight);
				shown = wanted;
			}
			return asset;
		}

		void close() {
			if (id != null) {
				Textures.release(id);
			}
			if (frames != null) {
				MemoryUtil.memFree(frames);
			}
			id = null;
			asset = null;
			frames = null;
			slices = null;
			shown = -1;
		}
	}

	/**
	 * Aus dem Cape-Katalog des Servers: {@code "anims": {"<Bild-ID>": {"frames": 16, "ms": 90, "v": "…"}}}.
	 * Fehlt die Liste (älterer Server), gibt es keine Animationen.
	 */
	public static void applyCatalog(JsonObject root) {
		Map<String, Info> next = new HashMap<>();
		JsonElement anims = root.get("anims");
		if (anims != null && anims.isJsonObject()) {
			for (Map.Entry<String, JsonElement> entry : anims.getAsJsonObject().entrySet()) {
				if (next.size() >= MAX_ANIMS) {
					break;
				}
				Info info = parse(entry.getKey(), entry.getValue());
				if (info != null) {
					next.put(entry.getKey(), info);
				}
			}
		}
		known = Map.copyOf(next);
		// Geänderte oder entfernte Animationen freigeben; sie laden bei Bedarf neu
		for (Iterator<Map.Entry<String, Entry>> it = ENTRIES.entrySet().iterator(); it.hasNext(); ) {
			Map.Entry<String, Entry> entry = it.next();
			if (!entry.getValue().info.equals(known.get(entry.getKey()))) {
				entry.getValue().close();
				it.remove();
			}
		}
	}

	private static @Nullable Info parse(String capeId, JsonElement raw) {
		try {
			if (!CAPE_ID.matcher(capeId).matches() || !raw.isJsonObject()) {
				return null;
			}
			JsonObject json = raw.getAsJsonObject();
			int frames = json.get("frames").getAsInt();
			int ms = json.get("ms").getAsInt();
			JsonElement version = json.get("v");
			if (frames < 2 || frames > MAX_FRAMES || ms < 20 || ms > 2000) {
				return null;
			}
			return new Info(frames, ms, version != null && version.isJsonPrimitive() ? version.getAsString() : "");
		} catch (RuntimeException e) {
			return null;
		}
	}

	/** Ob der Server zu diesem Bild eine Animation hat. */
	public static boolean has(@Nullable String capeId) {
		return capeId != null && known.containsKey(capeId);
	}

	/**
	 * Animierte Textur zu einem Cape-Bild – oder {@code still}, wenn es keine Animation gibt, sie
	 * noch lädt oder Animationen ausgeschaltet sind. Nur im Render-Thread aufrufen, jedes Frame.
	 */
	public static ClientAsset.@Nullable Texture animate(@Nullable String capeId, ClientAsset.@Nullable Texture still) {
		return animate(capeId, still, true);
	}

	/** Mit {@code advance = false} bleibt die Animation beim gezeigten Bild stehen (niemand sieht das Cape). */
	public static ClientAsset.@Nullable Texture animate(@Nullable String capeId, ClientAsset.@Nullable Texture still, boolean advance) {
		if (still == null || capeId == null || known.isEmpty()) {
			return still;
		}
		Info info = known.get(capeId);
		if (info == null || !CapesModule.animationsOn()) {
			return still;
		}
		Entry entry = ENTRIES.computeIfAbsent(capeId, id -> new Entry(info));
		entry.usedAt = System.nanoTime();
		ClientAsset.Texture animated = entry.current(advance);
		if (animated != null) {
			return animated;
		}
		long now = System.currentTimeMillis();
		if (!entry.loading && now >= entry.retryAt) {
			download(capeId, entry);
		}
		return still;
	}

	/**
	 * Wie {@link #animate} fürs eigene Cape: Die Bild-ID kennt das Spiel erst, wenn der Server das
	 * geteilte Bild als freigegeben gemeldet hat.
	 */
	public static ClientAsset.@Nullable Texture animateOwn(CapeShare share, ClientAsset.@Nullable Texture still, boolean advance) {
		String test = testOwnId;
		return animate(test != null ? test : SharedCapes.ownApprovedId(share), still, advance);
	}

	private static void download(String capeId, Entry entry) {
		CapeServer server = SharedCapes.currentServer();
		if (server == null) {
			entry.retryAt = System.currentTimeMillis() + RETRY_MS;
			return;
		}
		entry.loading = true;
		Minecraft mc = Minecraft.getInstance();
		CompletableFuture<byte[]> base = server.image(capeId);
		CompletableFuture<byte[]> strip = server.anim(capeId);
		base.thenCombineAsync(strip, (image, frames) -> decode(entry.info, image, frames), DECODER)
			.whenComplete((decoded, error) -> mc.execute(() -> {
				entry.loading = false;
				if (ENTRIES.get(capeId) != entry) {
					// inzwischen freigegeben oder ersetzt
					if (decoded != null) {
						decoded.close();
					}
					return;
				}
				if (error != null || decoded == null) {
					entry.retryAt = System.currentTimeMillis() + RETRY_MS;
					SalamiClient.LOG.debug("Cape-Animation {} nicht geladen: {}", capeId,
						error == null ? "Streifen passt nicht" : CapeServer.unwrap(error).getMessage());
					return;
				}
				entry.show(decoded);
			}));
	}

	/**
	 * Standbild und Streifen prüfen und dekodieren (Hintergrund-Thread). {@code null}, wenn der
	 * Streifen nicht zum Bild passt oder zu groß ist.
	 */
	private static @Nullable Decoded decode(Info info, byte[] basePng, byte[] stripPng) {
		NativeImage base = null;
		NativeImage strip = null;
		ByteBuffer frames = null;
		try {
			// Maße aus dem PNG-Kopf prüfen, bevor etwas dekodiert wird
			PngInfo baseInfo = PngInfo.fromBytes(basePng);
			if (!CapesModule.validCapeSize(baseInfo.width(), baseInfo.height())) {
				return null;
			}
			int scale = baseInfo.width() / 64;
			int frameWidth = UNITS_W * scale;
			int frameHeight = UNITS_H * scale;
			PngInfo stripInfo = PngInfo.fromBytes(stripPng);
			if (stripInfo.width() != frameWidth || stripInfo.height() != frameHeight * info.frames()
					|| (long) frameWidth * frameHeight * 4 * info.frames() > MAX_FRAME_BYTES) {
				return null;
			}
			base = NativeImage.read(basePng);
			strip = NativeImage.read(stripPng);
			if (base.getWidth() != baseInfo.width() || base.getHeight() != baseInfo.height()
					|| strip.getWidth() != frameWidth || strip.getHeight() != frameHeight * info.frames()) {
				return null;
			}
			int[] pixels = strip.getPixelsABGR();
			frames = MemoryUtil.memAlloc(pixels.length * 4);
			// ABGR als Zahl = R, G, B, A als Bytes (wie die Grafikkarte sie erwartet)
			frames.asIntBuffer().put(pixels);
			Decoded decoded = new Decoded(base, frames, frameWidth, frameHeight, info.frames());
			base = null;
			frames = null;
			return decoded;
		} catch (Exception | OutOfMemoryError e) {
			SalamiClient.LOG.warn("Cape-Animation ist kein gültiges Bild: {}", e.toString());
			return null;
		} finally {
			if (base != null) {
				base.close();
			}
			if (strip != null) {
				strip.close();
			}
			if (frames != null) {
				MemoryUtil.memFree(frames);
			}
		}
	}

	/** Jeden Client-Tick: Animationen freigeben, die niemand mehr trägt. */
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

	// ------------------------------------------------------------------ Tests

	/** Für Tests: Animation ohne Server laden (Standbild und Streifen als PNG). */
	public static boolean loadForTest(String capeId, Info info, byte[] basePng, byte[] stripPng) {
		Map<String, Info> next = new HashMap<>(known);
		next.put(capeId, info);
		known = Map.copyOf(next);
		Entry old = ENTRIES.remove(capeId);
		if (old != null) {
			old.close();
		}
		Decoded decoded = decode(info, basePng, stripPng);
		if (decoded == null) {
			return false;
		}
		Entry entry = new Entry(info);
		ENTRIES.put(capeId, entry);
		entry.show(decoded);
		return true;
	}

	/** Für Tests: das eigene Cape gilt als dieses Bild vom Server (ohne Account gibt es keine Bild-ID). */
	public static void ownForTest(@Nullable String capeId) {
		testOwnId = capeId;
	}

	/** Für Tests: Zeit anhalten und ein bestimmtes Bild zeigen ({@code -1} = wieder laufen lassen). */
	public static void freeze(int frame) {
		frozen = frame;
	}

	/** Für Tests: das Bild, das gerade in der Textur liegt ({@code -1} = keins). */
	public static int shownFrame(String capeId) {
		Entry entry = ENTRIES.get(capeId);
		return entry == null ? -1 : entry.shown;
	}

	/** Für Tests: alles vergessen. */
	public static void clearForTest() {
		for (Entry entry : ENTRIES.values()) {
			entry.close();
		}
		ENTRIES.clear();
		known = Map.of();
		frozen = -1;
		testOwnId = null;
	}
}
