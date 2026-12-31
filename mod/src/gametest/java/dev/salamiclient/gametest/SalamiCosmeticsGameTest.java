package dev.salamiclient.gametest;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.mojang.authlib.GameProfile;
import com.mojang.blaze3d.platform.NativeImage;
import com.sun.net.httpserver.HttpServer;
import dev.salamiclient.SalamiClient;
import dev.salamiclient.capes.CapeLibrary;
import dev.salamiclient.capes.OfficialCapes;
import dev.salamiclient.capes.Rewards;
import dev.salamiclient.capes.SharedCapes;
import dev.salamiclient.cosmetics.Belt;
import dev.salamiclient.cosmetics.BeltCatalog;
import dev.salamiclient.cosmetics.BoxModel;
import dev.salamiclient.cosmetics.BuddyCatalog;
import dev.salamiclient.cosmetics.BuddyFollowers;
import dev.salamiclient.cosmetics.BundleCatalog;
import dev.salamiclient.cosmetics.Catalogs;
import dev.salamiclient.cosmetics.Hat;
import dev.salamiclient.cosmetics.HatCatalog;
import dev.salamiclient.cosmetics.Wings;
import dev.salamiclient.cosmetics.WingsCatalog;
import dev.salamiclient.emotes.Emote;
import dev.salamiclient.emotes.EmoteCatalog;
import dev.salamiclient.emotes.EmoteEffects;
import dev.salamiclient.emotes.Emotes;
import dev.salamiclient.gui.CosmeticsScreen;
import dev.salamiclient.gui.EmoteWheelScreen;
import dev.salamiclient.module.Module;
import dev.salamiclient.module.ModuleManager;
import dev.salamiclient.modules.social.EmotesModule;
import dev.salamiclient.modules.visual.BeltsModule;
import dev.salamiclient.modules.visual.BuddyModule;
import dev.salamiclient.modules.visual.HatsModule;
import dev.salamiclient.modules.visual.WingsModule;
import dev.salamiclient.render.BoxRender;
import dev.salamiclient.setting.TextSetting;
import net.fabricmc.fabric.api.client.gametest.v1.FabricClientGameTest;
import net.fabricmc.fabric.api.client.gametest.v1.context.ClientGameTestContext;
import net.fabricmc.fabric.api.client.gametest.v1.context.TestSingleplayerContext;
import net.minecraft.client.CameraType;
import net.minecraft.client.Minecraft;
import net.minecraft.client.player.RemotePlayer;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.FileTime;
import java.time.Duration;
import java.time.Instant;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.Function;

/**
 * Cosmetics und Emotes: jeder Hut aus dem Katalog (Screenshot von vorn), jeder Buddy an jedem Platz
 * (Hand, Schulter, Kopf, läuft hinterher), mehrere Teile zugleich (Menü, Server, Launcher), Texturen, Gürtel und Flügel (auch über Rüstung), Cosmetics-Menü mit Hüten, Buddys und Emotes,
 * Emote-Rad mit Seiten, alle Emotes aus dem Katalog (Haltung wird gezeichnet, Bewegen beendet sie, Kamera kommt
 * zurück), was Emotes mitbringen (der Schneeball fliegt los, die Verwandlung zum Rentier), Kataloge
 * vom Server mit einem neuen Emote, einem neuen Hut und einem offiziellen Cape (kein Update nötig)
 * und das Emote eines anderen Spielers, wie es vom Cape-Server käme.
 */
public final class SalamiCosmeticsGameTest implements FabricClientGameTest {
	@Override
	public void runTest(ClientGameTestContext context) {
		if (!GametestCompat.selected(this)) {
			return;
		}
		ModuleManager modules = SalamiClient.get().modules();
		GametestCompat.enableExtraResourcePacks(context);
		try (TestSingleplayerContext world = context.worldBuilder().create()) {
			GametestCompat.waitForChunksRender(world);
			world.getServer().runCommand("time set noon");
			world.getServer().runCommand("tp @p 0.5 -60 0.5 0 0");
			context.waitTicks(10);
			// der Testspieler hat nichts verdient: für die Fotos aller Teile gilt alles als abgeholt
			context.runOnClient(c -> Rewards.unlockAllForTests(true));
			try {
				testHats(context, world, modules);
				testBuddies(context, world, modules);
				context.runOnClient(c -> testTextures()); // BoxRender gehört in den Render-Thread
				testBelts(context, world, modules);
				testWings(context, world, modules);
				testOutfit(context, modules);
				testLauncherOutfit(context, modules);
				testMenu(context);
			} finally {
				context.runOnClient(c -> Rewards.unlockAllForTests(false));
			}
			testLocked(context, modules);
			testOwnEmotes(context, modules);
			testEmoteFormat(context);
			testEmoteExtras(context, world);
			testServerCatalog(context);
			testHatCatalog(context, modules);
			testOfficialCapes(context);
			testRemoteEmote(context, modules);
		}
	}

	private static void testHats(ClientGameTestContext context, TestSingleplayerContext world, ModuleManager modules) {
		HatsModule hats = modules.get(HatsModule.class);
		context.runOnClient(c -> {
			modules.setEnabled(hats, true);
			c.options.setCameraType(CameraType.THIRD_PERSON_FRONT);
		});
		// ohne Server gilt die Kopie des Katalogs aus der Jar (beim Bauen aus server/capes/hats.json genommen)
		List<Hat> all = context.computeOnClient(c -> HatCatalog.all());
		check(all.size() >= 8 && HatCatalog.get("beanie") != null && HatCatalog.get("neon_halo") != null,
			"Hats: bundled catalog missing or incomplete (" + all.size() + ")");
		// wie die Hüte im Katalog aussehen, darf sich ändern: Platz und Leuchten an einem eigenen Beispiel
		String example = "{\"id\":\"x\",\"names\":{\"en_us\":\"x\"}%s,\"parts\":[{\"color\":\"#ffffff\",\"boxes\":[[0,0,0,1,1,1]]}]}";
		Hat plain = Hat.parse(JsonParser.parseString(example.formatted("")).getAsJsonObject());
		Hat floating = Hat.parse(JsonParser.parseString(example.formatted(",\"anchor\":\"shoulder\",\"glow\":true")).getAsJsonObject());
		check(plain.anchor() == Hat.Anchor.HEAD && !plain.glow() && plain.colors().length == 6
			&& floating.anchor() == Hat.Anchor.SHOULDER && floating.glow(), "Hats: anchor or glow read wrong");
		for (Hat hat : all) {
			if (BuddyCatalog.isBuddy(hat.id())) {
				continue; // nur noch für ältere Versionen im Hut-Katalog: siehe testBuddies
			}
			context.runOnClient(c -> hats.choose(hat.id()));
			check(context.computeOnClient(c -> HatsModule.hatOf(c.player.getId())) == hat, "Hats: own player does not wear " + hat.id());
			check(hat.id().equals(HatsModule.sharedHat()), "Hats: " + hat.id() + " is not shared");
			context.waitTicks(3);
			context.takeScreenshot("salami-80-hat-" + hat.id());
		}
		// über einem Helm
		context.runOnClient(c -> hats.choose("beanie"));
		context.waitTick();
		world.getServer().runCommand("item replace entity @p armor.head with minecraft:diamond_helmet");
		context.waitTicks(5);
		context.takeScreenshot("salami-81-hat-over-helmet");
		context.runOnClient(c -> {
			hats.choose(null);
			c.options.setCameraType(CameraType.FIRST_PERSON);
		});
		world.getServer().runCommand("item replace entity @p armor.head with minecraft:air");
		check(HatCatalog.get("zylinder") == null && HatCatalog.get("bucket_hat") != null && HatsModule.sharedHat() == null,
			"Hats: name lookup wrong");
	}

	/**
	 * Buddys: jeder aus dem Katalog über der Schulter, einer an jedem Platz (Hand, Kopf, läuft
	 * hinterher), die Auswahl im Menü – und wer einen Buddy noch als Schulter-Hut trägt (so war es vor
	 * den Buddys), bekommt ihn als Buddy.
	 */
	private static void testBuddies(ClientGameTestContext context, TestSingleplayerContext world, ModuleManager modules) {
		HatsModule hats = modules.get(HatsModule.class);
		BuddyModule buddies = modules.get(BuddyModule.class);
		context.runOnClient(c -> {
			modules.setEnabled(hats, true);
			modules.setEnabled(buddies, true);
			buddies.choose(null);
			c.options.setCameraType(CameraType.THIRD_PERSON_FRONT);
		});
		// ohne Server gilt die Kopie des Katalogs aus der Jar (beim Bauen aus server/capes/buddies.json genommen)
		List<Hat> all = context.computeOnClient(c -> BuddyCatalog.all());
		check(all.size() >= 4 && BuddyCatalog.get("drone_buddy") != null && BuddyCatalog.get("dino_buddy") != null,
			"Buddies: bundled catalog missing or incomplete (" + all.size() + ")");
		for (Hat buddy : all) {
			check(HatCatalog.get(buddy.id()) != null, "Buddies: " + buddy.id() + " is missing as a hat for older versions");
		}
		check(BuddyModule.own() == null, "Buddies: a buddy without choosing one");

		// als Hut gewählt (ältere Einstellung): wird zum Buddy über der Schulter
		context.runOnClient(c -> hats.choose("drone_buddy"));
		context.waitTicks(3);
		check(context.computeOnClient(c -> hats.selected()) == null && buddies.selected() == BuddyCatalog.get("drone_buddy")
			&& buddies.place() == BuddyModule.Place.SHOULDER, "Buddies: a buddy worn as a hat did not become a buddy");
		check(context.computeOnClient(c -> HatsModule.hatOf(c.player.getId())) == null, "Buddies: buddy is still drawn as a hat");
		check("drone_buddy".equals(HatsModule.sharedHat()), "Buddies: shoulder buddy is not shared as a hat for older versions");

		for (Hat buddy : all) {
			context.runOnClient(c -> buddies.choose(buddy.id()));
			BuddyModule.Wish wish = context.computeOnClient(c -> BuddyModule.of(c.player));
			check(wish != null && wish.buddy() == buddy && wish.place() == BuddyModule.Place.SHOULDER, "Buddies: own player has no " + buddy.id());
			context.waitTicks(3);
			context.takeScreenshot("salami-90-buddy-" + buddy.id());
		}

		// die anderen Plätze – auf dem Kopf steht er auf dem Hut
		context.runOnClient(c -> {
			buddies.choose("drone_buddy");
			buddies.setPlace(BuddyModule.Place.HAND);
		});
		context.waitTicks(5);
		check(HatsModule.sharedHat() == null, "Buddies: a buddy that is not on the shoulder is shared as a hat");
		context.takeScreenshot("salami-91-buddy-place-hand");
		context.runOnClient(c -> {
			hats.choose("snapback");
			buddies.setPlace(BuddyModule.Place.HEAD);
		});
		context.waitTicks(5);
		context.takeScreenshot("salami-91-buddy-place-head");
		context.runOnClient(c -> {
			hats.choose(null);
			buddies.choose("dino_buddy");
			buddies.setPlace(BuddyModule.Place.FOLLOW);
		});
		context.waitTicks(10);
		UUID me = context.computeOnClient(c -> c.player.getUUID());
		check(context.computeOnClient(c -> BuddyFollowers.positionOf(me)) != null, "Buddies: nothing follows the player");
		context.takeScreenshot("salami-91-buddy-place-follow");
		// läuft hinterher, wenn der Spieler sich entfernt
		world.getServer().runCommand("tp @p 8.5 -60 0.5 0 0");
		context.waitTicks(50);
		double distance = context.computeOnClient(c -> BuddyFollowers.positionOf(me).distanceTo(c.player.position()));
		check(distance < 3.2, "Buddies: the follower did not come along (" + distance + " blocks away)");
		context.takeScreenshot("salami-91-buddy-followed");
		world.getServer().runCommand("tp @p 0.5 -60 0.5 0 0");
		context.waitTicks(5);

		// Menü: Platz oben, Buddys darunter
		CosmeticsScreen screen = context.computeOnClient(c -> new CosmeticsScreen(null, CosmeticsScreen.Tab.BUDDIES));
		context.setScreen(() -> screen);
		context.waitTicks(2);
		context.takeScreenshot("salami-92-cosmetics-buddies");
		context.runOnClient(c -> {
			screen.pick("buddyplace:head");
			screen.pick("buddy:drone_buddy");
		});
		// der Drache läuft weiter hinterher, die Drohne kommt dazu
		check(buddies.choices().equals(List.of(new BuddyModule.Choice("dino_buddy", BuddyModule.Place.FOLLOW),
			new BuddyModule.Choice("drone_buddy", BuddyModule.Place.HEAD))), "Buddies: picking in the menu did nothing (" + buddies.choices() + ")");
		context.waitTicks(3);
		check(context.computeOnClient(c -> BuddyFollowers.positionOf(me)) != null, "Buddies: a second buddy sent the follower away");
		// noch ein Klick auf den Drachen packt nur ihn weg
		context.runOnClient(c -> screen.pick("buddy:dino_buddy"));
		check(buddies.selected() == BuddyCatalog.get("drone_buddy") && buddies.place() == BuddyModule.Place.HEAD, "Buddies: the wrong buddy was put away");
		context.waitTicks(3);
		check(context.computeOnClient(c -> BuddyFollowers.positionOf(me)) == null, "Buddies: follower stays although the buddy is on the head");
		// wer an einen Platz kommt, an dem schon einer ist, löst ihn ab
		context.runOnClient(c -> {
			screen.pick("buddyplace:head");
			screen.pick("buddy:dino_buddy");
		});
		check(buddies.choices().equals(List.of(new BuddyModule.Choice("dino_buddy", BuddyModule.Place.HEAD))),
			"Buddies: two buddies at one place (" + buddies.choices() + ")");
		// anderer Platz und Klick auf einen, der dabei ist: er zieht um
		context.runOnClient(c -> {
			screen.pick("buddyplace:hand");
			screen.pick("buddy:dino_buddy");
		});
		check(buddies.choices().equals(List.of(new BuddyModule.Choice("dino_buddy", BuddyModule.Place.HAND))),
			"Buddies: a worn buddy did not move (" + buddies.choices() + ")");
		context.runOnClient(c -> screen.pick("buddy:none"));
		check(BuddyModule.own() == null, "Buddies: putting the buddy away did nothing");
		context.setScreen(() -> null);
		context.runOnClient(c -> {
			buddies.setPlace(BuddyModule.Place.SHOULDER);
			c.options.setCameraType(CameraType.FIRST_PERSON);
		});
	}

