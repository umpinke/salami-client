package dev.salamiclient.gametest;

import com.mojang.blaze3d.platform.InputConstants;
import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.google.gson.JsonPrimitive;
import dev.salamiclient.SalamiClient;
import dev.salamiclient.config.ConfigManager;
import dev.salamiclient.gui.CrosshairEditorScreen;
import dev.salamiclient.gui.ModSettingsScreen;
import dev.salamiclient.gui.ModsScreen;
import dev.salamiclient.module.Module;
import dev.salamiclient.module.ModuleManager;
import dev.salamiclient.modules.hud.CpsModule;
import dev.salamiclient.modules.misc.ChatTweaksModule;
import dev.salamiclient.modules.visual.BlockOutlineModule;
import dev.salamiclient.modules.visual.CrosshairModule;
import dev.salamiclient.setting.ColorSetting;
import dev.salamiclient.setting.PixelGrid;
import dev.salamiclient.setting.PixelGridListSetting;
import dev.salamiclient.setting.Setting;
import dev.salamiclient.setting.StringListSetting;
import dev.salamiclient.util.ChatLines;
import dev.salamiclient.util.ChatStacker;
import net.fabricmc.fabric.api.client.gametest.v1.FabricClientGameTest;
import net.fabricmc.fabric.api.client.gametest.v1.context.ClientGameTestContext;
import net.fabricmc.fabric.api.client.gametest.v1.context.TestSingleplayerContext;
import net.minecraft.client.Minecraft;
import net.minecraft.network.chat.Component;

import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.time.LocalTime;
import java.util.List;

/**
 * Mod-Menü-Ausbau: Farbeffekte (Regenbogen, Verlauf, Pulsieren) samt Speichern, Chat-Stapeln
 * („Nachricht (x3)“) und Wortfilter, Pixelbilder für das eigene Fadenkreuz (Speichern, Teilen-Code,
 * strenge Prüfung), der Zeichen-Bildschirm, Block Outline mit Füllung/Verlauf und: eine Config aus
 * der Zeit vor dem Umbau lädt mit allen alten Werten.
 */
public final class SalamiModMenuGameTest implements FabricClientGameTest {
	@Override
	public void runTest(ClientGameTestContext context) {
		if (!GametestCompat.selected(this)) {
			return;
		}
		ModuleManager modules = SalamiClient.get().modules();

		testColorEffects();
		testChatStacker();
		testPixelGrid();
		testOldConfig(context, modules);
		testChatProcess(context, modules);

		try (TestSingleplayerContext world = context.worldBuilder().create()) {
			GametestCompat.waitForChunksRender(world);
			// schräg nach unten: der Boden unter den Füßen ist anvisiert (Block Outline)
			world.getServer().runCommand("tp @p 700.5 -60 0.5 0 60");
			context.waitTicks(10);

			testLiveChat(context, modules);
			testCrosshairEditor(context, modules);
			testBlockOutline(context, modules);
			testSettingsScreens(context, modules);
		}
	}

	// ------------------------------------------------------------------ Farbe mit Effekt

