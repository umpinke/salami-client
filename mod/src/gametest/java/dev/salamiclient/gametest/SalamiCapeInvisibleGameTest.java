package dev.salamiclient.gametest;

import com.mojang.blaze3d.platform.NativeImage;
import dev.salamiclient.SalamiClient;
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
 * Salami Capes, Einstellung „Auch wenn unsichtbar“: Mit Unsichtbarkeit bleibt das eigene Cape zu sehen; ist die
 * Einstellung aus, verschwindet es wie im normalen Spiel. Verglichen wird die Bildmitte zweier Screenshots.
 *
 * <pre>./gradlew :1.21.11:runClientGameTest -PsalamiTests=CapeInvisible</pre>
 */
public final class SalamiCapeInvisibleGameTest implements FabricClientGameTest {
	@Override
	public void runTest(ClientGameTestContext context) {
		if (!GametestCompat.selected(this)) {
			return;
		}
		ModuleManager modules = SalamiClient.get().modules();
		Module capes = modules.get(CapesModule.class);

		try (TestSingleplayerContext world = context.worldBuilder().create()) {
			GametestCompat.waitForChunksRender(world);
			TestServerContext server = world.getServer();
			server.runCommand("time set noon");
			server.runCommand("weather clear");
			// von schräg oben auf den Rücken: dahinter nur Gras, keine ziehenden Wolken
			server.runCommand("tp @p 900.5 -60 0.5 180 35");
			System.clearProperty("salami.cape");
			boolean wasEnabled = capes.isEnabled();
			context.runOnClient(c -> {
				modules.setEnabled(capes, true);
				c.options.setCameraType(CameraType.THIRD_PERSON_BACK);
				GametestCompat.hideHud(c, true);
			});
			// festes Bild, damit sich zwischen den Screenshots nur die Einstellung ändert
			set(capes, "cape", CapesModule.Cape.PEPPERONI);
			context.waitTicks(40);
			context.runOnClient(c -> {
				c.player.setYBodyRot(c.player.getYRot());
				c.player.yBodyRotO = c.player.getYRot();
			});
			context.waitTicks(10);
			try {
				Path visible = context.takeScreenshot("salami-cape-invisible-0-normal");
				server.runCommand("effect give @p minecraft:invisibility infinite 0 true");
				context.waitTicks(20);
				check(context.computeOnClient(c -> c.player.isInvisible()), "CapeInvisible: player is not invisible");

				set(capes, "invisible", true);
				context.waitTicks(5);
				Path on = context.takeScreenshot("salami-cape-invisible-1-on");
				set(capes, "invisible", false);
				context.waitTicks(5);
				Path off = context.takeScreenshot("salami-cape-invisible-2-off");
				set(capes, "invisible", true);
				context.waitTicks(5);
				Path again = context.takeScreenshot("salami-cape-invisible-3-on-again");

				long cape = differing(on, off);
				long noise = differing(on, again);
				long body = differing(visible, on);
				SalamiClient.LOG.info("[Gametest] CapeInvisible: cape {} px, noise {} px, body {} px", cape, noise, body);
				check(cape > 400, "CapeInvisible: cape is not drawn while invisible (" + cape + " px differ)");
				check(noise < cape / 4, "CapeInvisible: pictures are not stable (" + noise + " of " + cape + " px)");
				check(body > 400, "CapeInvisible: the body is still drawn (" + body + " px differ)");
			} catch (IOException e) {
				throw new AssertionError("CapeInvisible: screenshot", e);
			} finally {
				server.runCommand("effect clear @p");
				set(capes, "invisible", true);
				set(capes, "cape", CapesModule.Cape.LAUNCHER);
				context.runOnClient(c -> {
					modules.setEnabled(capes, wasEnabled);
					c.options.setCameraType(CameraType.FIRST_PERSON);
					GametestCompat.hideHud(c, false);
				});
			}
		}
	}

	/** Zählt in der Bildmitte (wo die Figur steht) die Pixel, die sich deutlich unterscheiden. */
	private static long differing(Path first, Path second) throws IOException {
		try (InputStream a = Files.newInputStream(first); NativeImage one = NativeImage.read(a);
			InputStream b = Files.newInputStream(second); NativeImage two = NativeImage.read(b)) {
			int width = Math.min(one.getWidth(), two.getWidth());
			int height = Math.min(one.getHeight(), two.getHeight());
			long count = 0;
			for (int y = height / 5; y < height * 4 / 5; y++) {
				for (int x = width / 3; x < width * 2 / 3; x++) {
					int p = one.getPixel(x, y);
					int q = two.getPixel(x, y);
					int diff = Math.abs((p >> 16 & 0xFF) - (q >> 16 & 0xFF)) + Math.abs((p >> 8 & 0xFF) - (q >> 8 & 0xFF)) + Math.abs((p & 0xFF) - (q & 0xFF));
					if (diff > 60) {
						count++;
					}
				}
			}
			return count;
		}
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