	/**
	 * Texturen: Zahl, Lage und Farbe der Flächen gegen von Hand gerechnete Beispiele (Format:
	 * scripts/cosmetics/FORMAT.md), das einfache Modell für weit weg, und was ungültig ist.
	 */
	private static void testTextures() {
		String muster = "\"m\":{\"palette\":{\"a\":\"#110000\",\"b\":\"#002200\"},\"rows\":[\"aab\",\"aba\"]}";
		// Würfel 3 × 2 × 1, Bildpunkte 1 groß. Vorn und hinten 3 Spalten × 2 Zeilen, nichts gleich: je 6 Flächen.
		// Links und rechts 1 × 2: beide Zeilen „a“, zusammengefasst: je 1. Oben und unten 3 × 1: „aa“ und „b“: je 2.
		Hat all = textured(muster, "\"m\"", "[0,0,0,3,2,1]");
		check(all.colors().length == 6 + 6 + 1 + 1 + 2 + 2, "Textures: wrong number of quads: " + all.colors().length);
		check(all.model().plain().colors().length == 6 && all.model().plain().colors()[0] == 0xFF808080,
			"Textures: the simple model is not the bare box");
		check(all.model().top() == 0f && all.model().plain().plain() == all.model().plain(), "Textures: simple model wrong");
		check(BoxRender.detail(all.model(), 23 * 23) == all.model() && BoxRender.detail(all.model(), 25 * 25) == all.model().plain(),
			"Textures: the simple model is not used from far away");

		// ungerade Breite, nur vorn: Spalten a, b, a – die letzte nur 0.5 breit; x läuft nach links vom Spieler
		String streifen = "\"s\":{\"palette\":{\"a\":\"#110000\",\"b\":\"#002200\"},\"rows\":[\"ab\"]}";
		Hat front = textured(streifen, "{\"front\":\"s\"}", "[0,0,0,2.5,1,1]");
		check(front.colors().length == 5 + 3, "Textures: front only: " + front.colors().length + " quads");
		int found = 0;
		for (int i = 0; i < front.colors().length; i++) {
			int o = i * BoxModel.QUAD;
			if (front.quads()[o + 14] != -1f) {
				check(front.colors()[i] == 0xFF808080, "Textures: a side without texture lost its color");
				continue;
			}
			float x = front.quads()[o + 3];
			check(front.colors()[i] == (x == 1f ? 0xFF002200 : 0xFF110000) && front.quads()[o] == (x == 2f ? 2.5f : x + 1f),
				"Textures: front column at " + x + " is wrong");
			found++;
		}
		check(found == 3, "Textures: front has " + found + " columns");

		// fit: das Bild einmal auf die ganze Fläche, durchsichtige Zellen fehlen
		String halb = "\"h\":{\"palette\":{\"a\":\"#110000\"},\"rows\":[\"a.\",\"a.\"],\"fit\":true}";
		check(textured(halb, "{\"all\":\"h\"}", "[0,0,0,8,8,8]").colors().length == 6, "Textures: fit or transparent cells wrong");

		// kaputt: der ganze Eintrag fällt weg – genau 6000 Bildpunkte gehen noch
		String fein = "\"f\":{\"palette\":{\"a\":\"#110000\"},\"rows\":[\"a\"],\"texel\":%s}";
		check(textured(fein.formatted("0.25"), "{\"front\":\"f\"}", "[0,0,0,25,15,1]").colors().length == 6, "Textures: 6000 texels rejected");
		for (String[] broken : new String[][] {
			{muster, "\"gibt_es_nicht\"", "[0,0,0,1,1,1]"},
			{muster, "{\"vorn\":\"m\"}", "[0,0,0,1,1,1]"},
			{fein.formatted("0.25"), "{\"front\":\"f\"}", "[0,0,0,25,15.25,1]"},
			{fein.formatted("0.1"), "\"f\"", "[0,0,0,1,1,1]"},
			{"\"m\":{\"palette\":{\"a\":\"#110000\"},\"rows\":[\"ab\"]}", "\"m\"", "[0,0,0,1,1,1]"},
			{"\"m\":{\"palette\":{\"a\":\"#110000\"},\"rows\":[\"a\",\"aa\"]}", "\"m\"", "[0,0,0,1,1,1]"},
			{"\"m\":{\"palette\":{\".\":\"#110000\"},\"rows\":[\".\"]}", "\"m\"", "[0,0,0,1,1,1]"}}) {
			boolean rejected;
			try {
				textured(broken[0], broken[1], broken[2]);
				rejected = false;
			} catch (IllegalArgumentException expected) {
				rejected = true;
			}
			check(rejected, "Textures: accepted " + String.join(" ", broken));
		}
	}

	/** Ein Hut aus einem grauen Würfel mit Textur. */
	private static Hat textured(String textures, String use, String box) {
		return Hat.parse(JsonParser.parseString("{\"id\":\"x\",\"names\":{\"en_us\":\"x\"},\"textures\":{" + textures
			+ "},\"parts\":[{\"color\":\"#808080\",\"texture\":" + use + ",\"boxes\":[" + box + "]}]}").getAsJsonObject());
	}

	/**
	 * Gürtel: aus dem Katalog des Servers im Menü gewählt, geteilt, neben Hut und Buddy getragen, auch über
	 * Rüstung und beim Gehen. Dazu jeder mitgelieferte Gürtel von vorn und hinten.
	 */
	private static void testBelts(ClientGameTestContext context, TestSingleplayerContext world, ModuleManager modules) {
		BeltsModule belts = modules.get(BeltsModule.class);
		context.runOnClient(c -> {
			modules.setEnabled(belts, true);
			belts.choose(null);
			c.options.setCameraType(CameraType.THIRD_PERSON_FRONT);
		});
		check(BeltsModule.sharedBelt() == null, "Belts: a belt without choosing one");
		List<Belt> bundled = context.computeOnClient(c -> BeltCatalog.all());
		for (Belt belt : bundled) {
			context.runOnClient(c -> belts.choose(belt.id()));
			check(context.computeOnClient(c -> BeltsModule.beltOf(c.player.getId())) == belt, "Belts: own player does not wear " + belt.id());
			check(belt.slot() == Belt.Slot.HIP || belt.slot() == Belt.Slot.TAIL || belt.pieces().stream().noneMatch(Belt.Piece::hip),
				"Belts: " + belt.id() + " is torn apart at the waist");
			context.waitTicks(3);
			context.takeScreenshot("salami-95-belt-" + belt.id());
			// von hinten (Schwänze) und über einem Brustpanzer: dort rückt alles nach außen, ohne sich zu verziehen
			context.runOnClient(c -> c.options.setCameraType(CameraType.THIRD_PERSON_BACK));
			world.getServer().runCommand("item replace entity @p armor.chest with minecraft:diamond_chestplate");
			context.waitTicks(5);
			context.takeScreenshot("salami-95b-belt-armor-back-" + belt.id());
			world.getServer().runCommand("item replace entity @p armor.chest with minecraft:air");
			context.runOnClient(c -> c.options.setCameraType(CameraType.THIRD_PERSON_FRONT));
			context.waitTicks(3);
		}

		JsonObject fromServer = JsonParser.parseString("""
			{"version":"belts1","belts":[
			  {"id":"test_obi","names":{"en_us":"Test obi","de_de":"Test-Obi"},
			   "textures":{"stoff":{"palette":{"a":"#7a1420","b":"#c03040"},"rows":["ab","ba"]}},
			   "parts":[
			     {"color":"#9a2230","texture":"stoff","boxes":[[-4.3,9,-2.3,8.6,2.5,4.6]]},
			     {"color":"#d8c060","boxes":[[-1,8.8,-3,2,3,0.8]]},
			     {"color":"#202028","at":[5,10,0],"rot":[20,0,0],"swing":[10,0,4],"boxes":[[-0.5,-0.5,-8,1,1,18]]}
			   ]},
			  {"id":"zu_weit","names":{"en_us":"x"},"parts":[{"swing":[46,0,0],"color":"#ffffff","boxes":[[0,0,0,1,1,1]]}]},
			  {"id":"zu_tief","names":{"en_us":"x"},"parts":[{"parts":[{"swing":[5,0,0],"color":"#ffffff","boxes":[[0,0,0,1,1,1]]}]}]},
			  {"id":"none","names":{"en_us":"x"},"parts":[{"color":"#ffffff","boxes":[[0,0,0,1,1,1]]}]}
			]}""").getAsJsonObject();
		check(context.computeOnClient(c -> BeltCatalog.applyRemote(fromServer)) && context.computeOnClient(c -> BeltCatalog.all().size()) == 1,
			"Belts: server catalog not applied");
		Belt obi = BeltCatalog.get("test_obi");
		// drei Stücke: der Stoff um den Körper, die Schnalle davor, das Schwert links – nur das schwingt
		check(obi != null && obi.pieces().size() == 3 && obi.pieces().get(0).sideX() == 0 && obi.pieces().get(0).sideZ() == 0
			&& obi.pieces().get(1).sideZ() == -1 && obi.pieces().get(2).sideX() == 1 && obi.pieces().get(2).swing() != null
			&& obi.pieces().get(1).swing() == null, "Belts: read wrong");
		check(obi.model().plain().colors().length == 3 * 6, "Belts: the icon does not show the whole belt");
		// ein Schwanz, dessen Ansatz im Körper steckt, hängt hinten – er wird über Rüstung nicht länger
		Belt tail = Belt.parse(JsonParser.parseString("{\"id\":\"x\",\"names\":{\"en_us\":\"x\"},\"parts\":[{\"color\":\"#ffffff\",\"at\":[0,11,2],\"swing\":[3,14,0],\"boxes\":[[-2,-2,-2,4,4,16]]}]}").getAsJsonObject());
		check(tail.pieces().get(0).sideX() == 0 && tail.pieces().get(0).sideZ() == 1, "Belts: a tail counts as wrapped around the body");
		check(Belt.swingAngle(1f, 0f, 1f) == 0f && Math.abs(Belt.swingAngle(1f, 10f, 0f) - 0.35 * Math.sin(0.7)) < 1e-5
			&& Math.abs(Belt.swingAngle(1f, 10f, 1f) - 0.35 * Math.sin(0.7) - 0.65 * Math.sin(3.5)) < 1e-5, "Belts: swinging is wrong");
		try {
			Hat.parse(JsonParser.parseString("{\"id\":\"x\",\"names\":{\"en_us\":\"x\"},\"parts\":[{\"swing\":[1,0,0],\"color\":\"#ffffff\",\"boxes\":[[0,0,0,1,1,1]]}]}").getAsJsonObject());
			throw new AssertionError("Belts: a hat may swing");
		} catch (IllegalArgumentException expected) {
			// swing gibt es nur bei Gürteln und Flügeln
		}

		CosmeticsScreen screen = context.computeOnClient(c -> new CosmeticsScreen(null, CosmeticsScreen.Tab.BELTS));
		context.setScreen(() -> screen);
		context.runOnClient(c -> screen.pick("belt:test_obi"));
		context.waitTicks(2);
		context.takeScreenshot("salami-96-cosmetics-belts");
		context.setScreen(() -> null);
		check(context.computeOnClient(c -> BeltsModule.beltOf(c.player.getId())) == obi && "test_obi".equals(BeltsModule.sharedBelt()),
			"Belts: picking in the menu did nothing");
		HatsModule hats = modules.get(HatsModule.class);
		context.runOnClient(c -> hats.choose("snapback"));
		check("snapback".equals(HatsModule.sharedHat()) && "test_obi".equals(BeltsModule.sharedBelt()), "Belts: hat and belt exclude each other");
		context.waitTicks(3);
		context.takeScreenshot("salami-96b-belt-with-hat");
		world.getServer().runCommand("item replace entity @p armor.legs with minecraft:iron_leggings");
		context.waitTicks(5);
		context.takeScreenshot("salami-96c-belt-over-leggings");
		world.getServer().runCommand("item replace entity @p armor.chest with minecraft:diamond_chestplate");
		context.waitTicks(5);
		context.takeScreenshot("salami-96d-belt-over-chestplate");
		world.getServer().runCommand("item replace entity @p armor.legs with minecraft:air");
		world.getServer().runCommand("item replace entity @p armor.chest with minecraft:air");

		CosmeticsScreen again = context.computeOnClient(c -> new CosmeticsScreen(null, CosmeticsScreen.Tab.BELTS));
		context.setScreen(() -> again);
		context.runOnClient(c -> again.pick("belt:none"));
		check(BeltsModule.sharedBelt() == null, "Belts: taking the belt off did nothing");
		context.setScreen(() -> null);
		context.runOnClient(c -> {
			hats.choose(null);
			BeltCatalog.clearRemote();
			c.options.setCameraType(CameraType.FIRST_PERSON);
		});
	}

