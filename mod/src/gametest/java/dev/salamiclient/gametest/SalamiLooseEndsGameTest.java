package dev.salamiclient.gametest;

import com.mojang.authlib.GameProfile;
import dev.salamiclient.SalamiClient;
import dev.salamiclient.emotes.EmoteCatalog;
import dev.salamiclient.emotes.Emotes;
import dev.salamiclient.friends.CallMachine;
import dev.salamiclient.friends.Calls;
import dev.salamiclient.gui.CallOverlay;
import dev.salamiclient.module.Module;
import dev.salamiclient.module.ModuleManager;
import dev.salamiclient.modules.misc.StreamerModeModule;
import dev.salamiclient.modules.visual.ClearFluidModule;
import dev.salamiclient.modules.visual.ItemPhysicsModule;
import dev.salamiclient.modules.visual.NameTagsModule;
import dev.salamiclient.setting.Setting;
import net.fabricmc.fabric.api.client.gametest.v1.FabricClientGameTest;
import net.fabricmc.fabric.api.client.gametest.v1.context.ClientGameTestContext;
import net.fabricmc.fabric.api.client.gametest.v1.context.TestServerContext;
import net.fabricmc.fabric.api.client.gametest.v1.context.TestSingleplayerContext;
import net.minecraft.client.CameraType;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.screens.TitleScreen;
import net.minecraft.client.gui.screens.inventory.InventoryScreen;
import net.minecraft.client.player.RemotePlayer;
import net.minecraft.network.chat.Component;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.entity.Pose;
import net.minecraft.world.phys.AABB;
import net.minecraft.world.scores.PlayerScoreEntry;

import java.lang.reflect.Field;
import java.nio.charset.StandardCharsets;
import java.util.UUID;

/**
 * Die sechs Punkte, die nach der Mod-Prüfung im Dezember 2026 noch offen waren: Anrufe über offenen
 * Bildschirmen (auch im Hauptmenü), abgebrochene Emotes anderer, der Nebel-Regler von „Klares Wasser“,
 * der Streamer-Modus in Seitenleiste und Titeln, die Zeile unter großen Namensschildern und Stapel
 * mit Item-Physik.
 */
public final class SalamiLooseEndsGameTest implements FabricClientGameTest {
	private static final int Y = -60;
	private static final UUID FRIEND = UUID.fromString("0f9a3c52-7d1e-4b8a-9c66-2f1d5e8a7b40");

	@Override
	public void runTest(ClientGameTestContext context) {
		if (!GametestCompat.selected(this)) {
			return;
		}
		ModuleManager modules = SalamiClient.get().modules();
		testLogic(context, modules);
		testCallInMainMenu(context);

		try (TestSingleplayerContext world = context.worldBuilder().create()) {
			GametestCompat.waitForChunksRender(world);
			TestServerContext server = world.getServer();
			server.runCommand("time set day");
			server.runCommand("gamerule doDaylightCycle false");
			server.runCommand("gamerule doMobSpawning false");

			testCallOverInventory(context);
			testCursorReturn(context);
			testEmoteCancel(context);
			testStreamerMode(context, server, modules);
			testScoreLine(context, server, modules);
			testItemStacks(context, server, modules);
		}
	}

	/** Nach Alt+Tab zurück: im Menü ist der Zeiger wieder da und im Fenster, im Spiel bleibt er gefangen. */
	private static void testCursorReturn(ClientGameTestContext context) {
		//? if <26.3 {
		int grabbed = context.computeOnClient(c -> {
			dev.salamiclient.util.CursorReturn.tick(c, false);
			boolean touched = dev.salamiclient.util.CursorReturn.tick(c, true);
			return touched ? -1 : cursorMode(c);
		});
		check(grabbed != -1, "Cursor: touched while playing without a menu");
		context.setScreen(() -> new InventoryScreen(Minecraft.getInstance().player));
		context.waitTicks(2);
		context.runOnClient(c -> {
			long window = c.getWindow().handle();
			check(!dev.salamiclient.util.CursorReturn.tick(c, true), "Cursor: touched although the window never lost focus");
			dev.salamiclient.util.CursorReturn.tick(c, false);
			org.lwjgl.glfw.GLFW.glfwSetInputMode(window, org.lwjgl.glfw.GLFW.GLFW_CURSOR, org.lwjgl.glfw.GLFW.GLFW_CURSOR_HIDDEN);
			check(dev.salamiclient.util.CursorReturn.tick(c, true), "Cursor: not brought back after returning to an open menu");
			check(cursorMode(c) == org.lwjgl.glfw.GLFW.GLFW_CURSOR_NORMAL, "Cursor: still hidden after returning (" + cursorMode(c) + ")");
			double[] x = new double[1];
			double[] y = new double[1];
			org.lwjgl.glfw.GLFW.glfwGetCursorPos(window, x, y);
			check(x[0] >= 0 && y[0] >= 0, "Cursor: outside the window at " + x[0] + ", " + y[0]);
		});
		context.setScreen(() -> null);
		context.waitTicks(2);
		//?}
	}