	private static void testColorEffects() {
		long period = 4000;
		int red = 0xFFFF0000;
		int blue = 0xFF0000FF;
		// Regenbogen: der Farbton läuft weiter, Deckkraft bleibt
		int a = ColorSetting.compute(0x80FF0000, blue, ColorSetting.Effect.RAINBOW, 4, 100, 0, 0F);
		int b = ColorSetting.compute(0x80FF0000, blue, ColorSetting.Effect.RAINBOW, 4, 100, period / 3, 0F);
		check(a != b && (a >>> 24) == 0x80 && (b >>> 24) == 0x80, "rainbow does not move: " + Integer.toHexString(a) + " " + Integer.toHexString(b));
		float hueA = ColorSetting.toHsv(a)[0];
		float hueB = ColorSetting.toHsv(b)[0];
		check(Math.abs(hueB - hueA - 1 / 3F) < 0.02F, "rainbow hue step wrong: " + hueA + " -> " + hueB);
		// Versatz = Welle: ein Drittel Umlauf Versatz ist dieselbe Farbe wie ein Drittel später
		int shifted = ColorSetting.compute(0x80FF0000, blue, ColorSetting.Effect.RAINBOW, 4, 100, 0, 1 / 3F);
		check(Math.abs(ColorSetting.toHsv(shifted)[0] - hueB) < 0.02F, "argbAt offset is not a phase shift");
		// Verlauf: Anfang = Farbe 1, Hälfte = Farbe 2
		check(ColorSetting.compute(red, blue, ColorSetting.Effect.GRADIENT, 4, 80, 0, 0F) == red, "gradient start is not color 1");
		check(ColorSetting.compute(red, blue, ColorSetting.Effect.GRADIENT, 4, 80, period / 2, 0F) == blue, "gradient middle is not color 2");
		// Pulsieren: Ruhe = Farbe 1, Ausschlag in Richtung Farbe 2
		check(ColorSetting.compute(red, blue, ColorSetting.Effect.PULSE, 4, 80, period * 3 / 4, 0F) == red, "pulse rest is not color 1");
		int peak = ColorSetting.compute(red, blue, ColorSetting.Effect.PULSE, 4, 80, Math.round(period * 0.175), 0F);
		check((peak & 0xFF) > 0xF0, "pulse peak does not reach color 2: " + Integer.toHexString(peak));
		check(ColorSetting.compute(red, blue, ColorSetting.Effect.SOLID, 4, 80, 1234, 0.3F) == red, "solid color changes");

		// Speichern: Effekt, Tempo, Sättigung und zweite Farbe überleben; „chroma“ nur beim Regenbogen
		ColorSetting probe = new ColorSetting("probe", 0xFF112233);
		probe.setEffect(ColorSetting.Effect.GRADIENT);
		probe.setSpeed(7.5);
		probe.setSaturation(55);
		probe.setColor2(0xFF00FF00);
		JsonElement saved = probe.toJson();
		ColorSetting loaded = new ColorSetting("probe", 0);
		loaded.fromJson(saved);
		check(loaded.effect() == ColorSetting.Effect.GRADIENT && loaded.speed() == 7.5 && loaded.saturation() == 55
			&& loaded.color2() == 0xFF00FF00 && loaded.get() == 0xFF112233, "color effect did not survive saving: " + saved);
		check(!saved.getAsJsonObject().get("chroma").getAsBoolean(), "gradient written as rainbow for old versions: " + saved);
		probe.setEffect(ColorSetting.Effect.RAINBOW);
		check(probe.toJson().getAsJsonObject().get("chroma").getAsBoolean(), "rainbow without the old chroma flag");
		// Datei von früher: nur {color, chroma}
		JsonObject old = new JsonObject();
		old.addProperty("color", "#FF336699");
		old.addProperty("chroma", true);
		loaded.fromJson(old);
		check(loaded.isChroma() && loaded.get() == 0xFF336699 && loaded.speed() == ColorSetting.DEFAULT_SPEED && loaded.saturation() >= 60,
			"old rainbow color not read: " + loaded.effect() + " " + loaded.saturation());
		loaded.fromJson(new JsonPrimitive("#FF445566"));
		check(!loaded.isAnimated() && loaded.get() == 0xFF445566, "old plain color not read");
		ColorSetting fixed = new ColorSetting("probe", 0xFF000000).noChroma();
		fixed.setEffect(ColorSetting.Effect.PULSE);
		check(!fixed.isAnimated(), "effect on a color that does not allow it");
	}

	// ------------------------------------------------------------------ Chat

	private static void testChatStacker() {
		ChatStacker<String> stacker = new ChatStacker<>();
		check(stacker.add("hallo", 1, 60_000, 0).count() == 1, "first message counted twice");
		stacker.bind("line1");
		ChatStacker.Result<String> second = stacker.add("hallo", 1, 60_000, 1000);
		check(second.count() == 2 && "line1".equals(second.replaced()), "repeat not stacked: " + second);
		stacker.bind("line2");
		check(stacker.add("hallo", 1, 60_000, 2000).count() == 3, "third repeat not counted");
		check(stacker.add("anders", 1, 60_000, 3000).count() == 1, "different message stacked");
		// Fenster 1: nur direkt davor; Fenster 3: auch mit einer Nachricht dazwischen
		check(stacker.add("hallo", 1, 60_000, 4000).count() == 1, "window 1 looked past another message");
		stacker.add("x", 3, 60_000, 5000);
		check(stacker.add("hallo", 3, 60_000, 6000).count() == 2, "window 3 did not find the message two back");
		// zu alt
		check(stacker.add("hallo", 3, 1000, 60_000).count() == 1, "old message still stacked");
		// Trennlinien und Leerzeilen nie
		check(!ChatStacker.stackable("----------") && !ChatStacker.stackable("  ") && !ChatStacker.stackable("=== ==="),
			"separator lines are stackable");
		stacker.add("----------", 1, 0, 70_000);
		check(stacker.add("----------", 1, 0, 70_001).count() == 1, "separator line stacked");
		stacker.clear();
		check(stacker.add("hallo", 20, 0, 80_000).count() == 1, "clear did not reset counters");
	}

	private static void testChatProcess(ClientGameTestContext context, ModuleManager modules) {
		ChatTweaksModule chat = modules.get(ChatTweaksModule.class);
		context.runOnClient(c -> {
			set(chat, "timestamps", false);
			ChatTweaksModule.cleared();
		});
		LocalTime noon = LocalTime.of(12, 0);
		String result = context.computeOnClient(c -> {
			ChatTweaksModule.Incoming first = chat.process(Component.literal("Spam"), 1000, noon);
			ChatTweaksModule.Incoming second = chat.process(Component.literal("Spam"), 2000, noon);
			ChatTweaksModule.Incoming third = chat.process(Component.literal("Spam"), 3000, noon);
			boolean chain = second.replaced() == first.shown() && third.replaced() == second.shown();
			return first.shown().getString() + "|" + second.shown().getString() + "|" + third.shown().getString() + "|" + chain;
		});
		check(result.equals("Spam|Spam (x2)|Spam (x3)|true"), "chat stacking wrong: " + result);
		String formats = context.computeOnClient(c -> {
			set(chat, "stack_format", ChatTweaksModule.StackFormat.BRACKET);
			chat.process(Component.literal("Format"), 10_000, noon);
			String bracket = chat.process(Component.literal("Format"), 10_001, noon).shown().getString();
			set(chat, "timestamps", true);
			set(chat, "timestamp_format", ChatTweaksModule.TimeFormat.HH_MM_SS);
			String time = chat.process(Component.literal("Uhr"), 20_000, LocalTime.of(9, 5, 7)).shown().getString();
			set(chat, "stack", false);
			chat.process(Component.literal("Aus"), 30_000, noon);
			String off = chat.process(Component.literal("Aus"), 30_001, noon).shown().getString();
			return bracket + "|" + time + "|" + off;
		});
		check(formats.equals("Format [2]|[09:05:07] Uhr|[12:00:00] Aus"), "chat formats wrong: " + formats);
		context.runOnClient(c -> {
			for (String id : List.of("timestamps", "stack_format", "timestamp_format", "stack")) {
				setting(chat, id).resetAll();
			}
			ChatTweaksModule.cleared();
		});
	}