	/**
	 * Flügel: aus dem Katalog des Servers im Menü gewählt, geteilt, neben Gürtel, Hut und Cape getragen, über
	 * einem Brustpanzer, beim Gehen und nicht zur echten Elytra. Dazu alle mitgelieferten von hinten und vorn.
	 */
	private static void testWings(ClientGameTestContext context, TestSingleplayerContext world, ModuleManager modules) {
		WingsModule module = modules.get(WingsModule.class);
		context.runOnClient(c -> {
			modules.setEnabled(module, true);
			module.choose(null);
			c.options.setCameraType(CameraType.THIRD_PERSON_BACK);
		});
		check(WingsModule.sharedWings() == null, "Wings: wings without choosing any");
		for (Wings wings : context.computeOnClient(c -> WingsCatalog.all())) {
			context.runOnClient(c -> module.choose(wings.id()));
			check(context.computeOnClient(c -> WingsModule.wingsOf(c.player.getId())) == wings, "Wings: own player does not wear " + wings.id());
			context.waitTicks(3);
			context.takeScreenshot("salami-98-wings-" + wings.id());
			context.runOnClient(c -> c.options.setCameraType(CameraType.THIRD_PERSON_FRONT));
			context.waitTicks(3);
			context.takeScreenshot("salami-98b-wings-front-" + wings.id());
			context.runOnClient(c -> c.options.setCameraType(CameraType.THIRD_PERSON_BACK));
		}

		JsonObject fromServer = JsonParser.parseString("""
			{"version":"wings1","wings":[
			  {"id":"test_wings","names":{"en_us":"Test wings","de_de":"Testflügel"},"glow":true,
			   "textures":{"feder":{"palette":{"a":"#30c0ff","b":"#1060a0"},"rows":["ab","ba"]}},
			   "parts":[
			     {"color":"#404858","boxes":[[-1.5,2,2.3,3,4,0.8]]},
			     {"color":"#2090d0","texture":"feder","at":[1,3,2.8],"rot":[0,-25,0],"swing":[0,14,4],"boxes":[[0,-3,0,11,9,0.5]]},
			     {"color":"#2090d0","texture":"feder","at":[-1,3,2.8],"rot":[0,25,0],"swing":[0,-14,-4],"boxes":[[-11,-3,0,11,9,0.5]]}
			   ]},
			  {"id":"zu_weit","names":{"en_us":"x"},"parts":[{"swing":[0,-46,0],"color":"#ffffff","boxes":[[0,0,0,1,1,1]]}]},
			  {"id":"zu_tief","names":{"en_us":"x"},"parts":[{"parts":[{"swing":[5,0,0],"color":"#ffffff","boxes":[[0,0,0,1,1,1]]}]}]},
			  {"id":"none","names":{"en_us":"x"},"parts":[{"color":"#ffffff","boxes":[[0,0,0,1,1,1]]}]}
			]}""").getAsJsonObject();
		check(context.computeOnClient(c -> WingsCatalog.applyRemote(fromServer)) && context.computeOnClient(c -> WingsCatalog.all().size()) == 1,
			"Wings: server catalog not applied");
		Wings test = WingsCatalog.get("test_wings");
		// drei Stücke: der Ansatz fest am Rücken, beide Flügel schlagen spiegelverkehrt
		check(test != null && test.glow() && test.pieces().size() == 3 && test.pieces().get(0).swing() == null
			&& test.pieces().get(1).swing() != null && test.pieces().get(2).swing() != null
			&& test.pieces().get(1).swing()[1] == -test.pieces().get(2).swing()[1] && test.pieces().get(1).swing()[1] > 0f, "Wings: read wrong");
		check(test.model().plain().colors().length == 3 * 6, "Wings: the icon does not show both wings");
		check(Wings.swingAngle(1f, 0f, 1f) == 0f && Math.abs(Wings.swingAngle(1f, 10f, 0f) - 0.6 * Math.sin(0.9)) < 1e-5
			&& Math.abs(Wings.swingAngle(-1f, 10f, 1f) + 0.6 * Math.sin(0.9) + 0.4 * Math.sin(3)) < 1e-5, "Wings: flapping is wrong");

		CosmeticsScreen screen = context.computeOnClient(c -> new CosmeticsScreen(null, CosmeticsScreen.Tab.WINGS));
		context.setScreen(() -> screen);
		context.runOnClient(c -> screen.pick("wings:test_wings"));
		context.waitTicks(2);
		context.takeScreenshot("salami-99-cosmetics-wings");
		context.setScreen(() -> null);
		check(context.computeOnClient(c -> WingsModule.wingsOf(c.player.getId())) == test && "test_wings".equals(WingsModule.sharedWings()),
			"Wings: picking in the menu did nothing");
		HatsModule hats = modules.get(HatsModule.class);
		BeltsModule belts = modules.get(BeltsModule.class);
		context.runOnClient(c -> {
			hats.choose("snapback");
			belts.choose("katana");
		});
		check("snapback".equals(HatsModule.sharedHat()) && "katana".equals(BeltsModule.sharedBelt()) && "test_wings".equals(WingsModule.sharedWings()),
			"Wings: hat, belt and wings exclude each other");
		context.waitTicks(3);
		context.takeScreenshot("salami-99b-wings-with-hat-and-belt");
		context.getInput().holdKey(options -> options.keyUp);
		context.waitTicks(12);
		context.takeScreenshot("salami-99c-wings-walking");
		context.getInput().releaseKey(options -> options.keyUp);
		world.getServer().runCommand("tp @p 0.5 -60 0.5 0 0");
		world.getServer().runCommand("item replace entity @p armor.chest with minecraft:diamond_chestplate");
		context.waitTicks(5);
		context.takeScreenshot("salami-99d-wings-over-chestplate");
		// zur echten Elytra gibt es keine Flügel zu sehen, gemeldet bleiben sie
		world.getServer().runCommand("item replace entity @p armor.chest with minecraft:elytra");
		context.waitTicks(5);
		check("test_wings".equals(WingsModule.sharedWings()), "Wings: an elytra takes the wings off");
		context.takeScreenshot("salami-99e-wings-hidden-by-elytra");
		world.getServer().runCommand("item replace entity @p armor.chest with minecraft:air");

		CosmeticsScreen again = context.computeOnClient(c -> new CosmeticsScreen(null, CosmeticsScreen.Tab.WINGS));
		context.setScreen(() -> again);
		context.runOnClient(c -> again.pick("wings:none"));
		check(WingsModule.sharedWings() == null, "Wings: taking the wings off did nothing");
		context.setScreen(() -> null);
		context.runOnClient(c -> {
			hats.choose(null);
			belts.choose(null);
			WingsCatalog.clearRemote();
			c.options.setCameraType(CameraType.FIRST_PERSON);
		});
	}