	//? if <26.3 {
	private static int cursorMode(Minecraft c) {
		return org.lwjgl.glfw.GLFW.glfwGetInputMode(c.getWindow().handle(), org.lwjgl.glfw.GLFW.GLFW_CURSOR);
	}
	//?}

	// ------------------------------------------------------------------ ohne Welt

	private static void testLogic(ClientGameTestContext context, ModuleManager modules) {
		context.runOnClient(c -> {
			// Klares Wasser: der ganze Regler tut etwas (vorher waren 20–50 % alle gleich Minecraft)
			ClearFluidModule.Water water = modules.get(ClearFluidModule.Water.class);
			Object before = get(water, "fog");
			float last = 0f;
			for (int percent = 50; percent >= 5; percent -= 5) {
				set(water, "fog", (double) percent);
				float end = water.fogEnd(96f);
				check(end >= 96f, "Clear Water: fog at " + percent + " % is denser than Minecraft (" + end + ")");
				check(end > last, "Clear Water: fog slider does nothing between " + (percent + 5) + " and " + percent + " % (" + end + ")");
				last = end;
			}
			set(water, "fog", 50.0);
			check(Math.abs(water.fogEnd(96f) - 96f) < 0.01f, "Clear Water: 50 % should be Minecraft's own view distance");
			set(water, "fog", 0.0);
			check(water.fogEnd(96f) > 100_000f, "Clear Water: 0 % should be no fog at all");
			set(water, "fog", before);
			// Klare Lava: schon der oberste Wert ist viel klarer als Minecraft (1 Block)
			ClearFluidModule.Lava lava = modules.get(ClearFluidModule.Lava.class);
			Object lavaBefore = get(lava, "fog");
			set(lava, "fog", 50.0);
			float thick = lava.fogEnd(1f);
			set(lava, "fog", 20.0);
			check(thick >= 30f && lava.fogEnd(1f) > thick, "Clear Lava: fog slider wrong (" + thick + ", " + lava.fogEnd(1f) + ")");
			set(lava, "fog", lavaBefore);

			// Item-Physik: der unterste Gegenstand eines flachen Stapels liegt auf dem Boden, nicht darin.
			// Minecraft reiht die Exemplare um den Ursprung herum auf, Abstand 1,5 × Tiefe.
			AABB flat = new AABB(-0.25, -0.25, -0.015625, 0.25, 0.25, 0.015625);
			for (int count = 1; count <= 5; count++) {
				double half = flat.getZsize() * 1.5 * (count - 1) / 2.0;
				double lowest = ItemPhysicsModule.restingHeight(flat, count) - half - flat.maxZ;
				check(lowest > 0 && lowest < 0.02, "Item Physics: flat stack of " + count + " rests at " + lowest);
			}
			AABB block = new AABB(-0.125, -0.125, -0.125, 0.125, 0.125, 0.125);
			check(Math.abs(ItemPhysicsModule.restingHeight(block, 5) - 0.125f) < 1.0e-4f, "Item Physics: block does not stand on the ground");
		});
	}

	// ------------------------------------------------------------------ Anrufe über Bildschirmen

