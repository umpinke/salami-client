package dev.salamiclient.render;

import com.mojang.blaze3d.platform.NativeImage;
//? if >=1.21.11 {
import com.mojang.blaze3d.systems.RenderSystem;
import com.mojang.blaze3d.textures.FilterMode;
//?}
import dev.salamiclient.SalamiClient;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.texture.DynamicTexture;
import net.minecraft.resources.Identifier;
import net.minecraft.util.ARGB;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.CompletableFuture;
import java.util.stream.Stream;

/**
 * Eigenes Himmelsbild aus dem Ordner {@code config/salami/skies}. Zwei Formen gehen:
 * ein Rundum-Panorama (doppelt so breit wie hoch, Mitte = Norden) oder ein Würfel in drei Spalten
 * und zwei Zeilen, wie ihn Texturenpakete für OptiFine mitbringen (oben: unten, oben, Süden –
 * unten: Westen, Norden, Osten). Beides wird beim Laden in das Würfelbild von {@link SkyBox}
 * umgerechnet – im Hintergrund, damit das Spiel nicht stockt.
 */
public final class CustomSkyImage {
	public static final Identifier ID = Identifier.fromNamespaceAndPath(SalamiClient.MOD_ID, "sky/custom");

	private static final int MAX_SIZE = 8192;
	/** Zelle im OptiFine-Bild für jede Seite von {@link SkyBox#FACES} (Norden, Osten, Süden, Westen, oben, unten). */
	private static final int[] OPTIFINE_CELL = {4, 5, 2, 3, 1, 0};

	private record Loaded(NativeImage image, float[] fog) {}

	private static String loadedKey;
	private static String pendingKey;
	private static String failedKey;
	private static CompletableFuture<Loaded> pending;
	private static float[] fog = {0.7F, 0.8F, 1.0F};
	private static String checkedName;
	private static String checkedKey;
	private static long checkedAt;

	private CustomSkyImage() {}

	public static Path directory() {
		return FabricLoader.getInstance().getConfigDir().resolve(SalamiClient.MOD_ID).resolve("skies");
	}

	/** Die Bilder im Ordner, nach Namen sortiert. */
	public static List<String> files() {
		try {
			Files.createDirectories(directory());
			try (Stream<Path> stream = Files.list(directory())) {
				return stream.map(p -> p.getFileName().toString())
					.filter(n -> n.toLowerCase(Locale.ROOT).endsWith(".png"))
					.sorted(String.CASE_INSENSITIVE_ORDER)
					.toList();
			}
		} catch (IOException e) {
			return List.of();
		}
	}

	/** Ist ein Bild geladen? Stößt nichts an (anders als {@link #ready}). */
	public static boolean loaded() {
		return loadedKey != null;
	}

	/** Farbe am Horizont des geladenen Bilds (für den Nebel). */
	public static float[] fog() {
		return fog;
	}

	/**
	 * Im Render-Thread, jeden Frame: Ist das Bild {@link #ID} zum Zeichnen da? Stößt das Laden an,
	 * wenn eine andere Datei gewählt oder die Datei geändert wurde; bis das neue Bild fertig ist,
	 * bleibt das alte stehen.
	 */
	public static boolean ready(String name) {
		String key = key(name);
		if (pending != null && pending.isDone()) {
			Loaded result = pending.getNow(null);
			pending = null;
			if (result != null) {
				Minecraft.getInstance().getTextureManager().register(ID, new SkyTexture(result.image()));
				fog = result.fog();
				loadedKey = pendingKey;
			} else {
				failedKey = pendingKey;
			}
		}
		if (key != null && !key.equals(loadedKey) && !key.equals(failedKey) && pending == null) {
			Path file = directory().resolve(name);
			pendingKey = key;
			pending = CompletableFuture.supplyAsync(() -> load(file));
		}
		return loadedKey != null;
	}

	/** Name + Änderungszeit der Datei; höchstens einmal pro Sekunde von der Platte gelesen. {@code null} = gibt es nicht. */
	private static String key(String name) {
		long now = System.nanoTime();
		if (name.equals(checkedName) && now - checkedAt < 1_000_000_000L) {
			return checkedKey;
		}
		checkedName = name;
		checkedAt = now;
		checkedKey = null;
		// nur ein Dateiname aus dem Ordner, kein Pfad
		if (!name.isBlank() && !name.contains("/") && !name.contains("\\") && !name.contains("..")) {
			try {
				Path file = directory().resolve(name);
				if (Files.isRegularFile(file)) {
					checkedKey = name + "|" + Files.getLastModifiedTime(file).toMillis() + "|" + Files.size(file);
				}
			} catch (IOException | RuntimeException e) {
				checkedKey = null;
			}
		}
		return checkedKey;
	}