	/**
	 * Teile aus Bundles: Solange sie nicht abgeholt sind, trägt und meldet der Spieler sie nicht, die Auswahl
	 * bleibt aber stehen und gilt nach dem Abholen von selbst. Belohnungen und Bundles kommen wie im Betrieb
	 * vom Cape-Server (hier ein kleiner nachgebauter).
	 */
	private static void testLocked(ClientGameTestContext context, ModuleManager modules) {
		HatsModule hats = modules.get(HatsModule.class);
		BeltsModule belts = modules.get(BeltsModule.class);
		WingsModule wings = modules.get(WingsModule.class);
		BuddyModule buddies = modules.get(BuddyModule.class);
		check("japan_kabuto".equals(HatCatalog.get("kabuto").reward()) && "japan_katana".equals(BeltCatalog.get("katana").reward())
			&& "dino_dino_buddy".equals(BuddyCatalog.get("dino_buddy").reward()) && HatCatalog.get("beanie").reward() == null,
			"Locked: rewards read wrong");
		String part = "\"names\":{\"en_us\":\"x\"},\"parts\":[{\"color\":\"#ffffff\",\"boxes\":[[0,0,0,1,1,1]]}]}";
		for (String broken : List.of("\"Kabuto\"", "\"\"", "7", "\"" + "a".repeat(25) + "\"")) {
			JsonObject json = JsonParser.parseString("{\"id\":\"x\",\"reward\":" + broken + "," + part).getAsJsonObject();
			for (Function<JsonObject, Object> parser : List.<Function<JsonObject, Object>>of(Hat::parse, Belt::parse, Wings::parse)) {
				boolean rejected;
				try {
					parser.apply(json);
					rejected = false;
				} catch (IllegalArgumentException expected) {
					rejected = true;
				}
				check(rejected, "Locked: accepted reward " + broken);
			}
		}

		// ohne Server: nichts davon ist zu sehen oder wird gemeldet, gewählt bleibt es
		JsonObject lockedWings = JsonParser.parseString("{\"version\":\"wings-locked\",\"wings\":[{\"id\":\"test_wings\",\"reward\":\"immer_wings\"," + part + "]}").getAsJsonObject();
		context.runOnClient(c -> {
			check(WingsCatalog.applyRemote(lockedWings) && "immer_wings".equals(WingsCatalog.get("test_wings").reward()), "Locked: wings not applied");
			modules.setEnabled(wings, true);
			wings.choose("test_wings");
			modules.setEnabled(hats, true);
			modules.setEnabled(belts, true);
			modules.setEnabled(buddies, true);
			hats.choose("kabuto");
			belts.choose("katana");
			buddies.choose("dino_buddy");
			buddies.setPlace(BuddyModule.Place.SHOULDER);
			c.options.setCameraType(CameraType.THIRD_PERSON_FRONT);
		});
		context.waitTicks(3);
		context.runOnClient(c -> {
			int me = c.player.getId();
			check(HatsModule.hatOf(me) == null && BeltsModule.beltOf(me) == null && WingsModule.wingsOf(me) == null
				&& BuddyModule.of(c.player) == null, "Locked: worn without earning it");
			check(HatsModule.sharedHat() == null && BeltsModule.sharedBelt() == null && WingsModule.sharedWings() == null
				&& BuddyModule.own() == null, "Locked: shared without earning it");
			check(hats.selectedId().equals("kabuto") && belts.selectedId().equals("katana") && wings.selectedId().equals("test_wings")
				&& buddies.selectedId().equals("dino_buddy"),
				"Locked: the choice was forgotten");
			check(BundleCatalog.running() == null && BundleCatalog.lockedHint("japan_kabuto").getString().startsWith("Not earned yet")
				&& BundleCatalog.lockedHint("xmas2026").getString().contains("Christmas"), "Locked: hint without a bundle wrong");
		});
		context.takeScreenshot("salami-97-locked-not-worn");

		Instant now = Instant.now();
		String bundles = "{\"version\":\"b1\",\"bundles\":["
			// ohne Ende: steht vorn, trotzdem zählt für die Zeile im Menü das Bundle auf Zeit
			+ bundle("immer", "Salami", now.minus(Duration.ofDays(1)), Instant.parse("2099-12-31T23:00:00Z"),
				"{\"type\":\"wings\",\"id\":\"test_wings\",\"minutes\":1200,\"reward\":\"immer_wings\"}").replace("\"items\"", "\"always\":true,"
					+ "\"more\":[{\"type\":\"hat\",\"id\":\"kabuto\",\"minutes\":18000,\"reward\":\"immer_kabuto\"}],\"items\"") + ","
			+ bundle("japan", "Japan", now.minus(Duration.ofDays(4)), now.plus(Duration.ofHours(9 * 24 + 5)),
				"{\"type\":\"hat\",\"id\":\"kasa_hat\",\"minutes\":60,\"reward\":\"japan_kasa_hat\"},{\"type\":\"hat\",\"id\":\"kitsune_mask\",\"minutes\":90,\"reward\":\"japan_kitsune_mask\"},"
				+ "{\"type\":\"hat\",\"id\":\"kabuto\",\"minutes\":240,\"reward\":\"japan_kabuto\"},{\"type\":\"belt\",\"id\":\"katana\",\"minutes\":360,\"reward\":\"japan_katana\"}") + ","
			+ bundle("dino", "Dino", now.plus(Duration.ofDays(17)), now.plus(Duration.ofDays(30)),
				"{\"type\":\"buddy\",\"id\":\"dino_buddy\",\"minutes\":360,\"reward\":\"dino_dino_buddy\"}") + ","
			+ bundle("mystery", "Mystery", now.minus(Duration.ofDays(20)), now.minus(Duration.ofHours(5 * 24 + 5)),
				"{\"type\":\"hat\",\"id\":\"void_hood\",\"minutes\":240,\"reward\":\"mystery_void_hood\"}") + ","
			+ bundle("china", "China", now.minus(Duration.ofDays(60)), now.minus(Duration.ofDays(40)),
				"{\"type\":\"hat\",\"id\":\"lion_dance\",\"minutes\":240,\"reward\":\"china_lion_dance\"}") + ","
			+ "{\"id\":\"kaputt\",\"names\":{\"en_us\":\"x\"},\"startsAt\":\"gestern\",\"items\":[]}]}";
		AtomicReference<String> owned = new AtomicReference<>("");
		AtomicInteger asked = new AtomicInteger();
		HttpServer http;
		try {
			http = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
		} catch (IOException e) {
			throw new UncheckedIOException(e);
		}
		http.createContext("/", exchange -> {
			String path = exchange.getRequestURI().getPath();
			if (path.equals("/v1/rewards")) {
				asked.incrementAndGet();
			}
			String answer = path.equals("/v1/rewards") ? "{\"rewards\":[" + owned.get() + "],\"capes\":{}}" : path.equals("/v1/bundles/catalog") ? bundles : null;
			byte[] bytes = (answer == null ? "{}" : answer).getBytes(StandardCharsets.UTF_8);
			exchange.sendResponseHeaders(answer == null ? 404 : 200, bytes.length);
			exchange.getResponseBody().write(bytes);
			exchange.close();
		});
		http.start();
		System.setProperty("salami.capes.url", "http://127.0.0.1:" + http.getAddress().getPort());
		try {
			context.runOnClient(c -> Catalogs.refreshSoon("bundles"));
			check(waitFor(context, 200, c -> BundleCatalog.all().size() == 5), "Locked: bundles not loaded from the server");
			context.runOnClient(c -> {
				check(hint("japan_kabuto").equals("Japan bundle: claim it in the launcher shop after 4 hours of playtime (9 days left)"), "Locked: " + hint("japan_kabuto"));
				check(hint("japan_kasa_hat").contains("after 1 hour of playtime"), "Locked: " + hint("japan_kasa_hat"));
				check(hint("japan_kitsune_mask").contains("after 90 minutes of playtime"), "Locked: " + hint("japan_kitsune_mask"));
				check(hint("dino_dino_buddy").startsWith("Comes with the Dino bundle on "), "Locked: " + hint("dino_dino_buddy"));
				check(hint("mystery_void_hood").equals("Mystery bundle: playtime no longer counts, claim only in the launcher shop (1 day left)"), "Locked: " + hint("mystery_void_hood"));
				check(hint("china_lion_dance").equals("The China bundle is not available right now"), "Locked: " + hint("china_lion_dance"));
				check(hint("immer_wings").equals("Salami bundle: claim it in the launcher shop after 20 hours of playtime (Always available)"), "Locked: " + hint("immer_wings"));
				// mehr als 12 Teile stehen in "more"
				check(BundleCatalog.all().get(0).items().size() == 2 && hint("immer_kabuto").contains("after 300 hours of playtime"), "Locked: " + hint("immer_kabuto"));
				check(BundleCatalog.all().get(0).remaining().getString().equals("Always available") && !BundleCatalog.all().get(1).always(),
					"Locked: bundle without an end read wrong");
				check(BundleCatalog.running() != null && BundleCatalog.running().id().equals("japan"), "Locked: wrong bundle is running");
			});
			// gezeichnet wird jedes Bild – gefragt wird der Server trotzdem höchstens einmal pro Minute
			context.waitTicks(20);
			check(asked.get() == 1, "Locked: server asked " + asked.get() + " times for the rewards");

			// Menü: Gesperrtes hinten mit Schloss, ein Klick sagt, woher es kommt, und ändert nichts
			context.runOnClient(c -> hats.choose("beanie"));
			lockedMenu(context, CosmeticsScreen.Tab.HATS, "hat:kabuto", "salami-97b-cosmetics-hats");
			check(hats.selectedId().equals("beanie"), "Locked: a locked hat can be picked in the menu");
			context.runOnClient(c -> belts.choose(null));
			lockedMenu(context, CosmeticsScreen.Tab.BELTS, "belt:katana", "salami-97c-cosmetics-belts");
			check(belts.selectedId().isEmpty(), "Locked: a locked belt can be picked in the menu");
			context.runOnClient(c -> wings.choose(null));
			lockedMenu(context, CosmeticsScreen.Tab.WINGS, "wings:test_wings", "salami-97i-cosmetics-wings");
			check(wings.selectedId().isEmpty(), "Locked: locked wings can be picked in the menu");
			context.runOnClient(c -> buddies.choose(null));
			lockedMenu(context, CosmeticsScreen.Tab.BUDDIES, "buddy:dino_buddy", "salami-97d-cosmetics-buddies");
			check(buddies.selectedId().isEmpty(), "Locked: a locked buddy can be picked in the menu");
			language(context, "de_de");
			lockedMenu(context, CosmeticsScreen.Tab.HATS, "hat:kabuto", "salami-97e-cosmetics-hats-de");
			lockedMenu(context, CosmeticsScreen.Tab.BELTS, "belt:katana", "salami-97f-cosmetics-belts-de");
			language(context, "en_us");

			// gewählt und dann im Launcher abgeholt: beides erscheint von selbst, der Buddy bleibt gesperrt
			context.runOnClient(c -> {
				hats.choose("kabuto");
				belts.choose("katana");
				wings.choose("test_wings");
				buddies.choose("dino_buddy");
			});
			check(context.computeOnClient(c -> HatsModule.sharedHat()) == null, "Locked: shared before claiming it");
			owned.set("\"japan_kabuto\",\"japan_katana\",\"immer_wings\"");
			context.runOnClient(c -> Rewards.refresh(true));
			check(waitFor(context, 100, c -> "kabuto".equals(HatsModule.sharedHat()) && "katana".equals(BeltsModule.sharedBelt())
				&& "test_wings".equals(WingsModule.sharedWings())),
				"Locked: claimed items are not shared");
			context.runOnClient(c -> {
				check(HatsModule.hatOf(c.player.getId()) == HatCatalog.get("kabuto") && BeltsModule.beltOf(c.player.getId()) == BeltCatalog.get("katana")
					&& WingsModule.wingsOf(c.player.getId()) == WingsCatalog.get("test_wings"),
					"Locked: claimed items are not worn");
				check(BuddyModule.own() == null, "Locked: claiming one item unlocked another");
			});
			context.waitTicks(3);
			context.takeScreenshot("salami-97g-claimed-worn");
			lockedMenu(context, CosmeticsScreen.Tab.HATS, "hat:kitsune_mask", "salami-97h-cosmetics-hats-claimed");
		} finally {
			// der Testspieler hat danach wieder nichts
			owned.set("");
			context.runOnClient(c -> Rewards.refresh(true));
			boolean reset = waitFor(context, 100, c -> !Rewards.has("japan_kabuto"));
			System.clearProperty("salami.capes.url");
			http.stop(0);
			context.runOnClient(c -> {
				BundleCatalog.clearRemote();
				WingsCatalog.clearRemote();
				wings.choose(null);
				hats.choose(null);
				belts.choose(null);
				buddies.choose(null);
				c.options.setCameraType(CameraType.FIRST_PERSON);
			});
			check(reset, "Locked: rewards not reset");
		}
	}

	private static String hint(String reward) {
		return BundleCatalog.lockedHint(reward).getString();
	}

	/** Ein Bundle, wie der Server es ausliefert; abholen geht noch eine Woche nach dem Ende. */
	private static String bundle(String id, String name, Instant from, Instant to, String items) {
		return "{\"id\":\"" + id + "\",\"names\":{\"en_us\":\"" + name + " bundle\",\"de_de\":\"" + name + "-Bundle\"},\"startsAt\":\"" + from
			+ "\",\"endsAt\":\"" + to + "\",\"claimEndsAt\":\"" + to.plus(Duration.ofDays(7)) + "\",\"items\":[" + items + "]}";
	}

	/** Fotos eines Reiters: oben mit der Zeile zum laufenden Bundle, dann ganz unten nach einem Klick auf Gesperrtes. */
	private static void lockedMenu(ClientGameTestContext context, CosmeticsScreen.Tab tab, String locked, String shot) {
		CosmeticsScreen screen = context.computeOnClient(c -> new CosmeticsScreen(null, tab));
		context.setScreen(() -> screen);
		context.runOnClient(c -> c.getToastManager().clear());
		context.waitTicks(5);
		context.takeScreenshot(shot);
		for (int i = 0; i < 20; i++) {
			context.getInput().scroll(-1);
		}
		context.runOnClient(c -> screen.pick(locked));
		context.waitTicks(5);
		context.takeScreenshot(shot + "-hint");
		context.setScreen(() -> null);
	}

	private static void language(ClientGameTestContext context, String code) {
		context.runOnClient(c -> {
			c.options.languageCode = code;
			c.getLanguageManager().setSelected(code);
			c.getLanguageManager().onResourceManagerReload(c.getResourceManager());
		});
	}

	private static boolean waitFor(ClientGameTestContext context, int ticks, Function<Minecraft, Boolean> condition) {
		for (int i = 0; i < ticks; i++) {
			if (context.computeOnClient(condition::apply)) {
				return true;
			}
			context.waitTick();
		}
		return context.computeOnClient(condition::apply);
	}

	/**
	 * Was Emotes mitbringen: der Schneeball liegt erst in der Hand und fliegt dann wirklich los (nur
	 * Optik), die Glocke hängt in der Hand, und beim Rentier steht eine Figur anstelle des Spielers.
	 */
	private static void testEmoteExtras(ClientGameTestContext context, TestSingleplayerContext world) {
		TestEmotes.install(context);
		Emote snowball = TestEmotes.get("test_snowball");
		Emote bell = TestEmotes.get("test_bell");
		Emote gift = TestEmotes.get("test_gift");
		Emote reindeer = TestEmotes.get("test_reindeer");
		Emote wave = TestEmotes.get("test_wave");
		check(snowball != null && snowball.thrown() != null && snowball.props().size() == 1 && snowball.sounds().size() == 1,
			"Emote extras: snowball has no throw");
		check(bell != null && bell.props().size() == 1 && bell.sounds().size() == 8, "Emote extras: bell has no bell");
		check(gift != null && gift.props().size() == 1, "Emote extras: gift has no present");
		check(reindeer != null && reindeer.costume() != null && reindeer.costume().body() != null
			&& reindeer.costume().pieces().size() == 5 && reindeer.costume().tracks().size() == 5, "Emote extras: reindeer has no costume");
		check(wave.props().isEmpty() && wave.thrown() == null && wave.costume() == null && wave.body() == null
			&& wave.particles().isEmpty(), "Emote extras: wave has extras");

		// kaputte Angaben: das ganze Emote fällt weg
		String base = "{\"id\":\"x\",\"names\":{\"en_us\":\"x\"},\"duration\":1,\"tracks\":{\"head\":{\"keys\":[{\"t\":0,\"rot\":[0,0,0]}]}},";
		String ball = "\"parts\":[{\"color\":\"#ffffff\",\"boxes\":[[-1,-1,-1,2,2,2]]}]";
		for (String broken : List.of(
			"\"props\":[{\"on\":\"tail\"," + ball + "}]}",
			"\"props\":[{\"on\":\"head\",\"from\":1,\"to\":0.5," + ball + "}]}",
			"\"throw\":{" + ball + "}}",
			"\"throw\":{\"t\":0.5,\"impact\":\"explosion\"," + ball + "}}",
			"\"sounds\":[{\"t\":0,\"sound\":\"creeper\"}]}",
			"\"costume\":{\"parts\":[]}}",
			"\"costume\":{\"parts\":[{\"follow\":\"tail\",\"color\":\"#ffffff\",\"boxes\":[[0,0,0,1,1,1]]}]}}")) {
			boolean rejected;
			try {
				Emote.parse(JsonParser.parseString(base + broken).getAsJsonObject());
				rejected = false;
			} catch (IllegalArgumentException expected) {
				rejected = true;
			}
			check(rejected, "Emote extras: accepted " + broken);
		}
		Emote parsed = Emote.parse(JsonParser.parseString(base + "\"props\":[{\"on\":\"body\"," + ball + "}],\"throw\":{\"t\":0.2," + ball + "}}").getAsJsonObject());
		check(parsed.props().get(0).on() == Emote.Limb.BODY && parsed.thrown().impact().equals("none"), "Emote extras: read wrong");

		// von hinten gesehen: der Schneeball fliegt vom Spieler weg
		long launched = EmoteEffects.launchedCount();
		context.runOnClient(c -> {
			c.options.setCameraType(CameraType.THIRD_PERSON_BACK);
			Emotes.play(snowball);
		});
		context.waitTicks(6);
		check(EmoteEffects.launchedCount() == launched, "Emote extras: snowball thrown before its time");
		context.takeScreenshot("salami-93-emote-snowball-in-hand");
		context.waitTicks(9);
		check(EmoteEffects.launchedCount() == launched + 1, "Emote extras: snowball was not thrown");
		check(context.computeOnClient(c -> EmoteEffects.flyingCount()) == 1, "Emote extras: nothing is flying");
		context.takeScreenshot("salami-93-emote-snowball-flying");
		context.waitTicks(60);
		check(context.computeOnClient(c -> EmoteEffects.flyingCount()) == 0, "Emote extras: the snowball never landed");
		check(EmoteEffects.launchedCount() == launched + 1, "Emote extras: snowball thrown twice");

		context.runOnClient(c -> Emotes.play(bell));
		context.waitTicks(10);
		context.takeScreenshot("salami-93-emote-bell-in-hand");
		context.runOnClient(c -> Emotes.play(gift));
		context.waitTicks(24);
		context.takeScreenshot("salami-93-emote-gift-in-hands");

		// Verwandlung: der Spieler ist weg, an seiner Stelle steht das Rentier – auch mit Rüstung und etwas in der Hand
		world.getServer().runCommand("item replace entity @p armor.chest with minecraft:diamond_chestplate");
		world.getServer().runCommand("item replace entity @p weapon.mainhand with minecraft:diamond_sword");
		context.runOnClient(c -> Emotes.play(reindeer));
		context.waitTicks(14);
		Emotes.Active active = context.computeOnClient(c -> Emotes.activeOf(c.player));
		check(active != null && active.emote() == reindeer && active.weight() > 0.9f, "Emote extras: reindeer is not running");
		context.takeScreenshot("salami-94-emote-reindeer-from-behind");
		context.runOnClient(c -> c.options.setCameraType(CameraType.THIRD_PERSON_FRONT));
		context.waitTicks(4);
		context.takeScreenshot("salami-94-emote-reindeer-from-front");
		context.runOnClient(c -> {
			Emotes.clear();
			c.options.setCameraType(CameraType.FIRST_PERSON);
		});
		world.getServer().runCommand("item replace entity @p armor.chest with minecraft:air");
		world.getServer().runCommand("item replace entity @p weapon.mainhand with minecraft:air");
		context.waitTicks(3);
		check(context.computeOnClient(c -> Emotes.activeOf(c.player)) == null, "Emote extras: emote still running after clear");
		context.runOnClient(c -> EmoteCatalog.clearRemote());
	}