	@SuppressWarnings("unchecked")
	private static void testLiveChat(ClientGameTestContext context, ModuleManager modules) {
		ChatTweaksModule chat = modules.get(ChatTweaksModule.class);
		context.runOnClient(c -> {
			modules.setEnabled(chat, true);
			c.gui.getChat().clearMessages(false);
			for (int i = 0; i < 3; i++) {
				say(c, "Server sagt hallo");
			}
			say(c, "Etwas anderes");
			say(c, "-----------------");
			say(c, "-----------------");
		});
		List<String> lines = context.computeOnClient(c -> ((ChatLines) c.gui.getChat()).salami$messages());
		long hallo = lines.stream().filter(l -> l.contains("Server sagt hallo")).count();
		check(hallo == 1 && lines.stream().anyMatch(l -> l.endsWith("Server sagt hallo (x3)")), "chat did not stack: " + lines);
		check(lines.stream().filter(l -> l.contains("-----")).count() == 2, "separator lines were stacked: " + lines);
		context.takeScreenshot("salami-mm-01-chat-stacked");

		// Fenster 2, abwechselnd A/B/A/B: die alte Zeile kommt gezielt raus (auch nicht die neueste),
		// lange Nachrichten über mehrere Zeilen, Ansicht hochgescrollt bleibt stehen
		String longText = "Lange Nachricht " + "bla ".repeat(40);
		int[] counts = context.computeOnClient(c -> {
			set(chat, "stack_window", 2.0);
			c.gui.getChat().clearMessages(false);
			for (int i = 0; i < 12; i++) {
				say(c, "Zeile " + i);
			}
			say(c, longText);
			say(c, "B kurz");
			say(c, longText);
			say(c, "B kurz");
			say(c, longText);
			return ((ChatLines) c.gui.getChat()).salami$lineCounts();
		});
		List<String> ab = context.computeOnClient(c -> ((ChatLines) c.gui.getChat()).salami$messages());
		check(ab.size() == 14 && ab.get(0).endsWith("(x3)") && ab.get(1).endsWith("B kurz (x2)"), "A/B stacking wrong: " + ab);
		check(counts[1] == ab.size() && counts[0] > ab.size(), "chat lines out of sync after stacking: " + counts[0] + "/" + counts[1] + " for " + ab.size());
		boolean sameAsRebuild = context.computeOnClient(c -> {
			int[] before = ((ChatLines) c.gui.getChat()).salami$lineCounts();
			c.gui.getChat().rescaleChat(); // baut die Zeilen aus den Nachrichten neu
			int[] after = ((ChatLines) c.gui.getChat()).salami$lineCounts();
			return before[0] == after[0] && before[1] == after[1];
		});
		check(sameAsRebuild, "stacked chat lines differ from a full rebuild");
		context.runOnClient(c -> setting(chat, "stack_window").reset());

		// Wortfilter und Hervorheben
		context.runOnClient(c -> {
			((StringListSetting) setting(chat, "hide_words")).setJoined("Geheim, werbung");
			((StringListSetting) setting(chat, "highlight_words")).setJoined("Salami");
			say(c, "Das ist GEHEIM");
			say(c, "Kauf Werbung jetzt");
			say(c, "Ich mag Salami");
		});
		List<String> filtered = context.computeOnClient(c -> ((ChatLines) c.gui.getChat()).salami$messages());
		check(filtered.stream().noneMatch(l -> l.toLowerCase().contains("geheim") || l.toLowerCase().contains("werbung")),
			"hidden words still shown: " + filtered);
		check(filtered.stream().anyMatch(l -> l.contains("» Ich mag Salami")), "highlight word not marked: " + filtered);
		check(((StringListSetting) setting(chat, "hide_words")).get().equals(List.of("geheim", "werbung")), "word list not parsed");

		// Stapeln aus: jede Zeile einzeln
		context.runOnClient(c -> {
			set(chat, "stack", false);
			say(c, "Ohne Stapel");
			say(c, "Ohne Stapel");
		});
		List<String> unstacked = context.computeOnClient(c -> ((ChatLines) c.gui.getChat()).salami$messages());
		check(unstacked.stream().filter(l -> l.contains("Ohne Stapel")).count() == 2, "stacking still on: " + unstacked);
		context.runOnClient(c -> {
			for (String id : List.of("hide_words", "highlight_words", "stack")) {
				setting(chat, id).resetAll();
			}
			c.gui.getChat().clearMessages(false);
		});
	}

