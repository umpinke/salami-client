package dev.salamiclient.gui.figure;

import com.mojang.blaze3d.platform.NativeImage;
import dev.salamiclient.SalamiClient;
import dev.salamiclient.minime.MiniMeSkins;
import net.minecraft.client.Minecraft;
import net.minecraft.resources.Identifier;
import net.minecraft.server.packs.resources.Resource;
import org.jetbrains.annotations.Nullable;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Bildpunkte eines Skins (64x64, ARGB). Minecraft behält sie nicht, wenn der Skin auf der Grafikkarte liegt – darum
 * wird er noch einmal aus seiner Datei gelesen (Skin-Ordner von Minecraft oder Ressourcenpaket).
 */
public final class SkinPixels {
	private static final int SIZE = 64;
	private static final int MAX_BYTES = 1 << 20;
	private static final Map<Identifier, Path> FILES = new ConcurrentHashMap<>();
	private static final Map<Identifier, int[]> PIXELS = new ConcurrentHashMap<>();

	private SkinPixels() {}

	public static void remember(Identifier id, Path file) {
		FILES.put(id, file);
	}

	public static void remember(Identifier id, int[] argb) {
		PIXELS.put(id, argb);
	}

	/** Die Bildpunkte oder {@code null}, wenn es sie (noch) nicht gibt. */
	public static int @Nullable [] of(Identifier texture) {
		int[] known = PIXELS.get(texture);
		if (known != null) {
			return known;
		}
		try {
			byte[] data = null;
			Path file = FILES.get(texture);
			if (file != null) {
				if (!Files.isRegularFile(file)) {
					return null; // lädt noch
				}
				try (InputStream in = Files.newInputStream(file)) {
					data = in.readNBytes(MAX_BYTES);
				}
			} else {
				Resource resource = Minecraft.getInstance().getResourceManager().getResource(texture).orElse(null);
				if (resource != null) {
					try (InputStream in = resource.open()) {
						data = in.readNBytes(MAX_BYTES);
					}
				}
			}
			NativeImage image = data == null ? null : MiniMeSkins.read(data);
			if (image == null) {
				return null;
			}
			try (image) {
				int[] pixels = image.getPixels();
				if (pixels.length != SIZE * SIZE) {
					return null;
				}
				PIXELS.put(texture, pixels);
				return pixels;
			}
		} catch (IOException | RuntimeException e) {
			SalamiClient.LOG.debug("Skin {} nicht lesbar: {}", texture, e.toString());
			return null;
		}
	}
}