	/**
	 * Hut-Katalog, wie ihn der Salami-Server liefert: ein Hut, den die Mod nicht kennt, kommt ohne
	 * Update dazu – mit Modell und Symbol aus den Daten. Kaputte Einträge fallen weg.
	 */
	private static void testHatCatalog(ClientGameTestContext context, ModuleManager modules) {
		HatsModule hats = modules.get(HatsModule.class);
		int bundled = context.computeOnClient(c -> HatCatalog.all().size());
		JsonObject fromServer = JsonParser.parseString("""
			{"version":"hats1","hats":[
			  {"id":"snapback","names":{"en_us":"Snapback","de_de":"Snapback"},
			   "parts":[{"color":"#ecbe3a","boxes":[[-4.5,-9.5,-4.5,9,2,9]]}]},
			  {"id":"wizard","names":{"en_us":"Wizard hat","de_de":"Zauberhut"},
			   "parts":[
			     {"color":"#4b2a9e","boxes":[[-6,-8.75,-6,12,0.75,12]]},
			     {"color":"#5a35b8","at":[0,-8.75,0],"rot":[-6,0,5],"boxes":[[-3.5,-4,-3.5,7,4,7]],
			      "parts":[
			        {"color":"#f2c94c","boxes":[[-3.6,-1.5,-3.6,7.2,1,7.2]]},
			        {"color":"#5a35b8","at":[0,-4,0],"rot":[-10,0,8],"boxes":[[-2.5,-4,-2.5,5,4,5]],
			         "parts":[{"color":"#4b2a9e","at":[0,-4,0],"rot":[-14,0,10],"boxes":[[-1.25,-3.5,-1.25,2.5,3.5,2.5]]}]}
			      ]}
			   ]},
			  {"id":"ghost","names":{"en_us":"Ghost","de_de":"Geist"},"anchor":"shoulder","scale":0.5,"glow":true,"bob":1,"sway":10,
			   "parts":[
			     {"color":"#f4f6ff","boxes":[[-2.5,-6,-2.5,5,6,5]]},
			     {"color":"#20222c","boxes":[[-1.5,-4.5,-2.7,1,1.2,0.3],[0.5,-4.5,-2.7,1,1.2,0.3]]}
			   ]},
			  {"id":"ohne_farbe","names":{"en_us":"x"},"parts":[{"boxes":[[0,0,0,1,1,1]]}]},
			  {"id":"zu_tief","names":{"en_us":"x"},"parts":[{"parts":[{"parts":[{"parts":[{"color":"#ffffff","boxes":[[0,0,0,1,1,1]]}]}]}]}]},
			  {"id":"none","names":{"en_us":"x"},"parts":[{"color":"#ffffff","boxes":[[0,0,0,1,1,1]]}]},
			  {"id":"leer","names":{"en_us":"x"},"parts":[]},
			  {"id":"snapback","names":{"en_us":"Twice"},"parts":[{"color":"#ffffff","boxes":[[0,0,0,1,1,1]]}]}
			]}""").getAsJsonObject();
		int revision = HatCatalog.revision();
		check(context.computeOnClient(c -> HatCatalog.applyRemote(fromServer)), "Hats: server catalog rejected");
		List<Hat> now = context.computeOnClient(c -> HatCatalog.all());
		check(now.size() == 3 && now.get(1).id().equals("wizard") && now.get(2).id().equals("ghost"),
			"Hats: server catalog not applied: " + now.size());
		check(HatCatalog.revision() != revision, "Hats: catalog change not announced to the menu");
		Hat wizard = HatCatalog.get("wizard");
		check(wizard != null && wizard.colors().length == 5 * 6 && wizard.quads().length == 5 * 6 * BoxModel.QUAD, "Hats: new hat read wrong");

		// die neuen Hüte lassen sich tragen wie jeder andere, im Menü stehen sie mit gezeichnetem Symbol
		context.runOnClient(c -> {
			c.options.setCameraType(CameraType.THIRD_PERSON_FRONT);
			hats.choose("wizard");
		});
		check(context.computeOnClient(c -> HatsModule.hatOf(c.player.getId())) == wizard && "wizard".equals(HatsModule.sharedHat()),
			"Hats: hat from the server is not worn");
		context.waitTicks(3);
		context.takeScreenshot("salami-88-hat-from-server");
		context.runOnClient(c -> hats.choose("ghost"));
		context.waitTicks(3);
		context.takeScreenshot("salami-88b-shoulder-hat-from-server");
		context.runOnClient(c -> c.options.setCameraType(CameraType.FIRST_PERSON));
		context.setScreen(() -> new CosmeticsScreen(null, CosmeticsScreen.Tab.HATS));
		context.waitTicks(2);
		context.takeScreenshot("salami-88c-cosmetics-hats-server-catalog");
		context.setScreen(() -> null);

		// leerer Katalog: der alte bleibt
		JsonObject empty = JsonParser.parseString("{\"version\":\"leer\",\"hats\":[]}").getAsJsonObject();
		check(!context.computeOnClient(c -> HatCatalog.applyRemote(empty)), "Hats: empty catalog accepted");
		check(HatCatalog.get("wizard") != null, "Hats: empty catalog wiped the hats");

		// der Hut verschwindet vom Server: er ist einfach weg, die Auswahl bleibt ohne Wirkung stehen
		context.runOnClient(c -> {
			hats.choose("wizard");
			HatCatalog.clearRemote();
		});
		check(context.computeOnClient(c -> HatCatalog.all().size()) == bundled && HatCatalog.get("wizard") == null,
			"Hats: bundled catalog not restored");
		check(context.computeOnClient(c -> HatsModule.hatOf(c.player.getId())) == null && HatsModule.sharedHat() == null,
			"Hats: a hat that no longer exists is still worn");
		context.runOnClient(c -> hats.choose(null));
	}

	/**
	 * Offizielle Capes, wie sie der Salami-Server liefert: sie stehen ohne Update im Cosmetics-Menü.
	 * Anlegen holt das Bild zu den eigenen Capes – jedes nur einmal.
	 */
	private static void testOfficialCapes(ClientGameTestContext context) {
		check(context.computeOnClient(c -> OfficialCapes.all().isEmpty()), "Capes: official capes without a server");
		String imageId = "ab".repeat(32);
		JsonObject fromServer = JsonParser.parseString("""
			{"version":"capes1","capes":[
			  {"id":"frost","names":{"en_us":"Frost","de_de":"Frost"},"cape":"%s","width":128,"height":64},
			  {"id":"ember","names":{"en_us":"Ember","de_de":"Glut"},"cape":"%s","width":64,"height":32},
			  {"id":"ohne_bild","names":{"en_us":"x"},"width":64,"height":32},
			  {"id":"schief","names":{"en_us":"x"},"cape":"%s","width":64,"height":64},
			  {"id":"frost","names":{"en_us":"Twice"},"cape":"%s","width":64,"height":32}
			]}""".formatted(imageId, "cd".repeat(32), imageId, imageId)).getAsJsonObject();
		int revision = OfficialCapes.revision();
		check(context.computeOnClient(c -> OfficialCapes.applyRemote(fromServer)), "Capes: server catalog rejected");
		List<OfficialCapes.Cape> capes = context.computeOnClient(c -> OfficialCapes.all());
		check(capes.size() == 2 && capes.get(0).id().equals("frost") && capes.get(1).width() == 64,
			"Capes: server catalog not applied: " + capes.size());
		check(OfficialCapes.revision() != revision, "Capes: catalog change not announced to the menu");
		OfficialCapes.Cape frost = OfficialCapes.get("frost");
		check(frost != null && frost.capeId().equals(imageId) && OfficialCapes.byOwnId(OfficialCapes.ownId(frost)) == frost,
			"Capes: official cape read wrong");
		check(OfficialCapes.byOwnId("official-" + "0".repeat(32)) == null && OfficialCapes.byOwnId("irgendwas") == null,
			"Capes: unknown own cape matched an official one");

		// im Menü stehen sie bei den Capes (ohne Server lädt die Vorschau nicht)
		context.setScreen(() -> new CosmeticsScreen(null, CosmeticsScreen.Tab.CAPES));
		context.waitTicks(2);
		// sie stehen hinter den mitgelieferten Capes: zwei Reihen weiter unten
		context.getInput().scroll(-1);
		context.getInput().scroll(-1);
		context.waitTicks(2);
		context.takeScreenshot("salami-89-cosmetics-official-capes");
		context.setScreen(() -> null);

		// anlegen: das Bild landet bei den eigenen Capes, auch beim zweiten Mal nur einmal
		List<CapeLibrary.OwnCape> own = context.computeOnClient(c -> {
			try {
				Path dir = Files.createTempDirectory("salami-official-capes");
				Path source = dir.resolve("source.png");
				try (NativeImage image = new NativeImage(64, 32, true)) {
					for (int y = 0; y < 32; y++) {
						for (int x = 0; x < 64; x++) {
							image.setPixel(x, y, 0xFF2060C0 + x);
						}
					}
					image.writeToFile(source);
				}
				byte[] png = Files.readAllBytes(source);
				Files.delete(source);
				CapeLibrary.adoptOfficial(dir, OfficialCapes.ownId(frost), frost.displayName(), png);
				CapeLibrary.adoptOfficial(dir, OfficialCapes.ownId(frost), frost.displayName(), png);
				return CapeLibrary.ownCapes(dir);
			} catch (IOException | CapeLibrary.InvalidCapeException e) {
				throw new AssertionError("Capes: official cape could not be adopted", e);
			}
		});
		check(own.size() == 1 && own.get(0).id().equals(OfficialCapes.ownId(frost)) && own.get(0).name().equals("Frost"),
			"Capes: adopted official cape missing or doubled: " + own.size());

		// ein leerer Katalog gilt hier: der Server hat dann einfach keine offiziellen Capes mehr
		JsonObject empty = JsonParser.parseString("{\"version\":\"leer\",\"capes\":[]}").getAsJsonObject();
		check(context.computeOnClient(c -> OfficialCapes.applyRemote(empty)) && OfficialCapes.all().isEmpty(),
			"Capes: empty catalog not applied");
		context.runOnClient(c -> OfficialCapes.clearRemote());
	}