	/** Im Hauptmenü gibt es kein HUD: der Anruf muss trotzdem zu sehen sein und sich mit der Maus bedienen lassen. */
	private static void testCallInMainMenu(ClientGameTestContext context) {
		CallMachine machine = Calls.machineForTests();
		check(context.computeOnClient(c -> c.screen instanceof TitleScreen), "Calls: test does not start on the title screen");
		check(context.computeOnClient(c -> machine.incoming("0123456789abcdef", FRIEND, "Mia", System.currentTimeMillis())), "Calls: could not simulate an incoming call");
		context.waitTicks(5);
		check(context.computeOnClient(c -> Calls.phase() == CallMachine.Phase.INCOMING && CallOverlay.buttonCount() == 2),
			"Calls: ringing call has no accept/decline buttons in the main menu (" + CallOverlay.buttonCount() + ")");
		context.takeScreenshot("salami-110-call-main-menu");
		// „Ablehnen“ ist der zweite Knopf – echter Mausklick, wie ihn der Spieler macht
		click(context, 1);
		check(context.computeOnClient(c -> Calls.phase() == CallMachine.Phase.IDLE), "Calls: click on decline in the main menu did nothing");
		check(context.computeOnClient(c -> c.screen instanceof TitleScreen), "Calls: the click went through to the title screen");
		context.waitTicks(3);
		check(context.computeOnClient(c -> CallOverlay.buttonCount() == 0), "Calls: buttons stay after the call ended");

		// laufendes Gespräch: ein Knopf zum Auflegen
		context.runOnClient(c -> {
			machine.incoming("0123456789abcdef", FRIEND, "Mia", System.currentTimeMillis());
			machine.accept(System.currentTimeMillis());
			machine.onMessage(com.google.gson.JsonParser.parseString("{\"type\":\"state\",\"state\":\"connected\",\"callId\":\"0123456789abcdef\"}").getAsJsonObject(),
				System.currentTimeMillis() - 65_000);
		});
		context.waitTicks(5);
		check(context.computeOnClient(c -> Calls.phase() == CallMachine.Phase.CONNECTED && CallOverlay.buttonCount() == 1),
			"Calls: running call has no hang-up button in the main menu");
		context.takeScreenshot("salami-110b-call-main-menu-connected");
		click(context, 0);
		check(context.computeOnClient(c -> Calls.phase() == CallMachine.Phase.IDLE), "Calls: click on hang up in the main menu did nothing");
	}

	/** Im Spiel mit offenem Inventar: die Anzeige liegt über dem Bildschirm, nicht darunter. */
	private static void testCallOverInventory(ClientGameTestContext context) {
		CallMachine machine = Calls.machineForTests();
		context.waitTicks(10);
		context.runOnClient(c -> machine.incoming("0123456789abcdef", FRIEND, "Mia", System.currentTimeMillis()));
		context.waitTicks(5);
		context.takeScreenshot("salami-111-call-ingame");
		context.setScreen(() -> new InventoryScreen(Minecraft.getInstance().player));
		context.waitTicks(5);
		check(context.computeOnClient(c -> CallOverlay.buttonCount() == 2), "Calls: no buttons over the inventory");
		context.takeScreenshot("salami-111b-call-inventory");
		click(context, 1);
		check(context.computeOnClient(c -> Calls.phase() == CallMachine.Phase.IDLE), "Calls: click on decline over the inventory did nothing");
		check(context.computeOnClient(c -> c.screen instanceof InventoryScreen), "Calls: the click closed the inventory");
		context.setScreen(() -> null);
		context.waitTicks(3);
	}

	private static void click(ClientGameTestContext context, int button) {
		double[] center = context.computeOnClient(c -> CallOverlay.buttonCenter(button));
		double scale = context.computeOnClient(c -> (double) c.getWindow().getGuiScale());
		context.getInput().setCursorPos(center[0] * scale, center[1] * scale);
		context.waitTick();
		context.getInput().pressMouse(0);
		context.waitTicks(2);
	}

	// ------------------------------------------------------------------ Emotes anderer

	/** Der Abbruch eines Emotes wird nicht übertragen – andere müssen ihn an dem erkennen, was ihn auslöst. */
	private static void testEmoteCancel(ClientGameTestContext context) {
		RemotePlayer other = context.computeOnClient(c -> {
			RemotePlayer player = new RemotePlayer(c.level, new GameProfile(UUID.nameUUIDFromBytes("Tanzbein".getBytes(StandardCharsets.UTF_8)), "Tanzbein"));
			player.setId(910_101);
			player.snapTo(2.5, Y, 4.5, 180F, 0F);
			c.level.addEntity(player);
			return player;
		});
		UUID uuid = other.getUUID();
		TestEmotes.install(context);
		// nichts passiert: das Emote läuft weiter
		context.runOnClient(c -> Emotes.onRemote(uuid, "test_dance"));
		context.waitTicks(20);
		check(Emotes.playingFor(uuid), "Emotes: remote emote stopped although the player did nothing");
		// schleichen
		context.runOnClient(c -> other.setPose(Pose.CROUCHING));
		context.waitTicks(2);
		check(!Emotes.playingFor(uuid), "Emotes: remote emote did not stop when the player sneaked");
		context.runOnClient(c -> other.setPose(Pose.STANDING));
		context.waitTicks(2);
		// schlagen
		context.runOnClient(c -> Emotes.onRemote(uuid, "test_dance"));
		context.waitTicks(5);
		check(Emotes.playingFor(uuid), "Emotes: remote emote did not restart");
		//? if >=26.3 {
		/*context.runOnClient(c -> other.swing(InteractionHand.MAIN_HAND, net.minecraft.world.item.component.SwingAnimation.DEFAULT, false));
		*///?} else
		context.runOnClient(c -> other.swing(InteractionHand.MAIN_HAND));
		context.waitTicks(2);
		check(!Emotes.playingFor(uuid), "Emotes: remote emote did not stop when the player hit");
		context.waitTicks(10);
		// springen (nur nach oben, nicht zur Seite)
		context.runOnClient(c -> Emotes.onRemote(uuid, "test_dance"));
		context.waitTicks(5);
		check(Emotes.playingFor(uuid), "Emotes: remote emote did not restart after the hit");
		context.runOnClient(c -> other.snapTo(2.5, Y + 1.0, 4.5, 180F, 0F));
		context.waitTicks(2);
		check(!Emotes.playingFor(uuid), "Emotes: remote emote did not stop when the player jumped");
		// getroffen werden
		context.runOnClient(c -> {
			other.snapTo(2.5, Y, 4.5, 180F, 0F);
			Emotes.onRemote(uuid, "test_dance");
		});
		context.waitTicks(5);
		context.runOnClient(c -> other.hurtTime = 10);
		context.waitTicks(2);
		check(!Emotes.playingFor(uuid), "Emotes: remote emote did not stop when the player was hit");
		context.runOnClient(c -> {
			other.discard();
			Emotes.clear();
			EmoteCatalog.clearRemote();
		});
	}