	private static void say(Minecraft c, String text) {
		//? if >=26.1 {
		/*c.gui.getChat().addClientSystemMessage(Component.literal(text));
		*///?} else
		c.gui.getChat().addMessage(Component.literal(text));
	}

	// ------------------------------------------------------------------ Pixelbilder

	private static void testPixelGrid() {
		PixelGrid plus = PixelGrid.ofArt("plus", "..X..", "..X..", "XXXXX", "..X..", "..X..");
		check(plus.size() == 15 && plus.count() == 9 && plus.isSet(7, 7) && plus.isSet(5, 7) && !plus.isSet(5, 5),
			"ofArt not centered: " + plus.count());
		PixelGrid back = PixelGrid.decode("plus", plus.encode());
		check(plus.equals(back), "mono grid did not survive encoding");
		check(plus.equals(PixelGrid.fromShareCode(plus.shareCode()).withName("plus")), "share code roundtrip");
		check(plus.shareCode().startsWith("SC1:"), "share code without prefix");

		byte[] pixels = new byte[21 * 21];
		pixels[0] = 1;
		pixels[10 * 21 + 10] = 2;
		pixels[440] = 3;
		PixelGrid colored = PixelGrid.of("bunt", 21, new int[] {0xFFFF0000, 0x8000FF00, 0xFF0000FF}, pixels);
		PixelGrid coloredBack = PixelGrid.fromJson(colored.toJson());
		check(colored.equals(coloredBack) && coloredBack.multicolor() && coloredBack.color(10, 10, 0) == 0x8000FF00,
			"multicolor grid did not survive saving: " + colored.toJson());

		// streng: alles, was nicht genau passt, wird abgelehnt
		String code = plus.shareCode();
		check(PixelGrid.fromShareCode(code.substring(4)) == null, "code without prefix accepted");
		check(PixelGrid.fromShareCode(code.substring(0, code.length() - 3)) == null, "truncated code accepted");
		check(PixelGrid.fromShareCode("SC1:!!!!") == null, "garbage accepted");
		check(PixelGrid.fromShareCode("SC1:" + "A".repeat(2000)) == null, "huge code accepted");
		byte[] bad = java.util.Base64.getDecoder().decode(plus.encode());
		bad[1] = 17;
		check(PixelGrid.decode("", java.util.Base64.getEncoder().encodeToString(bad)) == null, "size 17 accepted");
		byte[] badIndex = java.util.Base64.getDecoder().decode(colored.encode());
		badIndex[badIndex.length - 1] = (byte) 0xFF; // Index 15 bei 3 Farben
		check(PixelGrid.decode("", java.util.Base64.getEncoder().encodeToString(badIndex)) == null, "palette index out of range accepted");
		JsonObject wrongSize = plus.toJson();
		wrongSize.addProperty("size", 21);
		check(PixelGrid.fromJson(wrongSize) == null, "size mismatch accepted");

		// Liste: speichern, laden, Grenze
		PixelGridListSetting list = new PixelGridListSetting("saved", 2);
		check(list.append(plus) && list.append(colored) && !list.append(plus), "list limit not kept");
		PixelGridListSetting loaded = new PixelGridListSetting("saved", 2);
		JsonArray json = list.toJson().getAsJsonArray();
		json.add(new JsonPrimitive("kaputt"));
		loaded.fromJson(json);
		check(loaded.get().equals(List.of(plus, colored)), "grid list did not survive saving");
	}

	private static void testCrosshairEditor(ClientGameTestContext context, ModuleManager modules) {
		CrosshairModule crosshair = modules.get(CrosshairModule.class);
		context.runOnClient(c -> modules.setEnabled(crosshair, true));
		CrosshairEditorScreen editor = context.computeOnClient(c -> {
			CrosshairEditorScreen screen = new CrosshairEditorScreen(crosshair, null);
			c.setScreen(screen);
			return screen;
		});
		context.waitTicks(2);
		context.runOnClient(c -> {
			editor.setMirrorForTest("QUAD");
			editor.paintForTest(1, 2);
		});
		PixelGrid drawn = crosshair.drawing().get();
		int n = drawn.size();
		check(drawn.isSet(1, 2) && drawn.isSet(n - 2, 2) && drawn.isSet(1, n - 3) && drawn.isSet(n - 2, n - 3),
			"four-way mirror did not paint all corners");
		check(crosshair.source().get() == CrosshairModule.Source.CUSTOM, "drawing did not switch to the custom crosshair");
		corner(context);
		context.takeScreenshot("salami-mm-02-crosshair-editor");

		// Speichern und Laden über die Config
		JsonObject settings = context.computeOnClient(c -> {
			crosshair.saved().append(crosshair.drawing().get().withName("Test"));
			JsonObject json = new JsonObject();
			for (Setting<?> setting : crosshair.settings()) {
				json.add(setting.id(), setting.toJson());
			}
			return json;
		});
		PixelGrid before = crosshair.drawing().get();
		context.runOnClient(c -> {
			editor.undoForTest();
			crosshair.saved().resetAll();
		});
		check(!crosshair.drawing().get().isSet(1, 2), "undo did not remove the pixel");
		context.runOnClient(c -> {
			for (Setting<?> setting : crosshair.settings()) {
				setting.fromJson(settings.get(setting.id()));
			}
		});
		check(crosshair.drawing().get().equals(before), "custom crosshair did not survive saving");
		check(crosshair.saved().get().size() == 1 && "Test".equals(crosshair.saved().get().get(0).name()), "saved crosshairs lost");

		// Teilen-Code: gültig übernehmen, ungültig ablehnen
		String code = PixelGrid.ofArt("", "X.X", ".X.", "X.X").shareCode();
		check(context.computeOnClient(c -> editor.paste(code)), "valid share code rejected");
		check(!context.computeOnClient(c -> editor.paste("SC1:kaputt")), "invalid share code accepted");
		check(crosshair.drawing().get().count() == 5, "pasted crosshair not applied");

		context.setScreen(() -> null);
		context.waitTicks(2);
		context.takeScreenshot("salami-mm-03-crosshair-custom-ingame");
		context.runOnClient(c -> {
			set(crosshair, "source", CrosshairModule.Source.PRESET);
			set(crosshair, "preset", CrosshairModule.Preset.CIRCLE_DOT);
			set(crosshair, "pixel_scale", 2.0);
			((ColorSetting) setting(crosshair, "color")).setChroma(true);
		});
		context.waitTicks(2);
		context.takeScreenshot("salami-mm-04-crosshair-preset-rainbow");
		check(context.computeOnClient(c -> crosshair.isEnabled()), "crosshair module crashed");
		context.runOnClient(c -> {
			crosshair.settings().forEach(Setting::resetAll);
			modules.setEnabled(crosshair, false);
		});
	}