	/** Ein Beispiel für den Hut- oder Körper-Katalog: ein Kasten, mit dem Platz aus {@code extra}. */
	private static String item(String id, String extra, String box) {
		return "{\"id\":\"" + id + "\",\"names\":{\"en_us\":\"" + id + "\"}" + extra + ",\"parts\":[{\"color\":\"#40c0ff\",\"boxes\":[" + box + "]}]}";
	}

	/**
	 * Mehrere Teile zugleich, je Platz eines: Hüte und Körper-Teile kommen im Menü dazu, was denselben Platz
	 * braucht, wird getauscht, ein zweiter Klick legt nur dieses Teil ab. Geteilt wird alles als Liste, das
	 * einzelne Feld für ältere Versionen nennt das erste. Hat eine ältere Version nur das Feld geändert, gilt das.
	 */
	private static void testOutfit(ClientGameTestContext context, ModuleManager modules) {
		HatsModule hats = modules.get(HatsModule.class);
		BeltsModule belts = modules.get(BeltsModule.class);
		BuddyModule buddies = modules.get(BuddyModule.class);
		for (String broken : List.of(",\"slot\":\"shoe\"", ",\"slot\":\"hip\"", ",\"covers\":\"face\"", ",\"covers\":[\"tail\"]")) {
			boolean rejected;
			try {
				Hat.parse(JsonParser.parseString(item("x", broken, "[0,0,0,1,1,1]")).getAsJsonObject());
				rejected = false;
			} catch (IllegalArgumentException expected) {
				rejected = true;
			}
			check(rejected, "Outfit: accepted " + broken);
		}
		JsonObject hatCatalog = JsonParser.parseString("{\"version\":\"outfit\",\"hats\":["
			+ item("t_halo", ",\"slot\":\"top\"", "[-4,-14,-4,8,1,8]") + ","
			+ item("t_glasses", ",\"slot\":\"face\"", "[-4,-5,-5,8,2,1]") + ","
			+ item("t_cap", "", "[-4.5,-9,-4.5,9,3,9]") + ","
			+ item("t_cap_b", ",\"slot\":\"head\"", "[-4.5,-10,-4.5,9,4,9]") + ","
			+ item("t_hood", ",\"covers\":[\"face\",\"top\"]", "[-5,-9,-5,10,9,10]") + ","
			+ item("t_parrot", ",\"anchor\":\"shoulder\"", "[-2,-4,-2,4,4,4]") + "]}").getAsJsonObject();
		JsonObject beltCatalog = JsonParser.parseString("{\"version\":\"outfit\",\"belts\":["
			+ item("t_scarf", ",\"slot\":\"neck\"", "[-4.5,-0.5,-2.6,9,2,5.2]") + ","
			+ item("t_pack", ",\"slot\":\"back\"", "[-3,1,2,6,7,3]") + ","
			+ item("t_sword", "", "[4.2,8,-6,1,1,14]") + ","
			+ item("t_pouch", ",\"slot\":\"hip\"", "[-5.5,9,-1,1.5,3,3]") + ","
			+ item("t_tail", ",\"slot\":\"tail\"", "[-1,10,2,2,2,9]") + "]}").getAsJsonObject();
		context.runOnClient(c -> {
			modules.setEnabled(hats, true);
			modules.setEnabled(belts, true);
			modules.setEnabled(buddies, true);
			hats.choose(null);
			belts.choose(null);
			buddies.choose(null);
			buddies.setPlace(BuddyModule.Place.SHOULDER);
			check(HatCatalog.applyRemote(hatCatalog) && HatCatalog.all().size() == 6, "Outfit: hat catalog not applied");
			check(BeltCatalog.applyRemote(beltCatalog) && BeltCatalog.all().size() == 5, "Outfit: belt catalog not applied");
			c.options.setCameraType(CameraType.THIRD_PERSON_FRONT);
		});

		CosmeticsScreen hatMenu = context.computeOnClient(c -> new CosmeticsScreen(null, CosmeticsScreen.Tab.HATS));
		context.setScreen(() -> hatMenu);
		pick(context, hatMenu, "hat:t_halo", "hat:t_glasses", "hat:t_cap");
		// der Hut auf dem Kopf steht vorn: ihn zeigen auch Versionen, die nur einen kennen
		check(HatsModule.sharedHats().equals(List.of("t_cap", "t_halo", "t_glasses")) && "t_cap".equals(HatsModule.sharedHat()),
			"Outfit: three hats at three places do not go together (" + HatsModule.sharedHats() + ")");
		check(context.computeOnClient(c -> HatsModule.hatsOf(c.player.getId()).size()) == 3, "Outfit: not all hats are drawn");
		context.waitTicks(22); // das Menü liest die Auswahl einmal pro Sekunde
		context.takeScreenshot("salami-97-outfit-hats-menu");
		pick(context, hatMenu, "hat:t_cap_b");
		check(HatsModule.sharedHats().equals(List.of("t_cap_b", "t_halo", "t_glasses")), "Outfit: hats at one place are not swapped (" + HatsModule.sharedHats() + ")");
		pick(context, hatMenu, "hat:t_halo");
		check(HatsModule.sharedHats().equals(List.of("t_cap_b", "t_glasses")), "Outfit: a second click does not take off one hat");
		pick(context, hatMenu, "hat:t_hood");
		check(HatsModule.sharedHats().equals(List.of("t_hood")), "Outfit: a hood does not cover glasses");
		pick(context, hatMenu, "hat:t_glasses");
		check(HatsModule.sharedHats().equals(List.of("t_glasses")), "Outfit: glasses do not replace the hood that covers them");
		// ein Hut über der Schulter stört die auf dem Kopf nicht, und mehr als drei sind es nie
		pick(context, hatMenu, "hat:t_cap", "hat:t_parrot");
		check(HatsModule.sharedHats().equals(List.of("t_cap", "t_glasses", "t_parrot")), "Outfit: shoulder and head exclude each other (" + HatsModule.sharedHats() + ")");
		pick(context, hatMenu, "hat:t_halo");
		check(HatsModule.sharedHats().size() == HatsModule.MAX && HatsModule.sharedHats().contains("t_halo"), "Outfit: more hats than the server takes");
		pick(context, hatMenu, "hat:none", "hat:t_halo", "hat:t_glasses", "hat:t_cap");

		CosmeticsScreen bodyMenu = context.computeOnClient(c -> new CosmeticsScreen(null, CosmeticsScreen.Tab.BELTS));
		context.setScreen(() -> bodyMenu);
		pick(context, bodyMenu, "belt:t_scarf", "belt:t_pack", "belt:t_sword", "belt:t_tail");
		check(BeltsModule.sharedBelts().equals(List.of("t_scarf", "t_pack", "t_sword", "t_tail")) && "t_scarf".equals(BeltsModule.sharedBelt()),
			"Outfit: four body items do not go together (" + BeltsModule.sharedBelts() + ")");
		check(context.computeOnClient(c -> BeltsModule.beltsOf(c.player.getId()).size()) == 4, "Outfit: not all body items are drawn");
		pick(context, bodyMenu, "belt:t_pouch");
		check(BeltsModule.sharedBelts().equals(List.of("t_scarf", "t_pack", "t_tail", "t_pouch")), "Outfit: items at the hip are not swapped");
		pick(context, bodyMenu, "belt:t_scarf");
		check(BeltsModule.sharedBelts().equals(List.of("t_pack", "t_tail", "t_pouch")), "Outfit: a second click does not take off one item");
		pick(context, bodyMenu, "belt:t_scarf");
		context.waitTicks(22);
		context.takeScreenshot("salami-97-outfit-body-menu");

		// Buddys ohne Platzwahl: jeder bekommt den nächsten freien Platz, der vierte löst den ersten ab
		CosmeticsScreen buddyMenu = context.computeOnClient(c -> new CosmeticsScreen(null, CosmeticsScreen.Tab.BUDDIES));
		context.setScreen(() -> buddyMenu);
		List<String> pals = context.computeOnClient(c -> BuddyCatalog.all().stream().map(Hat::id).limit(4).toList());
		pick(context, buddyMenu, "buddy:" + pals.get(0), "buddy:" + pals.get(1), "buddy:" + pals.get(2));
		check(buddies.choices().equals(List.of(new BuddyModule.Choice(pals.get(0), BuddyModule.Place.SHOULDER),
			new BuddyModule.Choice(pals.get(1), BuddyModule.Place.FOLLOW), new BuddyModule.Choice(pals.get(2), BuddyModule.Place.HAND))),
			"Outfit: buddies do not take free places (" + buddies.choices() + ")");
		context.waitTicks(22);
		context.takeScreenshot("salami-97-outfit-buddies-menu");
		pick(context, buddyMenu, "buddy:" + pals.get(3));
		check(buddies.choices().equals(List.of(new BuddyModule.Choice(pals.get(1), BuddyModule.Place.FOLLOW),
			new BuddyModule.Choice(pals.get(2), BuddyModule.Place.HAND), new BuddyModule.Choice(pals.get(3), BuddyModule.Place.SHOULDER))),
			"Outfit: the fourth buddy did not replace the first (" + buddies.choices() + ")");
		context.setScreen(() -> null);

		// so bekommt es der Server: Listen, daneben das erste Teil für alles Ältere
		JsonObject shared = context.computeOnClient(c -> SharedCapes.worn());
		check(shared.get("hats").toString().equals("[\"t_cap\",\"t_halo\",\"t_glasses\"]") && shared.get("hat").getAsString().equals("t_cap"),
			"Outfit: hats are sent wrong: " + shared);
		check(shared.get("belts").toString().equals("[\"t_pack\",\"t_tail\",\"t_pouch\",\"t_scarf\"]") && shared.get("belt").getAsString().equals("t_pack"),
			"Outfit: body items are sent wrong: " + shared);
		check(shared.getAsJsonArray("buddies").size() == 3 && shared.get("buddy").equals(shared.getAsJsonArray("buddies").get(0))
			&& shared.get("buddy").toString().equals("{\"id\":\"" + pals.get(1) + "\",\"place\":\"follow\"}"), "Outfit: buddies are sent wrong: " + shared);

		// alles zusammen am Spieler, von vorn und von hinten
		context.waitTicks(10);
		context.takeScreenshot("salami-97-outfit-front");
		context.runOnClient(c -> c.options.setCameraType(CameraType.THIRD_PERSON_BACK));
		context.waitTicks(5);
		context.takeScreenshot("salami-97-outfit-back");

		// eine ältere Version kennt nur die einzelnen Felder: was sie ändert, gilt allein
		context.runOnClient(c -> {
			text(hats, "hat").set("t_hood");
			text(belts, "belt").set("");
			text(buddies, "buddy").set(pals.get(0));
		});
		check(HatsModule.sharedHats().equals(List.of("t_hood")) && BeltsModule.sharedBelts().isEmpty()
			&& buddies.choices().equals(List.of(new BuddyModule.Choice(pals.get(0), BuddyModule.Place.FOLLOW))),
			"Outfit: a change by an older version is ignored");
		// ohne Hut sehen ältere Spiele den Buddy über der Schulter als Hut; hier steht er nicht im Hut-Katalog
		context.runOnClient(c -> {
			hats.choose(null);
			HatCatalog.clearRemote();
			buddies.select(List.of(new BuddyModule.Choice("dino_buddy", BuddyModule.Place.HAND), new BuddyModule.Choice("drone_buddy", BuddyModule.Place.SHOULDER)));
		});
		JsonObject forOlder = context.computeOnClient(c -> SharedCapes.worn());
		check("drone_buddy".equals(forOlder.get("hat").getAsString()) && forOlder.getAsJsonArray("hats").isEmpty(),
			"Outfit: the shoulder buddy is not shown to older versions: " + forOlder);
		context.runOnClient(c -> {
			belts.choose(null);
			buddies.choose(null);
			buddies.setPlace(BuddyModule.Place.SHOULDER);
			BeltCatalog.clearRemote();
			c.options.setCameraType(CameraType.FIRST_PERSON);
		});
		check(!context.computeOnClient(c -> SharedCapes.worn()).has("hat"), "Outfit: something is still worn");
	}

	private static void pick(ClientGameTestContext context, CosmeticsScreen screen, String... keys) {
		context.runOnClient(c -> {
			for (String key : keys) {
				screen.pick(key);
			}
		});
	}

	private static TextSetting text(Module module, String id) {
		return (TextSetting) module.settings().stream().filter(setting -> setting.id().equals(id)).findFirst().orElseThrow();
	}

