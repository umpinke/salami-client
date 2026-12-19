package dev.salamiclient.gametest;

import com.mojang.blaze3d.platform.NativeImage;
import dev.salamiclient.SalamiClient;
import dev.salamiclient.capes.CapeAnimations;
import dev.salamiclient.module.Module;
import dev.salamiclient.module.ModuleManager;
import dev.salamiclient.modules.visual.CapesModule;
import dev.salamiclient.setting.Setting;
import net.fabricmc.fabric.api.client.gametest.v1.FabricClientGameTest;
import net.fabricmc.fabric.api.client.gametest.v1.context.ClientGameTestContext;
import net.fabricmc.fabric.api.client.gametest.v1.context.TestServerContext;
import net.fabricmc.fabric.api.client.gametest.v1.context.TestSingleplayerContext;
import net.minecraft.client.CameraType;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;

/**
 * Animierte Cape-Bilder vom Server ({@link CapeAnimations}): Ein Standbild und ein Streifen aus
 * drei einfarbigen Bildern (rot, grün, blau) werden wie vom Server geladen; der Spieler trägt das
 * Cape, und auf den Screenshots muss jeweils die Farbe des angehaltenen Bildes zu sehen sein.
 *
 * <p>Mit {@code SALAMI_CAPE_ANIM_DIR=<Ordner>} und {@code SALAMI_CAPE_ANIM=<id>:<Bilder>:<ms>}
 * kommt ein echtes Cape dazu ({@code <id>.png} und {@code <id>.anim.png}) – zum Ansehen.
 *
 * <pre>./gradlew :1.21.11:runClientGameTest -PsalamiTests=CapeAnim</pre>
 */
public final class SalamiCapeAnimGameTest implements FabricClientGameTest {
	private static final String ID = "ab".repeat(32);
	private static final int[] COLORS = {0xFFE01010, 0xFF10D010, 0xFF1020E0};

	@Override
	public void runTest(ClientGameTestContext context) {
		if (!GametestCompat.selected(this)) {
			return;
		}
		ModuleManager modules = SalamiClient.get().modules();
		Module capes = modules.get(CapesModule.class);
		Path capeFile = CapesModule.customCapeFile();
		byte[] oldCape = null;

		try (TestSingleplayerContext world = context.worldBuilder().create()) {
			GametestCompat.waitForChunksRender(world);
			TestServerContext server = world.getServer();
			server.runCommand("time set noon");
			server.runCommand("weather clear");
			server.runCommand("tp @p 700.5 -60 0.5 180 7");
			System.clearProperty("salami.cape");
			if (Files.isRegularFile(capeFile)) {
				oldCape = Files.readAllBytes(capeFile);
			}
			int[] window = context.computeOnClient(c -> new int[] {c.getWindow().getScreenWidth(), c.getWindow().getScreenHeight()});
			context.runOnClient(c -> {
				modules.setEnabled(capes, true);
				c.getWindow().setWindowed(1280, 720);
				c.options.setCameraType(CameraType.THIRD_PERSON_BACK);
				c.options.fov().set(42);
				GametestCompat.hideHud(c, true);
			});
			set(capes, "animated", true);
			try {
				// Standbild grau, Streifen: drei einfarbige Bilder des Cape-Teils (22 × 17 bei einem 64er-Bild)
				byte[] base = png(64, 32, (x, y) -> 0xFF808080);
				byte[] strip = png(CapeAnimations.UNITS_W, CapeAnimations.UNITS_H * 3, (x, y) -> COLORS[y / CapeAnimations.UNITS_H]);
				Files.createDirectories(capeFile.getParent());
				Files.write(capeFile, base);
				CapeAnimations.Info info = new CapeAnimations.Info(3, 100, "test");
				check(!context.computeOnClient(c -> CapeAnimations.loadForTest(ID, info, base, png(22, 17 * 2, (x, y) -> 0xFFFFFFFF))),
					"CapeAnim: strip with the wrong height accepted");
				check(context.computeOnClient(c -> CapeAnimations.loadForTest(ID, info, base, strip)), "CapeAnim: strip rejected");
				context.runOnClient(c -> {
					CapeAnimations.ownForTest(ID);
					((CapesModule) capes).choose(CapesModule.Cape.CUSTOM);
				});
				context.waitTicks(40);
				context.runOnClient(c -> {
					c.player.setYBodyRot(c.player.getYRot());
					c.player.yBodyRotO = c.player.getYRot();
				});
				context.waitTicks(5);
				check(context.computeOnClient(c -> c.player.getSkin().cape() != null
						&& c.player.getSkin().cape().texturePath().getPath().startsWith("cape/anim/")),
					"CapeAnim: animated cape is not worn");

				long[][] seen = new long[3][];
				for (int frame = 0; frame < 3; frame++) {
					int at = frame;
					context.runOnClient(c -> CapeAnimations.freeze(at));
					context.waitTicks(4);
					check(context.computeOnClient(c -> CapeAnimations.shownFrame(ID)) == frame, "CapeAnim: frame " + frame + " not shown");
					seen[frame] = dominant(context.takeScreenshot("salami-capeanim-" + frame));
				}
				for (int frame = 0; frame < 3; frame++) {
					for (int other = 0; other < 3; other++) {
						if (other != frame) {
							check(seen[frame][frame] > seen[other][frame] + 400,
								"CapeAnim: color of frame " + frame + " not on screen (" + seen[frame][frame] + " vs " + seen[other][frame] + ")");
						}
					}
				}

				// läuft von allein weiter
				context.runOnClient(c -> CapeAnimations.freeze(-1));
				int before = context.computeOnClient(c -> CapeAnimations.shownFrame(ID));
				int after = before;
				// nicht nach fester Zeit vergleichen: drei Bilder zu 100 ms können genau eine Runde weiter sein
				for (int i = 0; i < 40 && after == before; i++) {
					context.waitTick();
					after = context.computeOnClient(c -> CapeAnimations.shownFrame(ID));
				}
				check(before != after, "CapeAnim: animation does not advance (frame " + before + ")");

				// Einstellung „animiert“ aus: das Standbild
				set(capes, "animated", false);
				context.waitTicks(3);
				check(context.computeOnClient(c -> c.player.getSkin().cape() != null
						&& !c.player.getSkin().cape().texturePath().getPath().startsWith("cape/anim/")),
					"CapeAnim: still image expected with animations off");
				set(capes, "animated", true);

				real(context, capes, capeFile);
			} finally {
				context.runOnClient(c -> {
					CapeAnimations.clearForTest();
					((CapesModule) capes).choose(CapesModule.Cape.LAUNCHER);
					c.options.setCameraType(CameraType.FIRST_PERSON);
					c.options.fov().set(70);
					c.getWindow().setWindowed(window[0], window[1]);
					GametestCompat.hideHud(c, false);
				});
				if (oldCape != null) {
					Files.write(capeFile, oldCape);
				} else {
					Files.deleteIfExists(capeFile);
				}
			}
		} catch (IOException e) {
			throw new AssertionError("CapeAnim: files", e);
		}
	}