	// ------------------------------------------------------------------ Streamer-Modus

	private static void testStreamerMode(ClientGameTestContext context, TestServerContext server, ModuleManager modules) {
		Module streamer = modules.get(StreamerModeModule.class);
		String name = context.computeOnClient(c -> c.getUser().getName());
		context.runOnClient(c -> {
			set(streamer, "alias", "Geheim");
			modules.setEnabled(streamer, true);
		});
		check(context.computeOnClient(c -> new PlayerScoreEntry(name, 7, null, null).ownerName().getString()).equals("Geheim"),
			"Streamer Mode: own name in a sidebar line is not replaced");
		check(context.computeOnClient(c -> new PlayerScoreEntry("Jemand", 7, null, null).ownerName().getString()).equals("Jemand"),
			"Streamer Mode: someone else's name in the sidebar was changed");
		server.runCommand("scoreboard objectives add punkte dummy \"Punkte von " + name + "\"");
		server.runCommand("scoreboard objectives setdisplay sidebar punkte");
		server.runCommand("scoreboard players set " + name + " punkte 7");
		server.runCommand("scoreboard players set Jemand punkte 3");
		server.runCommand("title @p times 0 200 0");
		server.runCommand("title @p subtitle \"Viel Glück, " + name + "\"");
		server.runCommand("title @p title \"Hallo " + name + "!\"");
		server.runCommand("title @p actionbar \"" + name + " ist dran\"");
		context.waitTicks(10);
		check(hudText(context, "title").equals("Hallo Geheim!"), "Streamer Mode: title shows " + hudText(context, "title"));
		check(hudText(context, "subtitle").equals("Viel Glück, Geheim"), "Streamer Mode: subtitle shows " + hudText(context, "subtitle"));
		check(hudText(context, "overlayMessageString").equals("Geheim ist dran"), "Streamer Mode: action bar shows " + hudText(context, "overlayMessageString"));
		context.takeScreenshot("salami-112-streamer-sidebar-title");
		// ohne das Modul bleibt alles, wie es der Server schickt
		context.runOnClient(c -> modules.setEnabled(streamer, false));
		server.runCommand("title @p title \"Hallo " + name + "!\"");
		context.waitTicks(5);
		check(hudText(context, "title").equals("Hallo " + name + "!"), "Streamer Mode: title changed although the module is off");
		check(context.computeOnClient(c -> new PlayerScoreEntry(name, 7, null, null).ownerName().getString()).equals(name),
			"Streamer Mode: sidebar name changed although the module is off");
		server.runCommand("title @p clear");
		server.runCommand("scoreboard objectives remove punkte");
		context.waitTicks(5);
	}

	/** Liest ein Text-Feld des HUD (title, subtitle, overlayMessageString) – dafür gibt es keinen Getter. */
	private static String hudText(ClientGameTestContext context, String field) {
		return context.computeOnClient(c -> {
			//? if >=26.2 {
			/*Object hud = c.gui.hud;
			*///?} else
			Object hud = c.gui;
			try {
				Field f = hud.getClass().getDeclaredField(field);
				f.setAccessible(true);
				Object value = f.get(hud);
				return value instanceof Component component ? component.getString() : "";
			} catch (ReflectiveOperationException e) {
				throw new AssertionError("HUD field " + field + " not found", e);
			}
		});
	}