	/**
	 * {@code cosmetics.json} zwischen Launcher und Spiel: Listen in beide Richtungen, ein älterer Launcher ohne
	 * Listen, und eine Datei, die der Launcher so nie schriebe.
	 */
	private static void testLauncherOutfit(ClientGameTestContext context, ModuleManager modules) {
		HatsModule hats = modules.get(HatsModule.class);
		BeltsModule belts = modules.get(BeltsModule.class);
		BuddyModule buddies = modules.get(BuddyModule.class);
		Path dir;
		try {
			dir = Files.createTempDirectory("salami-outfit");
		} catch (IOException e) {
			throw new UncheckedIOException(e);
		}
		Path file = dir.resolve("cosmetics.json");
		writeOutfit(file, 1, """
			{"hat":"beanie","buddy":"dino_buddy","place":"follow","belt":"scarf","wings":"",
			 "hats":["beanie","shades"],"belts":["scarf","katana"],
			 "buddies":[{"id":"dino_buddy","place":"follow"},{"id":"drone_buddy","place":"head"}]}""");
		String before = System.getProperty("salami.capes.dir");
		System.setProperty("salami.capes.dir", dir.toString());
		try {
			List<BuddyModule.Choice> pals = List.of(new BuddyModule.Choice("dino_buddy", BuddyModule.Place.FOLLOW),
				new BuddyModule.Choice("drone_buddy", BuddyModule.Place.HEAD));
			check(waitFor(context, 60, c -> hats.selectedIds().equals(List.of("beanie", "shades")) && belts.selectedIds().equals(List.of("scarf", "katana"))
				&& buddies.choices().equals(pals)), "Launcher outfit: lists not applied (" + hats.selectedIds() + ", " + belts.selectedIds() + ", " + buddies.choices() + ")");

			// im Spiel geändert: steht danach in der Datei
			context.runOnClient(c -> {
				hats.putOn(HatCatalog.get("neon_halo"));
				belts.takeOff("scarf");
				buddies.putOn("drone_buddy", BuddyModule.Place.HAND);
			});
			check(waitFor(context, 60, c -> readOutfit(file).get("hats").getAsJsonArray().size() == 3), "Launcher outfit: a change in the game is not written");
			JsonObject written = readOutfit(file);
			check(written.get("hats").toString().equals("[\"beanie\",\"shades\",\"neon_halo\"]") && written.get("hat").getAsString().equals("beanie")
				&& written.get("belts").toString().equals("[\"katana\"]") && written.get("belt").getAsString().equals("katana")
				&& written.get("buddies").toString().equals("[{\"id\":\"dino_buddy\",\"place\":\"follow\"},{\"id\":\"drone_buddy\",\"place\":\"hand\"}]")
				&& written.get("buddy").getAsString().equals("dino_buddy") && written.get("place").getAsString().equals("follow"),
				"Launcher outfit: written wrong: " + written);

			// kaputt (zwei Buddys an einem Platz): ignorieren
			writeOutfit(file, 2, """
				{"hat":"","buddy":"","place":"hand","hats":[],"belts":[],"buddies":[{"id":"dino_buddy","place":"hand"},{"id":"drone_buddy","place":"hand"}]}""");
			context.waitTicks(45);
			check(hats.selectedIds().size() == 3 && buddies.choices().size() == 2, "Launcher outfit: a broken file was applied");

			// älterer Launcher: ohne Listen gelten die einzelnen Felder, ohne belt bleibt der Körper, wie er ist
			writeOutfit(file, 3, "{\"hat\":\"snapback\",\"buddy\":\"drone_buddy\",\"place\":\"head\"}");
			check(waitFor(context, 60, c -> hats.selectedIds().equals(List.of("snapback"))
				&& buddies.choices().equals(List.of(new BuddyModule.Choice("drone_buddy", BuddyModule.Place.HEAD)))), "Launcher outfit: an older launcher is ignored");
			check(belts.selectedIds().equals(List.of("katana")), "Launcher outfit: an older launcher took the belt off");

			// alles abgelegt; der Platz bleibt eingestellt
			writeOutfit(file, 4, "{\"hat\":\"\",\"buddy\":\"\",\"place\":\"hand\",\"belt\":\"\",\"wings\":\"\",\"hats\":[],\"belts\":[],\"buddies\":[]}");
			check(waitFor(context, 60, c -> hats.selectedIds().isEmpty() && belts.selectedIds().isEmpty() && buddies.choices().isEmpty()),
				"Launcher outfit: taking everything off has no effect");
			check(buddies.place() == BuddyModule.Place.HAND, "Launcher outfit: the place for the next buddy is lost");
		} finally {
			if (before == null) {
				System.clearProperty("salami.capes.dir");
			} else {
				System.setProperty("salami.capes.dir", before);
			}
			context.runOnClient(c -> {
				hats.choose(null);
				belts.choose(null);
				buddies.choose(null);
				buddies.setPlace(BuddyModule.Place.SHOULDER);
			});
			try (var files = Files.list(dir)) {
				for (Path left : files.toList()) {
					Files.deleteIfExists(left);
				}
				Files.deleteIfExists(dir);
			} catch (IOException ignored) {
				// Temp-Ordner
			}
		}
	}

	/** Schreibt die Datei wie der Launcher; {@code version} macht den Zeitstempel sicher neu. */
	private static void writeOutfit(Path file, int version, String json) {
		try {
			Files.writeString(file, json);
			Files.setLastModifiedTime(file, FileTime.fromMillis(System.currentTimeMillis() + version * 10_000L));
		} catch (IOException e) {
			throw new UncheckedIOException(e);
		}
	}

	private static JsonObject readOutfit(Path file) {
		try {
			return JsonParser.parseString(Files.readString(file)).getAsJsonObject();
		} catch (IOException e) {
			throw new UncheckedIOException(e);
		}
	}

	/**
	 * Das Emote-Format ab der neuen Reihe: Kurven (dieselben Werte wie {@code curveAt} im Launcher), die ganze Figur
	 * bewegen, Texturen, Partikel, neue Geräusche, acht Requisiten, weiches Ein- und Ausblenden.
	 */
	private static void testEmoteFormat(ClientGameTestContext context) {
		// feste Werte, mit curveAt aus dem Launcher gerechnet
		float[] at = {0f, 0.1f, 0.25f, 0.5f, 0.75f, 0.9f, 1f};
		Map<Emote.Curve, double[]> curves = Map.of(
			Emote.Curve.SINE, new double[] {0, 0.024472, 0.146447, 0.5, 0.853553, 0.975528, 1},
			Emote.Curve.LINEAR, new double[] {0, 0.1, 0.25, 0.5, 0.75, 0.9, 1},
			Emote.Curve.IN, new double[] {0, 0.001, 0.015625, 0.125, 0.421875, 0.729, 1},
			Emote.Curve.OUT, new double[] {0, 0.271, 0.578125, 0.875, 0.984375, 0.999, 1},
			Emote.Curve.BACK, new double[] {0, 0.408828, 0.81741, 1.087697, 1.064137, 1.014314, 1},
			Emote.Curve.BOUNCE, new double[] {0, 0.075625, 0.472656, 0.765625, 0.972656, 0.988125, 1},
			Emote.Curve.HOLD, new double[] {0, 0, 0, 0, 0, 0, 1});
		check(curves.size() == Emote.Curve.values().length, "Emote format: a curve has no test");
		curves.forEach((curve, expected) -> {
			for (int i = 0; i < at.length; i++) {
				check(Math.abs(curve.at(at[i]) - expected[i]) < 1e-5, "Emote format: " + curve + " at " + at[i] + " is " + curve.at(at[i]));
			}
		});

		// der Weg steht am Schlüsselbild, von dem er ausgeht; "ease" gilt für alle ohne eigene Angabe
		String start = "{\"id\":\"x\",\"names\":{\"en_us\":\"x\"},\"duration\":2,\"tracks\":{\"head\":";
		String still = start + "{\"keys\":[{\"t\":0,\"rot\":[0,0,0]}]}},";
		Emote paths = emote(start + "{\"ease\":\"linear\",\"keys\":[{\"t\":0,\"rot\":[0,0,0],\"curve\":\"in\"},{\"t\":1,\"rot\":[90,0,0]},{\"t\":2,\"rot\":[0,0,0]}]}},"
			+ "\"body\":{\"pivot\":6,\"cycle\":2,\"keys\":[{\"t\":0,\"pos\":[0,0,0]},{\"t\":1,\"pos\":[4,-16,2],\"rot\":[0,360,0],\"curve\":\"hold\"}]}}");
		float[] rot = new float[3];
		paths.tracks().get(0).sample(0.5f, rot);
		check(Math.abs(Math.toDegrees(rot[0]) - 90 * 0.125) < 1e-3, "Emote format: curve of the key is not used");
		paths.tracks().get(0).sample(1.25f, rot);
		check(Math.abs(Math.toDegrees(rot[0]) - 67.5) < 1e-3, "Emote format: ease does not apply to the other keys");
		float[] body = new float[6];
		paths.body().sample(0.5f, body);
		check(paths.body().pivot() == 6f && Math.abs(body[0] - 2) < 1e-4 && Math.abs(body[1] + 8) < 1e-4 && Math.abs(body[2] - 1) < 1e-4
			&& Math.abs(Math.toDegrees(body[4]) - 180) < 1e-3, "Emote format: body is sampled wrong");
		paths.body().sample(1.9f, body);
		check(Math.abs(body[1] + 16) < 1e-4, "Emote format: hold does not hold");
		paths.body().sample(2.5f, body);
		check(Math.abs(body[1] + 8) < 1e-4, "Emote format: body does not repeat");

		// Partikel: 10 je Sekunde von 0,5 s bis 1 s
		Emote.Particles source = emote(still + "\"particles\":[{\"kind\":\"heart\",\"from\":0.5,\"to\":1,\"rate\":10}]}").particles().get(0);
		check(source.bornUntil(0.4f) == 0 && source.bornUntil(0.5f) == 1 && source.bornUntil(0.76f) == 3 && source.bornUntil(5f) == source.bornUntil(1f)
			&& source.on() == Emote.Limb.BODY, "Emote format: particles are born at the wrong time");

		// was nicht geht: das ganze Emote fällt weg
		String prop = "{\"on\":\"head\",\"parts\":[{\"color\":\"#ffffff\",\"boxes\":[[0,0,0,1,1,1]]}]}";
		check(emote(still + "\"props\":[" + String.join(",", Collections.nCopies(8, prop)) + "]}").props().size() == 8, "Emote format: eight props rejected");
		String source7 = String.join(",", Collections.nCopies(7, "{\"kind\":\"heart\"}"));
		for (String broken : List.of(
			start + "{\"keys\":[{\"t\":0,\"rot\":[0,0,0],\"curve\":\"zigzag\"}]}}}",
			still + "\"props\":[" + String.join(",", Collections.nCopies(9, prop)) + "]}",
			still + "\"particles\":[" + source7 + "]}",
			still + "\"particles\":[{\"kind\":\"lava\"}]}",
			still + "\"particles\":[{\"kind\":\"heart\",\"on\":\"tail\"}]}",
			still + "\"particles\":[{\"kind\":\"heart\",\"rate\":1000}]}",
			still + "\"body\":{\"keys\":[]}}",
			still + "\"body\":{\"pivot\":99,\"keys\":[{\"t\":0}]}}",
			still + "\"body\":{\"keys\":[{\"t\":0,\"pos\":[0,-999,0]}]}}",
			still + "\"props\":[{\"on\":\"head\",\"parts\":[{\"texture\":\"fehlt\",\"color\":\"#ffffff\",\"boxes\":[[0,0,0,1,1,1]]}]}],"
				+ "\"textures\":{\"da\":{\"palette\":{\"a\":\"#7a1420\"},\"rows\":[\"a\"]}}}")) {
			boolean rejected;
			try {
				emote(broken);
				rejected = false;
			} catch (IllegalArgumentException expected) {
				rejected = true;
			}
			check(rejected, "Emote format: accepted " + broken);
		}

		TestEmotes.install(context);
		Emote show = TestEmotes.get("test_show");
		Emote lift = TestEmotes.get("test_lift");
		check(show.props().size() == 8 && show.sounds().size() == 7 && show.body() == null && lift.body() != null, "Emote format: read wrong");
		check(Arrays.stream(show.props().get(0).model().colors()).distinct().count() == 2, "Emote format: textures do not reach the props");

		// am Spieler: erst steht er, dann hebt ihn body einen Block hoch – samt Requisiten und Partikeln
		long moved = Emotes.movedCount();
		long emitted = EmoteEffects.emittedCount();
		context.runOnClient(c -> Emotes.play(show));
		context.waitTicks(20);
		check(EmoteEffects.emittedCount() >= emitted + 5, "Emote format: no particles");
		check(Emotes.movedCount() == moved, "Emote format: an emote without body moves the player");
		double standing = context.computeOnClient(c -> EmoteEffects.lastEmittedAt().y - c.player.getY());
		context.takeScreenshot("salami-98-emote-props-particles");
		context.runOnClient(c -> Emotes.play(lift));
		context.waitTicks(20);
		check(Emotes.movedCount() > moved, "Emote format: body does not move the player");
		double lifted = context.computeOnClient(c -> EmoteEffects.lastEmittedAt().y - c.player.getY());
		check(Math.abs(lifted - standing - 0.9375) < 0.01, "Emote format: particles do not follow the body (" + standing + " -> " + lifted + ")");
		context.takeScreenshot("salami-98-emote-lifted");
		context.runOnClient(c -> Emotes.play(TestEmotes.get("test_flip")));
		context.waitTicks(20);
		check(context.computeOnClient(c -> Emotes.current()) == TestEmotes.get("test_flip")
			&& context.computeOnClient(c -> c.options.getCameraType()) == CameraType.THIRD_PERSON_FRONT, "Emote format: the emote on the picture is already over");
		context.takeScreenshot("salami-98-emote-flipped-particles");
		context.runOnClient(c -> Emotes.play(TestEmotes.get("test_smoke")));
		context.waitTicks(20);
		context.takeScreenshot("salami-98-emote-smoke-snow");

		// weich hinein (0,2 s) und wieder heraus; dabei bleibt die Bewegung stehen
		context.runOnClient(c -> {
			Emotes.clear();
			Emotes.play(show);
			sleep(100);
			Emotes.Active active = Emotes.activeOf(c.player);
			check(active != null && Math.abs(active.weight() - Math.min(1f, active.seconds() / 0.2f)) < 1e-4, "Emote format: does not fade in");
		});
		boolean faded = false;
		for (int i = 0; i < 5 && !faded; i++) {
			faded = context.computeOnClient(c -> {
				Emotes.clear();
				Emotes.play(TestEmotes.get("test_short"));
				sleep(400);
				Emotes.Active active = Emotes.activeOf(c.player);
				return active != null && active.weight() < 1f && Math.abs(active.seconds() - 0.3f) < 1e-4;
			});
		}
		check(faded, "Emote format: does not fade out");
		context.runOnClient(c -> {
			Emotes.clear();
			EmoteCatalog.clearRemote();
		});
	}