	private static void testBlockOutline(ClientGameTestContext context, ModuleManager modules) {
		BlockOutlineModule outline = modules.get(BlockOutlineModule.class);
		context.runOnClient(c -> {
			modules.setEnabled(outline, true);
			set(outline, "theme_color", false);
			((ColorSetting) setting(outline, "color")).setChroma(true);
			set(outline, "gradient_along_edges", true);
			set(outline, "fill", true);
			set(outline, "fill_opacity", 40.0);
			set(outline, "width", 4.0);
		});
		context.waitTicks(3);
		check(context.computeOnClient(c -> c.hitResult != null && c.hitResult.getType() == net.minecraft.world.phys.HitResult.Type.BLOCK),
			"Test setup: no block targeted");
		// Welle: Kanten haben unterschiedliche Farben
		int e0 = context.computeOnClient(c -> outline.edgeColorForTest(0, 12));
		int e6 = context.computeOnClient(c -> outline.edgeColorForTest(6, 12));
		check(e0 != e6, "gradient along edges gives every edge the same color");
		context.takeScreenshot("salami-mm-05-block-outline-fill-rainbow");
		context.runOnClient(c -> {
			set(outline, "fill_mode", BlockOutlineModule.FillMode.FACE);
			set(outline, "pulse", true);
			set(outline, "through_walls", true);
			set(outline, "expand", 0.02);
		});
		context.waitTicks(3);
		context.takeScreenshot("salami-mm-06-block-outline-face-pulse");
		check(BlockOutlineModule.progressColor(0) != BlockOutlineModule.progressColor(1), "break progress color does not change");
		check(outline.pulseAmount(0) == 0F && outline.pulseAmount(750) > 0.3F, "pulse does not swing: " + outline.pulseAmount(750));
		check(context.computeOnClient(c -> outline.isEnabled()), "block outline crashed");
		context.runOnClient(c -> {
			outline.settings().forEach(Setting::resetAll);
			modules.setEnabled(outline, false);
		});
	}

