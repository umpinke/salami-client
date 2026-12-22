package dev.salamiclient.gametest;

import com.mojang.blaze3d.platform.NativeImage;
import dev.salamiclient.SalamiClient;
import dev.salamiclient.gui.CrosshairEditorScreen;
import dev.salamiclient.module.ModuleManager;
import dev.salamiclient.modules.visual.CrosshairModule;
import dev.salamiclient.setting.Setting;
import net.fabricmc.fabric.api.client.gametest.v1.FabricClientGameTest;
import net.fabricmc.fabric.api.client.gametest.v1.context.ClientGameTestContext;
import net.fabricmc.fabric.api.client.gametest.v1.context.TestSingleplayerContext;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;

/**
 * Gemaltes Fadenkreuz: sitzt auf den Bildschirmpixel genau in der Mitte, egal wo im Raster gemalt wurde und wie
 * groß es ist. Gemessen wird an Screenshots, wo die (magentafarbenen) Pixel liegen.
 *
 * <pre>./gradlew :1.21.11:runClientGameTest -PsalamiTests=CrosshairCenter</pre>
 */
public final class SalamiCrosshairCenterGameTest implements FabricClientGameTest {
	private static final int MAGENTA = 0xFFFF00FF;

	@Override
	public void runTest(ClientGameTestContext context) {
		if (!GametestCompat.selected(this)) {
			return;
		}
		ModuleManager modules = SalamiClient.get().modules();
		CrosshairModule crosshair = modules.get(CrosshairModule.class);
		try (TestSingleplayerContext world = context.worldBuilder().create()) {
			GametestCompat.waitForChunksRender(world);
			boolean wasEnabled = crosshair.isEnabled();
			context.runOnClient(c -> modules.setEnabled(crosshair, true));
			set(crosshair, "color", MAGENTA);
			set(crosshair, "outline", false);
			try {
				// in der Mitte des Rasters
				draw(context, crosshair, new int[][] {{7, 7}});
				for (double scale : new double[] {1, 2, 4}) {
					set(crosshair, "pixel_scale", scale);
					expect(context, "mitte-" + (int) scale, 0, 0);
				}
				// ganz in der Ecke, 3 x 2 Pixel (gerade Höhe): trotzdem mittig
				draw(context, crosshair, new int[][] {{1, 2}, {2, 2}, {3, 2}, {1, 3}, {3, 3}});
				for (double scale : new double[] {1, 2, 4}) {
					set(crosshair, "pixel_scale", scale);
					expect(context, "ecke-" + (int) scale, 0, 0);
				}
				// „Immer mittig“ aus: der Abstand zur Rastermitte bleibt (5 Pixel links, 4,5 Pixel darüber)
				set(crosshair, "centered", false);
				int gui = context.computeOnClient(c -> (int) c.getWindow().getGuiScale());
				expect(context, "aus-4", -5 * 4 * gui, -4.5 * 4 * gui);
			} catch (IOException e) {
				throw new AssertionError("CrosshairCenter: screenshot", e);
			} finally {
				context.runOnClient(c -> {
					crosshair.settings().forEach(Setting::resetAll);
					modules.setEnabled(crosshair, wasEnabled);
				});
			}
		}
	}

	private static void draw(ClientGameTestContext context, CrosshairModule crosshair, int[][] pixels) {
		context.runOnClient(c -> {
			crosshair.drawing().set(dev.salamiclient.setting.PixelGrid.empty(15));
			CrosshairEditorScreen editor = new CrosshairEditorScreen(crosshair, null);
			c.setScreen(editor);
			editor.setMirrorForTest("NONE");
			for (int[] p : pixels) {
				editor.paintForTest(p[0], p[1]);
			}
		});
		context.waitTicks(2);
		context.takeScreenshot("salami-crosshair-center-editor-" + pixels.length);
		context.setScreen(() -> null);
		context.waitTicks(2);
	}

	/** Mitte der magentafarbenen Pixel gegen die Bildmitte, auf einen Bildschirmpixel genau. */
	private static void expect(ClientGameTestContext context, String name, double dx, double dy) throws IOException {
		context.waitTicks(3);
		Path shot = context.takeScreenshot("salami-crosshair-center-" + name);
		try (InputStream in = Files.newInputStream(shot); NativeImage image = NativeImage.read(in)) {
			int minX = Integer.MAX_VALUE;
			int minY = Integer.MAX_VALUE;
			int maxX = -1;
			int maxY = -1;
			for (int y = 0; y < image.getHeight(); y++) {
				for (int x = 0; x < image.getWidth(); x++) {
					if ((image.getPixel(x, y) & 0xFFFFFF) == (MAGENTA & 0xFFFFFF)) {
						minX = Math.min(minX, x);
						maxX = Math.max(maxX, x);
						minY = Math.min(minY, y);
						maxY = Math.max(maxY, y);
					}
				}
			}
			check(maxX >= 0, name + ": no crosshair on the screenshot");
			double offX = (minX + maxX + 1) / 2.0 - image.getWidth() / 2.0;
			double offY = (minY + maxY + 1) / 2.0 - image.getHeight() / 2.0;
			SalamiClient.LOG.info("[Gametest] CrosshairCenter {}: {}x{} px, off {} / {}", name, maxX - minX + 1, maxY - minY + 1, offX, offY);
			check(Math.abs(offX - dx) <= 0.5 && Math.abs(offY - dy) <= 0.5, name + ": off by " + offX + " / " + offY + " instead of " + dx + " / " + dy);
		}
	}

	@SuppressWarnings("unchecked")
	private static void set(CrosshairModule module, String settingId, Object value) {
		for (Setting<?> setting : module.settings()) {
			if (setting.id().equals(settingId)) {
				((Setting<Object>) setting).set(value);
				return;
			}
		}
		throw new IllegalArgumentException("no setting " + settingId);
	}

	private static void check(boolean condition, String message) {
		if (!condition) {
			throw new AssertionError("CrosshairCenter: " + message);
		}
	}
}