	private static Emote emote(String json) {
		return Emote.parse(JsonParser.parseString(json).getAsJsonObject());
	}

	private static void sleep(long millis) {
		try {
			Thread.sleep(millis);
		} catch (InterruptedException e) {
			Thread.currentThread().interrupt();
		}
	}

	private static void testMenu(ClientGameTestContext context) {
		// ohne Server gilt die Kopie des Katalogs aus der Jar (beim Bauen aus server/capes/emotes.json genommen)
		List<Emote> builtin = context.computeOnClient(c -> EmoteCatalog.all());
		check(builtin.size() >= 8,
			"Emotes: bundled catalog missing or incomplete (" + builtin.size() + ")");
		context.setScreen(() -> new CosmeticsScreen(null, CosmeticsScreen.Tab.HATS));
		context.waitTicks(2);
		context.takeScreenshot("salami-82-cosmetics-hats");
		context.setScreen(() -> new CosmeticsScreen(null, CosmeticsScreen.Tab.EMOTES));
		context.waitTicks(2);
		context.takeScreenshot("salami-83-cosmetics-emotes");
		context.setScreen(() -> new EmoteWheelScreen(SalamiClient.get().emoteKey()));
		context.waitTicks(2);
		context.takeScreenshot("salami-84-emote-wheel");
		// alle auf einer Seite: keine zweite mehr zum Blättern (rollen: SalamiOutfitsGameTest)
		check(context.computeOnClient(c -> ((EmoteWheelScreen) c.screen).cards()) == builtin.size(), "Emotes: the menu does not show every emote");
		context.getInput().scroll(-1);
		context.waitTicks(2);
		context.takeScreenshot("salami-84b-emote-wheel-scrolled");
		context.getInput().scroll(1);
		context.setScreen(() -> null);
	}

	private static void testOwnEmotes(ClientGameTestContext context, ModuleManager modules) {
		EmotesModule module = modules.get(EmotesModule.class);
		context.runOnClient(c -> modules.setEnabled(module, true));
		// Belohnungs-Emotes (Weihnachten) spielt das Spiel sonst erst nach der Quest ab
		Rewards.unlockAllForTests(true);
		try {
		for (Emote emote : context.computeOnClient(c -> EmoteCatalog.all())) {
			long before = Emotes.posedCount();
			context.runOnClient(c -> Emotes.play(emote));
			check(context.computeOnClient(c -> c.options.getCameraType()) == CameraType.THIRD_PERSON_FRONT,
				"Emotes: camera did not turn to the front for " + emote.id());
			context.waitTicks(Math.clamp(Math.round(emote.iconTime() * 20f), 12, 100)); // der schönste Augenblick, wie auf dem Symbol
			// bei einer Verwandlung wird das Spielermodell gar nicht gezeichnet – dort steht die Figur
			check(emote.costume() != null ? context.computeOnClient(c -> Emotes.activeOf(c.player)) != null : Emotes.posedCount() > before,
				"Emotes: " + emote.id() + " pose was never drawn");
			context.takeScreenshot("salami-85-emote-" + emote.id());
		}
		} finally {
			Rewards.unlockAllForTests(false);
		}
		// Bewegen beendet das Emote, die Kamera kommt zurück
		TestEmotes.install(context);
		context.runOnClient(c -> Emotes.play(TestEmotes.get("test_dance")));
		context.waitTicks(2);
		context.getInput().holdKey(options -> options.keyUp);
		context.waitTicks(3);
		context.getInput().releaseKey(options -> options.keyUp);
		check(context.computeOnClient(c -> Emotes.current()) == null, "Emotes: moving did not stop the emote");
		context.waitTicks(10);
		check(context.computeOnClient(c -> c.options.getCameraType()) == CameraType.FIRST_PERSON, "Emotes: camera did not come back");
		context.runOnClient(c -> EmoteCatalog.clearRemote());
	}

	/**
	 * Katalog, wie ihn der Salami-Server liefert: ein Emote, das die Mod nicht kennt, kommt ohne Update
	 * dazu. Kaputte Einträge fallen weg, ein leerer Katalog ändert nichts.
	 */
	private static void testServerCatalog(ClientGameTestContext context) {
		int bundled = context.computeOnClient(c -> EmoteCatalog.all().size());
		JsonObject fromServer = JsonParser.parseString("""
			{"version":"test1","emotes":[
			  {"id":"wave","names":{"en_us":"Wave","de_de":"Winken"},"duration":2.4,
			   "tracks":{"right_arm":{"cycle":0.57,"keys":[{"t":0,"rot":[0,0,129]},{"t":0.285,"rot":[0,0,169]}]}}},
			  {"id":"superhero","names":{"en_us":"Superhero","de_de":"Superheld"},"loop":true,
			   "tracks":{"right_arm":{"keys":[{"t":0,"rot":[-170,0,-8]}]},
			             "left_arm":{"keys":[{"t":0,"rot":[0,0,-35]}]},
			             "head":{"base":"current","keys":[{"t":0,"rot":[-15,0,0]}]}}},
			  {"id":"Kaputt!","names":{"en_us":"x"},"duration":1,"tracks":{"head":{"keys":[{"t":0,"rot":[0,0,0]}]}}},
			  {"id":"zu_lang","names":{"en_us":"x"},"duration":99,"tracks":{"head":{"keys":[{"t":0,"rot":[0,0,0]}]}}},
			  {"id":"ohne_namen","duration":1,"tracks":{"head":{"keys":[{"t":0,"rot":[0,0,0]}]}}},
			  {"id":"falsches_teil","names":{"en_us":"x"},"duration":1,"tracks":{"tail":{"keys":[{"t":0,"rot":[0,0,0]}]}}},
			  {"id":"wave","names":{"en_us":"Twice"},"duration":1,"tracks":{"head":{"keys":[{"t":0,"rot":[0,0,0]}]}}}
			]}""").getAsJsonObject();
		int revision = EmoteCatalog.revision();
		check(context.computeOnClient(c -> EmoteCatalog.applyRemote(fromServer)), "Emotes: server catalog rejected");
		List<Emote> now = context.computeOnClient(c -> EmoteCatalog.all());
		check(now.size() == 2 && now.get(1).id().equals("superhero"), "Emotes: server catalog not applied: " + now.size());
		check(EmoteCatalog.revision() != revision, "Emotes: catalog change not announced to the menus");
		Emote hero = EmoteCatalog.get("superhero");
		check(hero != null && hero.loops() && hero.durationMs() == Emote.MAX_LOOP_MS, "Emotes: new emote read wrong");

		// das neue Emote spielt wie jedes andere, im Menü steht es mit gezeichnetem Symbol
		long before = Emotes.posedCount();
		context.runOnClient(c -> Emotes.play(hero));
		context.waitTicks(12);
		check(Emotes.posedCount() > before, "Emotes: emote from the server was never drawn");
		context.takeScreenshot("salami-87-emote-from-server");
		context.runOnClient(c -> Emotes.clear());
		context.setScreen(() -> new CosmeticsScreen(null, CosmeticsScreen.Tab.EMOTES));
		context.waitTicks(2);
		context.takeScreenshot("salami-87b-cosmetics-server-catalog");
		context.setScreen(() -> null);

		// gleicher Stand noch einmal: nichts wird neu aufgebaut; leerer Katalog: der alte bleibt
		int unchanged = EmoteCatalog.revision();
		context.runOnClient(c -> EmoteCatalog.applyRemote(fromServer));
		check(EmoteCatalog.revision() == unchanged, "Emotes: unchanged catalog rebuilt the menus");
		JsonObject empty = JsonParser.parseString("{\"version\":\"leer\",\"emotes\":[]}").getAsJsonObject();
		check(!context.computeOnClient(c -> EmoteCatalog.applyRemote(empty)), "Emotes: empty catalog accepted");
		check(EmoteCatalog.get("superhero") != null, "Emotes: empty catalog wiped the emotes");

		context.runOnClient(c -> EmoteCatalog.clearRemote());
		check(context.computeOnClient(c -> EmoteCatalog.all().size()) == bundled && EmoteCatalog.get("superhero") == null,
			"Emotes: bundled catalog not restored");
	}

	/** Emote eines anderen Spielers, wie es über die Live-Verbindung des Cape-Servers ankäme. */
	private static void testRemoteEmote(ClientGameTestContext context, ModuleManager modules) {
		HatsModule hats = modules.get(HatsModule.class);
		TestEmotes.install(context);
		RemotePlayer other = context.computeOnClient(c -> fakePlayer(c, 910_001, "Tanzbein", 2.5, -60, 4.5));
		UUID uuid = other.getUUID();
		context.runOnClient(c -> {
			hats.choose("neon_ears");
			c.options.setCameraType(CameraType.THIRD_PERSON_BACK);
			Emotes.onRemote(uuid, "test_dance");
			Emotes.play(TestEmotes.get("test_cheer"));
		});
		check(Emotes.playingFor(uuid), "Emotes: remote emote not started");
		context.waitTicks(15);
		context.takeScreenshot("salami-86-emote-remote");
		context.runOnClient(c -> Emotes.onRemote(uuid, "gibt_es_nicht")); // unbekannt: ignorieren, laufendes bleibt
		check(Emotes.playingFor(uuid), "Emotes: unknown emote stopped the running one");
		// bewegt sich der andere Spieler, endet sein Emote
		context.runOnClient(c -> other.snapTo(5.5, -60, 4.5, 180F, 0F));
		context.waitTicks(2);
		check(!Emotes.playingFor(uuid), "Emotes: remote emote did not stop when the player moved");
		// der andere wirft einen Schneeball und wird zum Rentier – so, wie es jeder Mitspieler sieht
		long launched = EmoteEffects.launchedCount();
		context.runOnClient(c -> {
			// er schaut zur Seite, damit der Schneeball quer durchs Bild fliegt
			other.snapTo(5.5, -60, 4.5, 90F, 0F);
			other.setYHeadRot(90F);
			other.yBodyRot = 90F;
			Emotes.onRemote(uuid, "test_snowball");
		});
		context.waitTicks(15);
		check(EmoteEffects.launchedCount() == launched + 1, "Emotes: remote snowball was not thrown");
		check(context.computeOnClient(c -> EmoteEffects.flyingCount()) == 1, "Emotes: remote snowball is not flying");
		context.takeScreenshot("salami-86c-emote-remote-snowball");
		context.runOnClient(c -> Emotes.onRemote(uuid, "test_reindeer"));
		context.waitTicks(14);
		Emotes.Active theirs = context.computeOnClient(c -> Emotes.activeOf(other));
		check(theirs != null && theirs.emote().costume() != null, "Emotes: remote player did not turn into the reindeer");
		context.takeScreenshot("salami-86b-emote-remote-reindeer");
		context.runOnClient(c -> {
			other.discard();
			Emotes.clear();
			EmoteCatalog.clearRemote();
			hats.choose(null);
			c.options.setCameraType(CameraType.FIRST_PERSON);
		});
	}

	private static RemotePlayer fakePlayer(Minecraft c, int id, String name, double x, double y, double z) {
		RemotePlayer player = new RemotePlayer(c.level, new GameProfile(UUID.nameUUIDFromBytes(name.getBytes(StandardCharsets.UTF_8)), name));
		player.setId(id);
		player.snapTo(x, y, z, 180F, 0F); // schaut zur Kamera
		c.level.addEntity(player);
		return player;
	}

	private static void check(boolean condition, String message) {
		if (!condition) {
			throw new AssertionError(message);
		}
	}
}
