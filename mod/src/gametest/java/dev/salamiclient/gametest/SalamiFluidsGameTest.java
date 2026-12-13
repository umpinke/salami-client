package dev.salamiclient.gametest;

import dev.salamiclient.SalamiClient;
import dev.salamiclient.module.Module;
import dev.salamiclient.module.ModuleManager;
import dev.salamiclient.modules.visual.ClearFluidModule;
import dev.salamiclient.modules.visual.OverlayModule;
import net.fabricmc.fabric.api.client.gametest.v1.FabricClientGameTest;
import net.fabricmc.fabric.api.client.gametest.v1.context.ClientGameTestContext;
import net.fabricmc.fabric.api.client.gametest.v1.context.TestServerContext;
import net.fabricmc.fabric.api.client.gametest.v1.context.TestSingleplayerContext;

/** Klares Wasser und klare Lava: Sicht von außen und von innen, vorher, an und wieder aus. */
public final class SalamiFluidsGameTest implements FabricClientGameTest {
	@Override
	public void runTest(ClientGameTestContext context) {
		if (!GametestCompat.selected(this)) {
			return;
		}
		ModuleManager modules = SalamiClient.get().modules();
		Module water = modules.get(ClearFluidModule.Water.class);
		Module lava = modules.get(ClearFluidModule.Lava.class);

		try (TestSingleplayerContext world = context.worldBuilder().adjustSettings(settings -> settings.setAllowCommands(true)).create()) {
			GametestCompat.waitForChunksRender(world);
			TestServerContext server = world.getServer();
			server.runCommand("gamerule minecraft:send_command_feedback false");
			server.runCommand("time set 6000");
			server.runCommand("gamemode creative @a");
			server.runCommand("tp @p 500.5 -58 -3.5 0 45");
			context.waitTicks(20);
			// links Lava, rechts Wasser; im Grund und an der Rückwand bunte Blöcke zum Durchsehen
			for (String pool : new String[] {"501 %s 0 507 %s 33 lava", "493 %s 0 499 %s 33 water"}) {
				String[] p = pool.split(" ");
				String x = p[0] + " ";
				String end = p[3] + " ";
				server.runCommand("fill " + x + "-64 0 " + end + "-64 33 minecraft:quartz_block");
				for (int z = 3; z < 33; z += 8) {
					server.runCommand("fill " + x + "-64 " + z + " " + end + "-64 " + z + " minecraft:emerald_block");
				}
				server.runCommand("fill " + x + "-63 33 " + end + "-61 33 minecraft:diamond_block");
				server.runCommand("fill " + x + "-63 0 " + end + "-61 32 minecraft:" + p[6]);
			}
			context.waitTicks(10);
			context.runOnClient(c -> GametestCompat.hideHud(c, true));
			shots(context, world, server, "salami-90-fluids-off");

			context.runOnClient(c -> {
				modules.setEnabled(water, true);
				modules.setEnabled(lava, true);
			});
			settle(context, world);
			shots(context, world, server, "salami-91-fluids-on");
			check(context.computeOnClient(c -> water.isEnabled() && lava.isEnabled()), "Clear Water/Lava crashed and was disabled");

			context.runOnClient(c -> {
				modules.setEnabled(water, false);
				modules.setEnabled(lava, false);
			});
			settle(context, world);
			shots(context, world, server, "salami-92-fluids-off-again");
			context.runOnClient(c -> GametestCompat.hideHud(c, false));
		}
	}

	private static void shots(ClientGameTestContext context, TestSingleplayerContext world, TestServerContext server, String name) {
		String[][] views = {{"above", "500.5 -57 -4.5 0 40"}, {"in-water", "496.5 -63 0.5 0 0"}, {"in-lava", "504.5 -63 0.5 0 0"}};
		for (String[] view : views) {
			server.runCommand("tp @p " + view[1]);
			context.waitTicks(view[0].equals("above") ? 20 : 8);
			GametestCompat.waitForChunksRender(world);
			context.takeScreenshot(name + "-" + view[0]);
		}
		server.runCommand("tp @p 500.5 -57 -4.5 0 40");
		context.waitTicks(5);
	}

	/** Warten, bis das Neuladen der Texturen durch ist und die Welt wieder gezeichnet wird. */
	private static void settle(ClientGameTestContext context, TestSingleplayerContext world) {
		context.waitTicks(5);
		context.waitFor(c -> OverlayModule.settled() && !GametestCompat.hasOverlay(c), 2400);
		context.waitTicks(10);
		GametestCompat.waitForChunksRender(world);
		context.waitTicks(10);
	}

	private static void check(boolean condition, String message) {
		if (!condition) {
			throw new AssertionError(message);
		}
	}
}
