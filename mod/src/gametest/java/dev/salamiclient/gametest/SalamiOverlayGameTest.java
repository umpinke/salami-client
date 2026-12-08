package dev.salamiclient.gametest;

import dev.salamiclient.SalamiClient;
import dev.salamiclient.module.Module;
import dev.salamiclient.module.ModuleManager;
import dev.salamiclient.modules.visual.OverlayModule;
import net.fabricmc.fabric.api.client.gametest.v1.FabricClientGameTest;
import net.fabricmc.fabric.api.client.gametest.v1.context.ClientGameTestContext;
import net.fabricmc.fabric.api.client.gametest.v1.context.TestServerContext;
import net.fabricmc.fabric.api.client.gametest.v1.context.TestSingleplayerContext;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.screens.inventory.InventoryScreen;

/** Overlay: Erze mit Rand, klares Glas und farbige Fenster – einschalten lädt die Texturen neu, ausschalten stellt sie wieder her. */
public final class SalamiOverlayGameTest implements FabricClientGameTest {
	private static final int FEET_Y = -60;
	private static final String[] BLOCKS = {
		"coal_ore", "iron_ore", "copper_ore", "gold_ore", "redstone_ore", "emerald_ore", "lapis_ore", "diamond_ore",
		"deepslate_diamond_ore", "nether_gold_ore", "nether_quartz_ore", "ancient_debris", "glass", "red_stained_glass", "stone",
	};

	@Override
	public void runTest(ClientGameTestContext context) {
		if (!GametestCompat.selected(this)) {
			return;
		}
		ModuleManager modules = SalamiClient.get().modules();
		Module overlay = modules.get(OverlayModule.class);

		try (TestSingleplayerContext world = context.worldBuilder().adjustSettings(settings -> settings.setAllowCommands(true)).create()) {
			GametestCompat.waitForChunksRender(world);
			TestServerContext server = world.getServer();
			server.runCommand("time set 6000");
			server.runCommand("tp @p 500.5 " + FEET_Y + " 0.5 0 -8");
			context.waitTicks(20);
			// zwei Reihen Blöcke vor dem Spieler, dahinter eine Wand, damit man durch das Glas etwas sieht
			for (int i = 0; i < BLOCKS.length; i++) {
				int x = 497 + i % 8;
				int y = FEET_Y + 1 + i / 8;
				server.runCommand("setblock " + x + " " + y + " 4 minecraft:" + BLOCKS[i]);
				server.runCommand("setblock " + x + " " + y + " 6 minecraft:oak_planks");
			}
			context.waitTicks(10);
			GametestCompat.waitForChunksRender(world);
			context.runOnClient(c -> GametestCompat.hideHud(c, true));
			context.takeScreenshot("salami-80-overlay-off-blocks");

			context.runOnClient(c -> modules.setEnabled(overlay, true));
			settle(context, world);
			context.takeScreenshot("salami-81-overlay-on-blocks");
			context.runOnClient(c -> GametestCompat.hideHud(c, false));
			context.setScreen(() -> new InventoryScreen(Minecraft.getInstance().player));
			context.waitTicks(5);
			context.takeScreenshot("salami-82-overlay-on-inventory");
			context.setScreen(() -> null);
			check(context.computeOnClient(c -> overlay.isEnabled()), "Overlay crashed and was disabled");

			context.runOnClient(c -> modules.setEnabled(overlay, false));
			settle(context, world);
			context.setScreen(() -> new InventoryScreen(Minecraft.getInstance().player));
			context.waitTicks(5);
			context.takeScreenshot("salami-83-overlay-off-inventory");
			context.setScreen(() -> null);
		}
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