	private static void testSettingsScreens(ClientGameTestContext context, ModuleManager modules) {
		ChatTweaksModule chat = modules.get(ChatTweaksModule.class);
		CrosshairModule crosshair = modules.get(CrosshairModule.class);
		BlockOutlineModule outline = modules.get(BlockOutlineModule.class);
		CpsModule cps = modules.get(CpsModule.class);

		// Maus in die Ecke, damit kein Tooltip die Bilder verdeckt
		context.getInput().setCursorPos(2, 2);
		// Mod-Liste (Startseite des Mod-Menüs)
		context.setScreen(() -> new ModsScreen(modules, null));
		context.waitTicks(6);
		corner(context);
		context.takeScreenshot("salami-mm-11-mods-list");

		// Balken der zweiten Kachel: Linksklick schaltet, Rechtsklick öffnet die Seitenleiste
		ModsScreen list = (ModsScreen) context.computeOnClient(c -> c.screen);
		double[] tile = context.computeOnClient(c -> list.pointOfItem(1));
		double scale = context.computeOnClient(c -> (double) c.getWindow().getGuiScale());
		dev.salamiclient.module.Module second = modules.all().stream().skip(1).findFirst().orElseThrow();
		boolean was = second.isEnabled();
		context.getInput().setCursorPos(tile[0] * scale, tile[1] * scale);
		context.waitTick();
		context.getInput().pressMouse(InputConstants.MOUSE_BUTTON_LEFT);
		context.waitTicks(2);
		check(second.isEnabled() != was, "left click on the tile bar did not toggle " + second.id());
		context.getInput().pressMouse(InputConstants.MOUSE_BUTTON_LEFT);
		context.waitTicks(2);
		check(second.isEnabled() == was, "second click did not toggle back");
		context.getInput().pressMouse(InputConstants.MOUSE_BUTTON_RIGHT);
		context.waitTicks(8);
		check(context.computeOnClient(c -> c.screen instanceof ModSettingsScreen), "right click did not open the sidebar");
		corner(context);
		context.takeScreenshot("salami-mm-20-sidebar");
		context.runOnClient(c -> c.screen.onClose());
		check(context.computeOnClient(c -> c.screen == list), "closing the sidebar did not return to the list");
		// Favoriten: merken, anzeigen, wieder entfernen; stehen in der Seitenleiste unter „Weitere Mods“
		context.runOnClient(c -> {
			for (dev.salamiclient.module.Module m : List.of(crosshair, chat, cps)) {
				dev.salamiclient.gui.Favorites.toggle(m.id());
			}
			modules.setEnabled(outline, true);
		});
		check(context.computeOnClient(c -> dev.salamiclient.gui.Favorites.contains("crosshair")), "favorite not stored");
		context.setScreen(() -> new ModSettingsScreen(modules, outline, list));
		context.waitTicks(8);
		context.runOnClient(c -> c.screen.mouseScrolled(40, 150, 0, -100));
		context.waitTicks(20);
		corner(context);
		context.takeScreenshot("salami-mm-21-sidebar-more-mods");
		context.setScreen(() -> new ModsScreen(modules, null));
		context.waitTicks(3);
		corner(context);
		context.takeScreenshot("salami-mm-22-mods-favorites");
		context.runOnClient(c -> {
			for (dev.salamiclient.module.Module m : List.of(crosshair, chat, cps)) {
				dev.salamiclient.gui.Favorites.toggle(m.id());
			}
			modules.setEnabled(outline, false);
		});
		check(!context.computeOnClient(c -> dev.salamiclient.gui.Favorites.contains("crosshair")), "favorite not removed");

		context.setScreen(() -> new ModSettingsScreen(modules, chat, null));
		context.waitTicks(6);
		corner(context);
		context.takeScreenshot("salami-mm-07-settings-chat");

		// Fadenkreuz mit geänderten Werten: Marken „geändert“, Zurücksetzen-Pfeile, Vorschau
		context.runOnClient(c -> {
			modules.setEnabled(crosshair, true);
			set(crosshair, "size", 8.0);
			((ColorSetting) setting(crosshair, "color")).setEffect(ColorSetting.Effect.RAINBOW);
		});
		context.setScreen(() -> new ModSettingsScreen(modules, crosshair, null));
		context.waitTicks(6);
		corner(context);
		context.takeScreenshot("salami-mm-08-settings-crosshair");

		// Suche filtert, zugeklappter Abschnitt versteckt seine Einstellungen
		ModSettingsScreen screen = (ModSettingsScreen) context.computeOnClient(c -> c.screen);
		int all = context.computeOnClient(c -> screen.visibleSettingsForTest());
		context.runOnClient(c -> screen.search(dev.salamiclient.gui.SettingText.label(setting(crosshair, "color"))));
		context.waitTicks(3);
		int found = context.computeOnClient(c -> screen.visibleSettingsForTest());
		check(found > 0 && found < all, "search did not filter: " + found + " of " + all);
		corner(context);
		context.takeScreenshot("salami-mm-12-settings-search");
		context.runOnClient(c -> screen.search(""));

		// Auswahlliste (Form, 7 Werte) und Vorlagen-Galerie
		check(context.computeOnClient(c -> screen.openDropdown((dev.salamiclient.setting.ModeSetting<?>) setting(crosshair, "style"))) != null,
			"style dropdown did not open");
		context.waitTicks(3);
		corner(context);
		context.takeScreenshot("salami-mm-16-mode-dropdown");
		context.runOnClient(c -> {
			set(crosshair, "source", CrosshairModule.Source.PRESET);
			screen.openDropdown((dev.salamiclient.setting.ModeSetting<?>) setting(crosshair, "preset"));
		});
		context.waitTicks(3);
		corner(context);
		context.takeScreenshot("salami-mm-17-preset-gallery");
		context.runOnClient(c -> ((dev.salamiclient.setting.ModeSetting<?>) setting(crosshair, "preset")).select(CrosshairModule.Preset.HEART));
		check(value(crosshair, "preset") == CrosshairModule.Preset.HEART, "gallery select failed");

		// Panel-Ansicht: Abschnitte, Zurücksetzen-Pfeile, „Alle Einstellungen …“
		context.runOnClient(c -> {
			set(crosshair, "source", CrosshairModule.Source.SHAPE);
			dev.salamiclient.gui.clickgui.ClickGuiScreen.expandForTest(crosshair, true);
		});
		context.setScreen(() -> new dev.salamiclient.gui.clickgui.ClickGuiScreen(modules, SalamiClient.get().config()));
		context.waitTicks(4);
		corner(context);
		context.takeScreenshot("salami-mm-18-panels-sections");
		context.runOnClient(c -> dev.salamiclient.gui.clickgui.ClickGuiScreen.expandForTest(crosshair, false));
		context.setScreen(() -> null);

		context.runOnClient(c -> {
			crosshair.settings().stream().filter(st -> !st.isInternal()).forEach(Setting::resetAll);
			modules.setEnabled(crosshair, false);
		});

		// Block Outline: Vorschau mit Füllung und Regenbogen-Kanten, Abschnitt „Form“ zugeklappt
		context.runOnClient(c -> {
			modules.setEnabled(outline, true);
			set(outline, "fill", true);
			set(outline, "gradient_along_edges", true);
			set(outline, "width", 5.0);
			((ColorSetting) setting(outline, "color")).setEffect(ColorSetting.Effect.RAINBOW);
			set(outline, "theme_color", false);
		});
		context.setScreen(() -> new ModSettingsScreen(modules, outline, null));
		context.waitTicks(2);
		context.runOnClient(c -> ((ModSettingsScreen) c.screen).setSectionOpen("effects", false));
		context.waitTicks(6);
		corner(context);
		context.takeScreenshot("salami-mm-09-settings-block-outline");
		check(context.computeOnClient(c -> ((ModSettingsScreen) c.screen).openColorPicker((ColorSetting) setting(outline, "fill_color"))) != null,
			"fill color not reachable after collapsing another section");
		context.runOnClient(c -> ((ModSettingsScreen) c.screen).setSectionOpen("fill", false));
		context.waitTicks(6);
		check(context.computeOnClient(c -> ((ModSettingsScreen) c.screen).openColorPicker((ColorSetting) setting(outline, "fill_color"))) == null,
			"collapsed section still shows its settings");
		context.runOnClient(c -> {
			ModSettingsScreen s = (ModSettingsScreen) c.screen;
			s.setSectionOpen("fill", true);
			s.setSectionOpen("effects", true);
		});
		context.waitTicks(6);
		// Farbwähler mit Effekt-Kacheln
		context.runOnClient(c -> {
			((ColorSetting) setting(outline, "fill_color")).setEffect(ColorSetting.Effect.GRADIENT);
			((ColorSetting) setting(outline, "fill_color")).setColor2(0xFFF3E3D3);
			if (c.screen instanceof ModSettingsScreen s) {
				s.openColorPicker((ColorSetting) setting(outline, "fill_color"));
			}
		});
		context.waitTicks(4);
		corner(context);
		context.takeScreenshot("salami-mm-10-color-picker-effects");
		// Effekt-Kachel „Pulsieren“ anklicken (4. Kachel in der Zeile unter der Schnellauswahl)
		ColorSetting fillColor = (ColorSetting) setting(outline, "fill_color");
		context.runOnClient(c -> {
			ModSettingsScreen s = (ModSettingsScreen) c.screen;
			int[] b = s.colorPicker().bounds();
			// Zeile der Effekte: PAD + Feld 72 + GAP + Hex 12 + GAP + Farben 9 + GAP
			int rowY = b[1] + 6 + 72 + 6 + 12 + 6 + 9 + 6 + 6;
			s.colorPicker().mouseClicked(c.font, b[2] - 6 - 3, rowY, 0);
		});
		check(fillColor.effect() == ColorSetting.Effect.PULSE, "effect tile did not select pulse: " + fillColor.effect());
		context.setScreen(() -> null);
		context.runOnClient(c -> {
			outline.settings().forEach(Setting::resetAll);
			modules.setEnabled(outline, false);
		});

		// HUD-Element mit Live-Vorschau
		context.runOnClient(c -> {
			modules.setEnabled(cps, true);
			set(cps, "own_style", true);
			set(cps, "border", true);
		});
		context.setScreen(() -> new ModSettingsScreen(modules, cps, null));
		context.waitTicks(6);
		corner(context);
		context.takeScreenshot("salami-mm-13-settings-hud-preview");
		check(context.computeOnClient(c -> setting(cps, "own_style").isChanged()), "test setup: own style not changed");
		// Alles zurücksetzen (zwei Klicks) – die Position bleibt
		double xBefore = ((Number) value(cps, "x")).doubleValue();
		context.runOnClient(c -> {
			set(cps, "x", 0.3);
			ModSettingsScreen s = (ModSettingsScreen) c.screen;
			s.resetAllForTest();
			s.resetAllForTest();
		});
		check(!setting(cps, "own_style").isChanged() && !setting(cps, "border").isChanged(), "reset all did not reset the module");
		// Große Menüs (150 %): alles muss noch lesbar hineinpassen
		context.runOnClient(c -> {
			Module ui = modules.get(dev.salamiclient.modules.client.GuiScaleModule.class);
			modules.setEnabled(ui, true);
			set(ui, "clickgui_scale", 1.5);
		});
		context.setScreen(() -> new ModSettingsScreen(modules, outline, null));
		context.waitTicks(6);
		corner(context);
		context.takeScreenshot("salami-mm-14-settings-large");
		// alle 24 Speicherplätze belegt: alle müssen sichtbar (lad- und löschbar) sein
		context.runOnClient(c -> {
			CrosshairModule.Preset[] presets = CrosshairModule.Preset.values();
			for (int i = 0; crosshair.saved().get().size() < crosshair.saved().max(); i++) {
				crosshair.saved().append(presets[i % presets.length].grid().withName("Test " + i));
			}
		});
		context.setScreen(() -> new CrosshairEditorScreen(crosshair, null));
		context.waitTicks(4);
		corner(context);
		context.takeScreenshot("salami-mm-15-crosshair-editor-large");
		int capacity = context.computeOnClient(c -> ((CrosshairEditorScreen) c.screen).savedCapacityForTest());
		check(capacity >= crosshair.saved().max(), "editor shows only " + capacity + " of " + crosshair.saved().max() + " saved slots");
		context.runOnClient(c -> crosshair.saved().reset());
		context.runOnClient(c -> setting(modules.get(dev.salamiclient.modules.client.GuiScaleModule.class), "clickgui_scale").reset());
		check(Math.abs(((Number) value(cps, "x")).doubleValue() - 0.3) < 1e-9, "reset all moved the HUD element");
		context.setScreen(() -> null);
		context.runOnClient(c -> {
			set(cps, "x", xBefore);
			modules.setEnabled(cps, false);
		});
	}

