package dev.salamiclient.gametest;

import dev.salamiclient.SalamiClient;
import dev.salamiclient.gui.ConfigsScreen;
import dev.salamiclient.gui.CosmeticsScreen;
import dev.salamiclient.gui.FriendsScreen;
import dev.salamiclient.gui.ModSettingsScreen;
import dev.salamiclient.gui.ModsScreen;
import dev.salamiclient.gui.SalamiMenuScreen;
import dev.salamiclient.gui.SalamiWindow;
import dev.salamiclient.gui.clickgui.ClickGuiScreen;
import dev.salamiclient.gui.skin.MenuView;
import dev.salamiclient.module.ModuleManager;
import net.fabricmc.fabric.api.client.gametest.v1.FabricClientGameTest;
import net.fabricmc.fabric.api.client.gametest.v1.context.ClientGameTestContext;
import net.fabricmc.fabric.api.client.gametest.v1.context.TestSingleplayerContext;

/**
 * Bilder der Salami-Menüs in echten Größen: 1920 × 1080 bei GUI-Größe 3 und 2 und 854 × 480 – zum Beurteilen
 * von Größe und Design (das Menü soll kompakt sein und das Spiel sichtbar lassen). Läuft nur auf Wunsch:
 * {@code -PsalamiTests=MenuShots} (unter Xvfb mit einem Bildschirm von mindestens 1920 × 1080).
 *
 * <p>Prüft dabei: das Menü passt in jeder Größe ganz ins Fenster, und bei 1920 × 1080 bleibt rundherum Welt frei.
 */
public final class SalamiMenuShotsGameTest implements FabricClientGameTest {
	private record Size(int width, int height, int guiScale, String name) {}

	private static final Size[] SIZES = {
		new Size(1920, 1080, 3, "1080p-gui3"),
		new Size(1920, 1080, 2, "1080p-gui2"),
		new Size(854, 480, 2, "480p-gui2"),
	};

	@Override
	public void runTest(ClientGameTestContext context) {
		String only = System.getProperty("salami.tests");
		if (only == null || !only.toLowerCase(java.util.Locale.ROOT).contains("menushots")) {
			return;
		}
		ModuleManager modules = SalamiClient.get().modules();
		try (TestSingleplayerContext world = context.worldBuilder().create()) {
			GametestCompat.waitForChunksRender(world);
			world.getServer().runCommand("time set noon");
			world.getServer().runCommand("weather clear");
			int[] window = context.computeOnClient(c -> new int[] {c.getWindow().getScreenWidth(), c.getWindow().getScreenHeight()});
			int oldScale = context.computeOnClient(c -> c.options.guiScale().get());
			try {
				for (Size size : SIZES) {
					context.runOnClient(c -> {
						c.getWindow().setWindowed(size.width(), size.height());
						GametestCompat.guiScale(c, size.guiScale());
					});
					context.waitTicks(10);
					int[] real = context.computeOnClient(c -> new int[] {c.getWindow().getScreenWidth(), c.getWindow().getScreenHeight(),
						(int) c.getWindow().getGuiScale()});
					SalamiClient.LOG.info("[MenuShots] {}: Fenster {}x{}, GUI-Größe {}", size.name(), real[0], real[1], real[2]);
					shots(context, modules, size);
				}
			} finally {
				context.runOnClient(c -> {
					c.getWindow().setWindowed(window[0], window[1]);
					GametestCompat.guiScale(c, oldScale);
				});
				context.setScreen(() -> null);
			}
		}
	}

	private static void shots(ClientGameTestContext context, ModuleManager modules, Size size) {
		double scale = context.computeOnClient(c -> (double) c.getWindow().getGuiScale());
		String prefix = "menue-" + size.name() + "-";

		// das kompakte Fenster passt ganz hinein; bei 1080p bleibt rundherum Welt frei
		double[] share = context.computeOnClient(c -> {
			SalamiWindow.Canvas canvas = SalamiWindow.canvas(c.getWindow().getGuiScaledWidth(), c.getWindow().getGuiScaledHeight());
			return new double[] {canvas.w() * canvas.scale() / c.getWindow().getGuiScaledWidth(),
				canvas.h() * canvas.scale() / c.getWindow().getGuiScaledHeight(), canvas.ox(), canvas.oy()};
		});
		check(share[2] >= 0 && share[3] >= 0 && share[0] <= 1 && share[1] <= 1, size.name() + ": menu does not fit the window");
		if (size.height() >= 1080) {
			check(share[0] <= 0.7 && share[1] <= 0.7, size.name() + ": menu covers too much of the screen: " + share[0] + " x " + share[1]);
		}

		context.setScreen(() -> new SalamiMenuScreen(modules, SalamiClient.get().config()));
		context.getInput().setCursorPos(0, 0);
		context.waitTicks(12);
		context.takeScreenshot(prefix + "1-menu");
		double[] tile = context.computeOnClient(c -> c.screen instanceof SalamiMenuScreen menu ? menu.pointOf(MenuView.Kind.COSMETICS) : null);
		check(tile != null, size.name() + ": Salami menu has no Cosmetics entry");
		context.getInput().setCursorPos(tile[0] * scale, tile[1] * scale);
		context.waitTicks(8);
		context.takeScreenshot(prefix + "1b-menu-hover");

		context.setScreen(() -> new ModsScreen(modules, null));
		context.getInput().setCursorPos(0, 0);
		context.waitTicks(12);
		context.takeScreenshot(prefix + "2-mods");
		double[] item = context.computeOnClient(c -> c.screen instanceof ModsScreen mods ? mods.pointOfItem(6) : null);
		check(item != null, size.name() + ": Mods menu: entry 6 not found");
		context.getInput().setCursorPos(item[0] * scale, item[1] * scale);
		context.waitTicks(16);
		context.takeScreenshot(prefix + "2b-mods-hover");

		context.getInput().setCursorPos(0, 0);
		context.setScreen(() -> new ModSettingsScreen(modules, modules.get("zoom").orElseThrow(), null));
		context.waitTicks(12);
		context.takeScreenshot(prefix + "3-settings");

		context.setScreen(() -> new ClickGuiScreen(modules, SalamiClient.get().config()));
		context.waitTicks(12);
		context.takeScreenshot(prefix + "4-panels");

		context.setScreen(() -> new ConfigsScreen(null));
		context.waitTicks(12);
		context.takeScreenshot(prefix + "5-configs");
		context.setScreen(() -> new CosmeticsScreen(null));
		context.waitTicks(12);
		context.takeScreenshot(prefix + "6-cosmetics");
		context.setScreen(() -> new FriendsScreen(null));
		context.waitTicks(12);
		context.takeScreenshot(prefix + "7-friends");
		context.setScreen(() -> null);
		context.waitTicks(2);
	}

	private static void check(boolean condition, String message) {
		if (!condition) {
			throw new AssertionError(message);
		}
	}
}