	// ------------------------------------------------------------------ Namensschilder

	/** Zeile unter dem Namen (Punktestand): bei großen Schildern darf sie nicht in den Namen ragen – fürs Auge. */
	private static void testScoreLine(ClientGameTestContext context, TestServerContext server, ModuleManager modules) {
		Module tags = modules.get(NameTagsModule.class);
		server.runCommand("tp @p 0.5 " + Y + " 0.5 0 0");
		server.runCommand("scoreboard objectives add leben dummy \"Leben\"");
		server.runCommand("scoreboard objectives setdisplay below_name leben");
		// ab 26.x steht die Zeile nur da, wenn der Spieler wirklich einen Punktestand hat
		server.runCommand("scoreboard players set Nachbar leben 20");
		context.waitTicks(5);
		RemotePlayer other = context.computeOnClient(c -> {
			RemotePlayer player = new RemotePlayer(c.level, new GameProfile(UUID.nameUUIDFromBytes("Nachbar".getBytes(StandardCharsets.UTF_8)), "Nachbar"));
			player.setId(910_102);
			player.snapTo(0.5, Y, 4.5, 180F, 0F);
			c.level.addEntity(player);
			return player;
		});
		Object scaleBefore = get(tags, "scale");
		context.runOnClient(c -> {
			modules.setEnabled(tags, true);
			set(tags, "scale", 1.0);
		});
		context.waitTicks(5);
		context.takeScreenshot("salami-113-score-line-normal");
		context.runOnClient(c -> set(tags, "scale", 2.5));
		context.waitTicks(5);
		context.takeScreenshot("salami-113b-score-line-large");
		context.runOnClient(c -> {
			set(tags, "scale", scaleBefore);
			modules.setEnabled(tags, false);
			other.discard();
		});
		server.runCommand("scoreboard objectives remove leben");
		context.waitTicks(3);
	}

	// ------------------------------------------------------------------ Item-Physik

	/** Stapel auf dem Boden: flache Items und Blöcke, einzeln und als voller Stapel – fürs Auge. */
	private static void testItemStacks(ClientGameTestContext context, TestServerContext server, ModuleManager modules) {
		Module physics = modules.get(ItemPhysicsModule.class);
		server.runCommand("kill @e[type=minecraft:item]");
		server.runCommand("tp @p 20.5 " + Y + " 20.5 0 35");
		String[] items = {"diamond", "diamond", "stone", "stone", "iron_sword", "oak_planks"};
		int[] counts = {1, 64, 1, 64, 1, 33};
		for (int i = 0; i < items.length; i++) {
			server.runCommand("summon minecraft:item " + (18.0 + i) + " " + Y + " 22.5 {Item:{id:\"minecraft:" + items[i] + "\",count:" + counts[i] + "},PickupDelay:32767,Age:-32768}");
		}
		context.waitTicks(20);
		context.takeScreenshot("salami-114-item-stacks-vanilla");
		context.runOnClient(c -> modules.setEnabled(physics, true));
		context.waitTicks(10);
		context.takeScreenshot("salami-114b-item-stacks-physics");
		// von der Seite, fast auf Augenhöhe (die Items liegen auf einer Stufe): nichts darf in der Stufe stecken
		server.runCommand("kill @e[type=minecraft:item]");
		server.runCommand("fill 18 " + Y + " 22 23 " + Y + " 22 minecraft:smooth_quartz");
		for (int i = 0; i < items.length; i++) {
			server.runCommand("summon minecraft:item " + (18.5 + i) + " " + (Y + 1) + " 22.5 {Item:{id:\"minecraft:" + items[i] + "\",count:" + counts[i] + "},PickupDelay:32767,Age:-32768}");
		}
		server.runCommand("tp @p 21.0 " + Y + " 19.6 0 12");
		context.runOnClient(c -> c.options.setCameraType(CameraType.FIRST_PERSON));
		context.waitTicks(20);
		context.takeScreenshot("salami-114c-item-stacks-side");
		context.runOnClient(c -> modules.setEnabled(physics, false));
		server.runCommand("kill @e[type=minecraft:item]");
		server.runCommand("fill 18 " + Y + " 22 23 " + Y + " 22 minecraft:air");
		server.runCommand("tp @p 0.5 " + Y + " 0.5 0 0");
		context.waitTicks(3);
	}

	// ------------------------------------------------------------------ Helfer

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