	/** Maus in die Ecke (ein neuer Bildschirm setzt sie in die Mitte), damit kein Hover/Tooltip die Bilder verdeckt. */
	private static void corner(ClientGameTestContext context) {
		context.getInput().setCursorPos(2, 2);
		context.waitTick();
	}

	// ------------------------------------------------------------------ alte Config

	/**
	 * Eine Config, wie sie vor dem Umbau geschrieben wurde (Stand 2.0.6): jede alte Einstellung muss danach
	 * denselben Wert haben, neue Einstellungen ihren Standard (= Aussehen wie vorher).
	 */
	private static void testOldConfig(ClientGameTestContext context, ModuleManager modules) {
		ConfigManager config = SalamiClient.get().config();
		JsonObject old;
		try (InputStream in = SalamiModMenuGameTest.class.getResourceAsStream("/salami-gametest/old-config-2.0.6.json")) {
			check(in != null, "test file old-config-2.0.6.json missing");
			old = JsonParser.parseReader(new InputStreamReader(in, StandardCharsets.UTF_8)).getAsJsonObject();
		} catch (java.io.IOException e) {
			throw new AssertionError(e);
		}
		JsonObject snapshot = context.computeOnClient(c -> config.modulesJson().deepCopy());
		JsonObject oldModules = old.getAsJsonObject("modules");
		context.runOnClient(c -> config.applyModulesJson(oldModules));
		try {
			CrosshairModule crosshair = modules.get(CrosshairModule.class);
			check(crosshair.isEnabled(), "old config: crosshair not enabled");
			check(value(crosshair, "style") == CrosshairModule.Style.CIRCLE && ((Number) value(crosshair, "size")).intValue() == 9
				&& ((Number) value(crosshair, "thickness")).intValue() == 3 && !(Boolean) value(crosshair, "outline"),
				"old config: crosshair shape values lost");
			ColorSetting crossColor = (ColorSetting) setting(crosshair, "color");
			check(crossColor.isChroma() && crossColor.get() == 0xFF55FFFF, "old config: crosshair rainbow color lost");
			check(crosshair.source().get() == CrosshairModule.Source.SHAPE, "old config: crosshair no longer a shape");
			check(crosshair.drawing().get().equals(crosshair.drawing().defaultValue()) && crosshair.saved().get().isEmpty(),
				"old config: crosshair drawing not default");

			BlockOutlineModule outline = modules.get(BlockOutlineModule.class);
			check(!(Boolean) value(outline, "theme_color") && ((Number) value(outline, "width")).doubleValue() == 4.5
				&& ((ColorSetting) setting(outline, "color")).get() == 0xFF00FF00, "old config: block outline values lost");
			check((Boolean) value(outline, "outline") && !(Boolean) value(outline, "fill") && !(Boolean) value(outline, "pulse"),
				"old config: new block outline options not default");

			ChatTweaksModule chat = modules.get(ChatTweaksModule.class);
			check(!(Boolean) value(chat, "timestamps") && ((Number) value(chat, "history")).intValue() == 800,
				"old config: chat values lost");
			check((Boolean) value(chat, "stack"), "old config: chat stacking not on by default");

			CpsModule cps = modules.get(CpsModule.class);
			check(Math.abs(((Number) value(cps, "x")).doubleValue() - 0.25) < 1e-9 && ((Number) value(cps, "scale")).doubleValue() == 1.5
				&& (Boolean) value(cps, "own_style") && ((ColorSetting) setting(cps, "background_color")).get() == 0x40102030,
				"old config: HUD values lost");
			check(!(Boolean) value(cps, "border") && ((Number) value(cps, "padding")).intValue() == 3 && (Boolean) value(cps, "hide_in_f3"),
				"old config: new HUD options not default");
		} finally {
			context.runOnClient(c -> config.applyModulesJson(snapshot));
		}
	}

	// ------------------------------------------------------------------ Helfer

	private static Object value(Module module, String id) {
		return setting(module, id).get();
	}

	private static Setting<?> setting(Module module, String id) {
		for (Setting<?> setting : module.settings()) {
			if (setting.id().equals(id)) {
				return setting;
			}
		}
		throw new AssertionError(module.id() + " has no setting " + id);
	}

	@SuppressWarnings("unchecked")
	private static void set(Module module, String id, Object value) {
		((Setting<Object>) setting(module, id)).set(value);
	}

	private static void check(boolean condition, String message) {
		if (!condition) {
			throw new AssertionError(message);
		}
	}
}