	private static Loaded load(Path file) {
		try (InputStream in = Files.newInputStream(file); NativeImage source = NativeImage.read(in)) {
			int w = source.getWidth();
			int h = source.getHeight();
			if (w > MAX_SIZE || h > MAX_SIZE || w < 6 || h < 4) {
				throw new IOException("unsupported size " + w + "x" + h);
			}
			boolean cube = w * 2 == h * 3;
			int face = (cube ? w / 3 : w / 4) >= 1024 ? 1024 : 512;
			NativeImage out = new NativeImage(face * 3, face * 2, false);
			for (int i = 0; i < 6; i++) {
				float[] f = SkyBox.FACES[i];
				int ox = i % 3 * face;
				int oy = i / 3 * face;
				for (int y = 0; y < face; y++) {
					float up = 1.0F - (y + 0.5F) / face * 2.0F;
					for (int x = 0; x < face; x++) {
						float right = (x + 0.5F) / face * 2.0F - 1.0F;
						int color;
						if (cube) {
							int cell = OPTIFINE_CELL[i];
							float size = w / 3.0F;
							color = sample(source, (cell % 3 + (x + 0.5F) / face) * size - 0.5F, (cell / 3 + (y + 0.5F) / face) * size - 0.5F,
								cell % 3 * (int) size, cell / 3 * (int) size, (int) size, (int) size, false);
						} else {
							float dx = f[0] + right * f[3] + up * f[6];
							float dy = f[1] + right * f[4] + up * f[7];
							float dz = f[2] + right * f[5] + up * f[8];
							float length = (float) Math.sqrt(dx * dx + dy * dy + dz * dz);
							double u = 0.5 + Math.atan2(dx, -dz) / (2.0 * Math.PI);
							double v = Math.acos(dy / length) / Math.PI;
							color = sample(source, (float) (u * w) - 0.5F, (float) (v * h) - 0.5F, 0, 0, w, h, true);
						}
						out.setPixel(ox + x, oy + y, color | 0xFF000000);
					}
				}
			}
			return new Loaded(out, horizon(out, face));
		} catch (Exception e) {
			SalamiClient.LOG.warn("Custom Sky: could not load {}", file.getFileName(), e);
			return null;
		}
	}

	/** Weich abgetastet innerhalb eines Ausschnitts; {@code wrap}: links und rechts schließt das Bild an sich selbst an. */
	private static int sample(NativeImage image, float x, float y, int ox, int oy, int w, int h, boolean wrap) {
		int x0 = (int) Math.floor(x);
		int y0 = (int) Math.floor(y);
		float fx = x - x0;
		float fy = y - y0;
		int a = pixel(image, x0, y0, ox, oy, w, h, wrap);
		int b = pixel(image, x0 + 1, y0, ox, oy, w, h, wrap);
		int c = pixel(image, x0, y0 + 1, ox, oy, w, h, wrap);
		int d = pixel(image, x0 + 1, y0 + 1, ox, oy, w, h, wrap);
		return ARGB.color(255,
			Math.round(mix(mix(ARGB.red(a), ARGB.red(b), fx), mix(ARGB.red(c), ARGB.red(d), fx), fy)),
			Math.round(mix(mix(ARGB.green(a), ARGB.green(b), fx), mix(ARGB.green(c), ARGB.green(d), fx), fy)),
			Math.round(mix(mix(ARGB.blue(a), ARGB.blue(b), fx), mix(ARGB.blue(c), ARGB.blue(d), fx), fy)));
	}

	private static int pixel(NativeImage image, int x, int y, int ox, int oy, int w, int h, boolean wrap) {
		x = wrap ? Math.floorMod(x - ox, w) + ox : Math.max(ox, Math.min(ox + w - 1, x));
		y = Math.max(oy, Math.min(oy + h - 1, y));
		return image.getPixel(x, y);
	}

	private static float mix(float a, float b, float t) {
		return a + (b - a) * t;
	}

	/** Mittlere Farbe knapp über dem Horizont der vier Seiten. */
	private static float[] horizon(NativeImage image, int face) {
		long r = 0;
		long g = 0;
		long b = 0;
		int count = 0;
		for (int y = face / 2 - face / 16; y < face / 2; y++) {
			for (int x = 0; x < face * 3; x += 4) {
				for (int row = 0; row < 2; row++) {
					if (row == 1 && x >= face) {
						break; // untere Zeile: nur die erste Spalte ist eine Seitenwand (Westen)
					}
					int pixel = image.getPixel(x, y + row * face);
					r += ARGB.red(pixel);
					g += ARGB.green(pixel);
					b += ARGB.blue(pixel);
					count++;
				}
			}
		}
		return new float[] {r / (255.0F * count), g / (255.0F * count), b / (255.0F * count)};
	}

	/** Weich gefiltert und ohne Wiederholen, sonst sieht man die Würfelkanten. */
	private static final class SkyTexture extends DynamicTexture {
		SkyTexture(NativeImage image) {
			super(() -> "salami custom sky", image);
			//? if >=1.21.11 {
			this.sampler = RenderSystem.getSamplerCache().getClampToEdge(FilterMode.LINEAR);
			//?} else {
			/*setFilter(true, false);
			setClamp(true);
			*///?}
		}
	}
}
