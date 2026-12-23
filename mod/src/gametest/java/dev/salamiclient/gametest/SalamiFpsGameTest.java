package dev.salamiclient.gametest;

import dev.salamiclient.SalamiClient;
import dev.salamiclient.capes.AnimatedCapes;
import dev.salamiclient.emotes.EmoteCatalog;
import dev.salamiclient.emotes.Emotes;
import dev.salamiclient.module.Module;
import dev.salamiclient.module.ModuleManager;
import dev.salamiclient.modules.visual.CapesModule;
import dev.salamiclient.modules.visual.LightLevelModule;
import dev.salamiclient.modules.visual.ZoomModule;
import dev.salamiclient.render.BoxRender;
import dev.salamiclient.setting.Setting;
import net.fabricmc.fabric.api.client.gametest.v1.FabricClientGameTest;
import net.fabricmc.fabric.api.client.gametest.v1.context.ClientGameTestContext;
import net.fabricmc.fabric.api.client.gametest.v1.context.TestServerContext;
import net.fabricmc.fabric.api.client.gametest.v1.context.TestSingleplayerContext;
import net.minecraft.client.CameraType;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.screens.inventory.InventoryScreen;

import java.util.UUID;

/**
 * FPS-Runde vom Dezember 2026: Das eigene animierte Cape lädt nur noch Bilder hoch, wenn man es
 * sieht (nicht in der Ich-Sicht), weit entfernte Cosmetics fallen weg, und Emotes von Spielern,
 * die gar nicht in der Welt sind, werden nicht eingetragen.
 */
public final class SalamiFpsGameTest implements FabricClientGameTest {
	private static final String CAPE = "salami";

	@Override
	public void runTest(ClientGameTestContext context) {
		if (!GametestCompat.selected(this)) {
			return;
		}
		ModuleManager modules = SalamiClient.get().modules();
		testLogic(context);

		try (TestSingleplayerContext world = context.worldBuilder().create()) {
			GametestCompat.waitForChunksRender(world);
			TestServerContext server = world.getServer();
			server.runCommand("time set day");

			testCapeOnlyWhenSeen(context, modules);
			testLightLevelCulling(context, server, modules);
			testEmoteOfAbsentPlayer(context);
		}
	}

	private static void testLogic(ClientGameTestContext context) {
		context.runOnClient(c -> {
			check(!BoxRender.tooFar(63 * 63, BoxRender.FAR_SMALL), "Cosmetics: hidden although closer than the limit");
			check(BoxRender.tooFar(65 * 65, BoxRender.FAR_SMALL), "Cosmetics: not hidden beyond the limit");
			check(!BoxRender.tooFar(65 * 65, BoxRender.FAR_HAT), "Cosmetics: hats should stay visible further away");
			check(BoxRender.tooFar(97 * 97, BoxRender.FAR_HAT), "Cosmetics: hats not hidden beyond their limit");
			check(ZoomModule.factor() == 1.0, "Zoom: factor should be 1 without zooming");
			float cone = ZoomModule.viewConeCos();
			check(cone > 0f && cone < 1f, "View cone out of range: " + cone);
		});
	}

	/** Dritte Person: das Cape läuft. Ich-Sicht: kein einziger Upload. Inventar offen: läuft wieder. */
	private static void testCapeOnlyWhenSeen(ClientGameTestContext context, ModuleManager modules) {
		Module capes = modules.get(CapesModule.class);
		String oldProperty = System.getProperty("salami.cape");
		System.clearProperty("salami.cape");
		Object oldCape = get(capes, "cape");
		Object oldQuality = get(capes, "resolution");
		Object oldAnimated = get(capes, "animated");
		boolean wasEnabled = capes.isEnabled();
		try {
			context.runOnClient(c -> {
				modules.setEnabled(capes, true);
				set(capes, "resolution", CapesModule.Quality.HD);
				set(capes, "animated", true);
				set(capes, "cape", CapesModule.Cape.SALAMI);
				c.options.setCameraType(CameraType.THIRD_PERSON_BACK);
			});
			boolean painted = false;
			for (int i = 0; i < 1200 && !painted; i++) {
				context.waitTick();
				painted = context.computeOnClient(c -> AnimatedCapes.shownScale(CAPE)) == AnimatedCapes.SCALE_HD;
			}
			check(painted, "Capes: the Salami cape was never painted in HD");

			double third = uploads(context, 60);
			check(third > 0, "Capes: the cape does not animate in third person");

			context.runOnClient(c -> c.options.setCameraType(CameraType.FIRST_PERSON));
			context.waitTicks(10); // ein schon vorbereitetes Bild darf noch durch
			double first = uploads(context, 60);
			check(first == 0, "Capes: " + first + " texture uploads in first person, where nobody sees the cape");
			check(context.computeOnClient(c -> AnimatedCapes.shownScale(CAPE)) == AnimatedCapes.SCALE_HD, "Capes: the cape was dropped in first person");

			context.setScreen(() -> new InventoryScreen(Minecraft.getInstance().player));
			double inventory = uploads(context, 60);
			context.setScreen(() -> null);
			check(inventory > 0, "Capes: the cape does not animate in the inventory");

			context.runOnClient(c -> c.options.setCameraType(CameraType.THIRD_PERSON_BACK));
			double again = uploads(context, 60);
			check(again > 0, "Capes: the cape does not start again after first person");
			SalamiClient.LOG.info("[Fps] Cape-Uploads in 3 s: dritte Person {}, Ich-Sicht {}, Inventar {}, wieder dritte Person {}",
				(int) third, (int) first, (int) inventory, (int) again);
		} finally {
			context.runOnClient(c -> {
				c.options.setCameraType(CameraType.FIRST_PERSON);
				set(capes, "cape", oldCape);
				set(capes, "resolution", oldQuality);
				set(capes, "animated", oldAnimated);
				modules.setEnabled(capes, wasEnabled);
			});
			if (oldProperty != null) {
				System.setProperty("salami.cape", oldProperty);
			}
		}
	}