	/** Ein echtes Cape aus einem Ordner zum Ansehen (nur mit den Umgebungsvariablen oben). */
	private static void real(ClientGameTestContext context, Module capes, Path capeFile) throws IOException {
		String dir = System.getenv("SALAMI_CAPE_ANIM_DIR");
		String spec = System.getenv("SALAMI_CAPE_ANIM");
		if (dir == null || spec == null) {
			return;
		}
		String[] parts = spec.split(":");
		byte[] base = Files.readAllBytes(Path.of(dir, parts[0] + ".png"));
		byte[] strip = Files.readAllBytes(Path.of(dir, parts[0] + ".anim.png"));
		int frames = Integer.parseInt(parts[1]);
		CapeAnimations.Info info = new CapeAnimations.Info(frames, Integer.parseInt(parts[2]), "real");
		Files.write(capeFile, base);
		context.runOnClient(c -> ((CapesModule) capes).choose(CapesModule.Cape.CUSTOM));
		check(context.computeOnClient(c -> CapeAnimations.loadForTest(ID, info, base, strip)), "CapeAnim: real strip rejected");
		context.runOnClient(c -> c.options.fov().set(30));
		for (int frame : new int[] {0, frames / 3, frames * 2 / 3}) {
			context.runOnClient(c -> CapeAnimations.freeze(frame));
			context.waitTicks(5);
			context.takeScreenshot("salami-capeanim-real-" + frame);
		}
		context.runOnClient(c -> CapeAnimations.freeze(-1));
	}

	private interface Paint {
		int argb(int x, int y);
	}

	private static byte[] png(int width, int height, Paint paint) {
		try {
			Path file = Files.createTempFile("salami-capeanim", ".png");
			try (NativeImage image = new NativeImage(width, height, false)) {
				for (int y = 0; y < height; y++) {
					for (int x = 0; x < width; x++) {
						image.setPixel(x, y, paint.argb(x, y));
					}
				}
				image.writeToFile(file);
			}
			byte[] data = Files.readAllBytes(file);
			Files.delete(file);
			return data;
		} catch (IOException e) {
			throw new AssertionError("CapeAnim: png", e);
		}
	}

	/** Zählt Pixel, in denen Rot, Grün oder Blau klar überwiegt. */
	private static long[] dominant(Path screenshot) throws IOException {
		long[] count = new long[3];
		try (InputStream in = Files.newInputStream(screenshot); NativeImage image = NativeImage.read(in)) {
			for (int y = 0; y < image.getHeight(); y++) {
				for (int x = 0; x < image.getWidth(); x++) {
					int argb = image.getPixel(x, y);
					int r = argb >> 16 & 0xFF;
					int g = argb >> 8 & 0xFF;
					int b = argb & 0xFF;
					if (r > 110 && g < 50 && b < 50) {
						count[0]++;
					} else if (g > 110 && r < 50 && b < 50) {
						count[1]++;
					} else if (b > 110 && r < 50 && g < 50) {
						count[2]++;
					}
				}
			}
		}
		return count;
	}

	@SuppressWarnings("unchecked")
	private static void set(Module module, String settingId, Object value) {
		for (Setting<?> setting : module.settings()) {
			if (setting.id().equals(settingId)) {
				((Setting<Object>) setting).set(value);
				return;
			}
		}
		throw new IllegalArgumentException(module.id() + " has no setting " + settingId);
	}

	private static void check(boolean condition, String message) {
		if (!condition) {
			throw new AssertionError(message);
		}
	}
}
