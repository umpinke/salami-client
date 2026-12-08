package dev.salamiclient.gametest;

import dev.salamiclient.SalamiClient;
import dev.salamiclient.module.Module;
import dev.salamiclient.module.ModuleManager;
import dev.salamiclient.modules.visual.CustomSkyModule;
import dev.salamiclient.setting.Setting;
import net.fabricmc.fabric.api.client.gametest.v1.FabricClientGameTest;
import net.fabricmc.fabric.api.client.gametest.v1.context.ClientGameTestContext;
import net.fabricmc.fabric.api.client.gametest.v1.context.TestServerContext;
import net.fabricmc.fabric.api.client.gametest.v1.context.TestSingleplayerContext;
import net.minecraft.resources.Identifier;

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