	/** Light Level zeichnet nur, was im Bild liegt – nicht mehr alles vor der Kamera. */
	private static void testLightLevelCulling(ClientGameTestContext context, TestServerContext server, ModuleManager modules) {
		LightLevelModule light = modules.get(LightLevelModule.class);
		boolean wasEnabled = light.isEnabled();
		Object oldRange = get(light, "range");
		try {
			server.runCommand("time set midnight");
			server.runCommand("tp @p 300.5 -60 0.5 0 0");
			context.runOnClient(c -> {
				set(light, "range", 24.0);
				modules.setEnabled(light, true);
			});
			context.waitTicks(60); // Licht verteilen und einen ganzen Suchdurchlauf abwarten
			int marks = context.computeOnClient(c -> light.markCount());
			int ahead = context.computeOnClient(c -> light.drawnCount());
			check(marks > 500, "Light Level: only " + marks + " marks on a dark plain");
			check(ahead > 0, "Light Level: nothing drawn although the plain ahead is dark");
			check(ahead < marks * 0.45, "Light Level: " + ahead + " of " + marks + " marks drawn looking straight ahead – nothing is left out");
			server.runCommand("tp @p 300.5 -60 0.5 0 90");
			context.waitTicks(10);
			int down = context.computeOnClient(c -> light.drawnCount());
			check(down > 0 && down < marks, "Light Level: looking down draws " + down + " of " + marks);
			server.runCommand("tp @p 300.5 -60 0.5 0 -90");
			context.waitTicks(10);
			int up = context.computeOnClient(c -> light.drawnCount());
			check(up < ahead, "Light Level: looking at the sky still draws " + up + " marks");
			SalamiClient.LOG.info("[Fps] Light Level: {} Markierungen, gezeichnet geradeaus {}, nach unten {}, nach oben {}", marks, ahead, down, up);
		} finally {
			context.runOnClient(c -> {
				set(light, "range", oldRange);
				modules.setEnabled(light, wasEnabled);
			});
			server.runCommand("time set day");
			server.runCommand("tp @p 0.5 -60 0.5 0 0");
		}
	}

	private static double uploads(ClientGameTestContext context, int ticks) {
		context.runOnClient(c -> AnimatedCapes.takeStats());
		context.waitTicks(ticks);
		return context.computeOnClient(c -> AnimatedCapes.takeStats())[0];
	}

	private static void testEmoteOfAbsentPlayer(ClientGameTestContext context) {
		UUID stranger = UUID.fromString("5b0e7a51-93c4-4d2f-8e1a-6c7d9f3b2a10");
		TestEmotes.install(context);
		context.runOnClient(c -> Emotes.onRemote(stranger, "test_dance"));
		context.waitTicks(2);
		check(!Emotes.playingFor(stranger), "Emotes: an emote of a player who is not in this world was kept");
		context.runOnClient(c -> EmoteCatalog.clearRemote());
	}

	private static Object get(Module module, String settingId) {
		for (Setting<?> setting : module.settings()) {
			if (setting.id().equals(settingId)) {
				return setting.get();
			}
		}
		throw new AssertionError("Setting " + settingId + " not found in " + module.id());
	}

	@SuppressWarnings("unchecked")
	private static void set(Module module, String settingId, Object value) {
		for (Setting<?> setting : module.settings()) {
			if (setting.id().equals(settingId)) {
				((Setting<Object>) setting).set(value);
				return;
			}
		}
		throw new AssertionError("Setting " + settingId + " not found in " + module.id());
	}

	private static void check(boolean condition, String message) {
		if (!condition) {
			throw new AssertionError(message);
		}
	}
}
