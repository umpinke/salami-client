package dev.salamiclient.gametest;

import dev.salamiclient.SalamiClient;
import dev.salamiclient.module.Module;
import dev.salamiclient.module.ModuleManager;
import dev.salamiclient.modules.visual.CustomSkyModule;
import dev.salamiclient.render.CustomSkyImage;
import dev.salamiclient.setting.Setting;
import net.fabricmc.fabric.api.client.gametest.v1.FabricClientGameTest;
import net.fabricmc.fabric.api.client.gametest.v1.context.ClientGameTestContext;
import net.fabricmc.fabric.api.client.gametest.v1.context.TestServerContext;
import net.fabricmc.fabric.api.client.gametest.v1.context.TestSingleplayerContext;
import net.minecraft.resources.Identifier;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Locale;

/** Eigener Himmel: jedes Bild ist da, das Modul zeichnet, ohne abzustürzen, und es gibt Screenshots zum Ansehen. */
public final class SalamiSkyGameTest implements FabricClientGameTest {
	private static final int FEET_Y = -60;

	@Override
	public void runTest(ClientGameTestContext context) {
		if (!GametestCompat.selected(this)) {
			return;
		}
		ModuleManager modules = SalamiClient.get().modules();
		Module sky = modules.get(CustomSkyModule.class);

		try (TestSingleplayerContext world = context.worldBuilder().adjustSettings(settings -> settings.setAllowCommands(true)).create()) {
			GametestCompat.waitForChunksRender(world);
			TestServerContext server = world.getServer();
			server.runCommand("gamerule advance_time false");
			server.runCommand("gamerule doDaylightCycle false");
			server.runCommand("weather clear");
			context.runOnClient(c -> GametestCompat.hideHud(c, true));
			context.runOnClient(c -> modules.setEnabled(sky, true));

			for (CustomSkyModule.Sky value : CustomSkyModule.Sky.values()) {
				if (value == CustomSkyModule.Sky.CUSTOM) {
					continue;
				}
				String name = value.name().toLowerCase(Locale.ROOT);
				for (String part : new String[] {"day", "night"}) {
					Identifier image = Identifier.fromNamespaceAndPath(SalamiClient.MOD_ID, "textures/sky/" + name + "_" + part + ".png");
					check(context.computeOnClient(c -> c.getResourceManager().getResource(image).isPresent()), "Custom Sky: missing " + image);
				}
				set(context, sky, "sky", value);
				// Mittag nach Nordosten, Nacht nach oben, Abend nach Westen (Überblendung mit Minecrafts Abendrot)
				shot(context, server, "time set 6000", "25 -22", "salami-70-sky-" + name + "-day");
				shot(context, server, "time set 18000", "200 -50", "salami-70-sky-" + name + "-night");
				shot(context, server, "time set 12700", "90 -15", "salami-70-sky-" + name + "-dusk");
				check(context.computeOnClient(c -> sky.isEnabled()), "Custom Sky crashed and was disabled (" + name + ")");
			}

			// eigene Bilder: ein Panorama (roter Streifen = Norden) und ein OptiFine-Würfel (jede Seite eine Farbe, Norden rot)
			writeTestImages();
			set(context, sky, "sky", CustomSkyModule.Sky.CUSTOM);
			set(context, sky, "image", "panorama.png");
			shot(context, server, "time set 6000", "180 -20", "salami-73-sky-custom-missing-then-loading");
			context.waitFor(c -> CustomSkyImage.loaded(), 400);
			shot(context, server, "time set 6000", "180 -20", "salami-73-sky-custom-panorama-north");
			shot(context, server, "time set 6000", "-90 -20", "salami-73-sky-custom-panorama-east");
			set(context, sky, "image", "cube.png");
			context.waitTicks(60);
			shot(context, server, "time set 6000", "180 -20", "salami-73-sky-custom-cube-north");
			shot(context, server, "time set 6000", "-90 -60", "salami-73-sky-custom-cube-east-up");
			check(context.computeOnClient(c -> sky.isEnabled()), "Custom Sky crashed and was disabled (own image)");
			set(context, sky, "image", "gibt-es-nicht.png");
			context.waitTicks(30);
			check(context.computeOnClient(c -> sky.isEnabled()), "Custom Sky crashed on a missing image");

			// ohne Sonne und Mond von Minecraft, immer der Nacht-Himmel – auch mittags
			set(context, sky, "sky", CustomSkyModule.Sky.AURORA);
			set(context, sky, "time", CustomSkyModule.Time.NIGHT);
			set(context, sky, "sun_moon", false);
			shot(context, server, "time set 6000", "0 -35", "salami-71-sky-always-night");
			set(context, sky, "time", CustomSkyModule.Time.AUTO);
			set(context, sky, "sun_moon", true);

			context.runOnClient(c -> modules.setEnabled(sky, false));
			shot(context, server, "time set 6000", "25 -22", "salami-72-sky-off");
			context.runOnClient(c -> GametestCompat.hideHud(c, false));
		}
	}

	private static void shot(ClientGameTestContext context, TestServerContext server, String time, String look, String name) {
		server.runCommand(time);
		server.runCommand("tp @p 300.5 " + FEET_Y + " 0.5 " + look);
		context.waitTicks(15);
		context.takeScreenshot(name);
	}

	/** Norden rot, Osten grün, Süden blau, Westen gelb, oben weiß, unten schwarz – im Panorama als Streifen, im Würfel als Seiten. */
	private static void writeTestImages() {
		try {
			Path dir = CustomSkyImage.directory();
			Files.createDirectories(dir);
			BufferedImage panorama = new BufferedImage(1024, 512, BufferedImage.TYPE_INT_RGB);
			for (int y = 0; y < 512; y++) {
				for (int x = 0; x < 1024; x++) {
					int color = y < 256 ? 0x4080E0 + (y / 4 << 16 & 0x3F0000) : 0x305030;
					int[] marks = {0xE02020, 0x20C020, 0x2020E0, 0xE0E020}; // N, O, S, W
					for (int i = 0; i < 4; i++) {
						int centre = (512 + i * 256) % 1024;
						if (Math.abs(x - centre) < 20 && y > 150 && y < 256) {
							color = marks[i];
						}
					}
					panorama.setRGB(x, y, color);
				}
			}
			ImageIO.write(panorama, "png", dir.resolve("panorama.png").toFile());
			// OptiFine: oben unten/oben/Süden, unten Westen/Norden/Osten; ein heller Balken markiert jeweils die Oberkante
			int[] cells = {0x202020, 0xF0F0F0, 0x2020E0, 0xE0E020, 0xE02020, 0x20C020};
			BufferedImage cube = new BufferedImage(768, 512, BufferedImage.TYPE_INT_RGB);
			for (int y = 0; y < 512; y++) {
				for (int x = 0; x < 768; x++) {
					int cell = x / 256 + y / 256 * 3;
					cube.setRGB(x, y, y % 256 < 24 ? 0xFFFFFF : x % 256 < 24 ? 0x808080 : cells[cell]);
				}
			}
			ImageIO.write(cube, "png", dir.resolve("cube.png").toFile());
		} catch (Exception e) {
			throw new AssertionError("could not write test sky images", e);
		}
	}

	@SuppressWarnings("unchecked")
	private static void set(ClientGameTestContext context, Module module, String settingId, Object value) {
		for (Setting<?> setting : module.settings()) {
			if (setting.id().equals(settingId)) {
				context.runOnClient(c -> ((Setting<Object>) setting).set(value));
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
