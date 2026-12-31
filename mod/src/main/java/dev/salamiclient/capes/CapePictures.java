package dev.salamiclient.capes;

import com.mojang.blaze3d.platform.NativeImage;
import dev.salamiclient.SalamiClient;
import dev.salamiclient.modules.visual.CapesModule;
import dev.salamiclient.render.Textures;
import net.minecraft.core.ClientAsset;
import net.minecraft.resources.Identifier;
import org.jetbrains.annotations.Nullable;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.CompletableFuture;

/**
 * Die Bilder aller Capes fürs Menü unter ihrem Kachel-Schlüssel ({@code builtin:neon}, {@code official:frost},
 * {@code own:<id>}, {@code custom}). Eigene PNGs werden im Hintergrund gelesen. Nur im Render-Thread.
 */
public final class CapePictures {
	private static final long CHECK_MS = 1_000L;
	/** Höchstens so oft wandert ein eigenes Bild auf die Grafikkarte – es kann 2048 Pixel breit sein. */
	private static final long UPLOAD_GAP_MS = 12L;
	private static final Map<String, Own> OWN = new HashMap<>();
	private static long uploadedAt;

	private static final class Own {
		String stamp = "";
		long checkedAt;
		@Nullable CompletableFuture<Loaded> loading;
		ClientAsset.@Nullable Texture texture;
		@Nullable CapeShare share;
		boolean broken;
	}

	private record Loaded(@Nullable NativeImage image, CapeShare share) {}

	private CapePictures() {}

	/** Bild des Capes oder {@code null}, solange es lädt oder kaputt ist. */
	public static ClientAsset.@Nullable Texture get(String key) {
		String id = key.substring(key.indexOf(':') + 1);
		if (key.startsWith("builtin:")) {
			return AnimatedCapes.has(id) ? CapesModule.preview(CapesModule.Cape.valueOf(id.toUpperCase(Locale.ROOT))) : null;
		}
		OfficialCapes.Cape official = key.startsWith("official:") ? OfficialCapes.get(id) : key.startsWith("own:") ? OfficialCapes.byOwnId(id) : null;
		if (official != null) {
			Identifier texture = OfficialCapes.preview(official);
			return texture == null ? null : new ClientAsset.ResourceTexture(texture, texture);
		}
		Own own = own(key);
		return own == null ? null : own.texture;
	}

	/** Das eigene Bild lässt sich nicht lesen. */
	public static boolean broken(String key) {
		Own own = own(key);
		return own != null && own.broken;
	}

	/** Eigenes Bild, das noch kein Admin freigegeben hat: Es ist bis dahin nicht zu sehen. */
	public static boolean waiting(String key) {
		Own own = own(key);
		return own != null && own.share != null && !own.broken && !SharedCapes.ownApproved(own.share);
	}

	/** Eigenes Bild, das ein Admin abgelehnt hat. */
	public static boolean refused(String key) {
		Own own = own(key);
		return own != null && own.share != null && SharedCapes.ownRefused(own.share);
	}

	private static @Nullable Own own(String key) {
		Path dir = CapeLibrary.launcherDir();
		Path file = key.equals("custom") ? CapesModule.customCapeFile()
			: key.startsWith("own:") && dir != null ? dir.resolve(key.substring(4) + ".png") : null;
		if (file == null) {
			return null;
		}
		Own own = OWN.computeIfAbsent(key, k -> new Own());
		long now = System.currentTimeMillis();
		if (own.loading == null && now - own.checkedAt > CHECK_MS) {
			own.checkedAt = now;
			String stamp = stamp(file);
			if (!stamp.equals(own.stamp)) {
				own.stamp = stamp;
				own.loading = CompletableFuture.supplyAsync(() -> load(file));
			}
		}
		CompletableFuture<Loaded> loading = own.loading;
		if (loading != null && loading.isDone() && now - uploadedAt >= UPLOAD_GAP_MS) {
			own.loading = null;
			Loaded loaded = loading.join();
			own.share = loaded.share();
			own.broken = loaded.image() == null;
			if (loaded.image() != null) {
				uploadedAt = now;
				Identifier id = Identifier.fromNamespaceAndPath(SalamiClient.MOD_ID, "cosmetics/own_" + Integer.toHexString(key.hashCode()));
				Textures.register(id, () -> "salami cosmetics own cape", loaded.image());
				own.texture = new ClientAsset.ResourceTexture(id, id);
			}
		}
		return own;
	}

	private static String stamp(Path file) {
		try {
			return Files.getLastModifiedTime(file).toMillis() + ":" + Files.size(file);
		} catch (IOException e) {
			return "fehlt";
		}
	}

	private static Loaded load(Path file) {
		try (InputStream in = Files.newInputStream(file)) {
			byte[] data = in.readNBytes(CapeLibrary.MAX_FILE_BYTES + 1);
			if (data.length <= CapeLibrary.MAX_FILE_BYTES) {
				NativeImage image = SharedCapes.decode(data);
				return new Loaded(image, image == null ? CapeShare.NONE : CapeShare.png(data));
			}
		} catch (IOException | RuntimeException e) {
			SalamiClient.LOG.debug("Cape-Vorschau nicht lesbar: {}", e.toString());
		}
		return new Loaded(null, CapeShare.NONE);
	}

	/** Eigene Bilder von der Grafikkarte nehmen (Menü zu). */
	public static void clear() {
		for (Own own : OWN.values()) {
			if (own.texture != null) {
				Textures.release(own.texture.texturePath());
			}
			if (own.loading != null) {
				own.loading.thenAccept(loaded -> {
					if (loaded.image() != null) {
						loaded.image().close();
					}
				});
			}
		}
		OWN.clear();
	}
}
