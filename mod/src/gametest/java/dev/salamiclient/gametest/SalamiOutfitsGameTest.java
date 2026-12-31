package dev.salamiclient.gametest;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.mojang.blaze3d.platform.InputConstants;
import dev.salamiclient.SalamiClient;
import dev.salamiclient.capes.CapeLibrary;
import dev.salamiclient.capes.OfficialCapes;
import dev.salamiclient.capes.Rewards;
import dev.salamiclient.cosmetics.BeltCatalog;
import dev.salamiclient.cosmetics.BuddyCatalog;
import dev.salamiclient.cosmetics.Hat;
import dev.salamiclient.cosmetics.HatCatalog;
import dev.salamiclient.cosmetics.outfits.Look;
import dev.salamiclient.cosmetics.outfits.Outfit;
import dev.salamiclient.cosmetics.outfits.OutfitStore;
import dev.salamiclient.cosmetics.outfits.Outfits;
import dev.salamiclient.cosmetics.outfits.Wearing;
import dev.salamiclient.emotes.Emote;
import dev.salamiclient.emotes.EmoteCatalog;
import dev.salamiclient.emotes.EmoteWheel;
import dev.salamiclient.emotes.Emotes;
import dev.salamiclient.gui.CosmeticsScreen;
import dev.salamiclient.gui.EmoteWheelScreen;
import dev.salamiclient.gui.Favorites;
import dev.salamiclient.gui.figure.MenuFigure;
import dev.salamiclient.module.ModuleManager;
import dev.salamiclient.modules.social.EmotesModule;
import dev.salamiclient.modules.visual.BeltsModule;
import dev.salamiclient.modules.visual.BuddyModule;
import dev.salamiclient.modules.visual.HatsModule;
import dev.salamiclient.modules.visual.MiniMeModule;
import dev.salamiclient.modules.visual.WingsModule;
import net.fabricmc.fabric.api.client.gametest.v1.FabricClientGameTest;
import net.fabricmc.fabric.api.client.gametest.v1.context.ClientGameTestContext;
import net.fabricmc.fabric.api.client.gametest.v1.context.TestSingleplayerContext;
import net.minecraft.client.CameraType;
import net.minecraft.client.gui.screens.Screen;
import org.jetbrains.annotations.Nullable;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.Stream;

/**
 * Outfits und Emote-Menü: die Datei (speichern, umbenennen, überschreiben, löschen, Grenze, kaputt, zwei Spiele zugleich),
 * Anlegen mit fehlenden Teilen, Anprobe nur an der Figur, die Bedienung mit Maus und Tastatur und die Belegung der Tasten 1–8.
 *
 * <pre>./gradlew :26.3:runClientGameTest -PsalamiTests=Outfits</pre>
 */
public final class SalamiOutfitsGameTest implements FabricClientGameTest {
	private static final String DIR = "salami.capes.dir";

	@Override
	public void runTest(ClientGameTestContext context) {
		if (!GametestCompat.selected(this)) {
			return;
		}
		ModuleManager modules = SalamiClient.get().modules();
		String oldDir = System.getProperty(DIR);
		List<String> oldWheel = context.computeOnClient(c -> Favorites.list("emoteWheel"));
		Path dir = temp();
		try (TestSingleplayerContext world = context.worldBuilder().create(); TestCapeServer server = new TestCapeServer()) {
			GametestCompat.waitForChunksRender(world);
			System.setProperty(DIR, dir.toString());
			context.runOnClient(c -> Rewards.refresh(true));
			context.waitTicks(10);
			testStore();
			testBroken();
			testTwoGames();
			testWear(context, modules);
			testNothingLost(context, modules, server);
			testTryOn(context, modules);
			testMenu(context);
			testMenuLosesNothing(context, modules);
			testLongNames(context);
			testEmoteKeys(context, modules);
			testEmoteMenu(context);
			testReleasedWhileSearching(context);
			testManyEmotes(context);
			testMouseKey(context);
			check(LOST.isEmpty(), String.join("\n", LOST));
			SalamiClient.LOG.info("[Gametest] Outfits: ok ({} Schreibversuche beim Test-Server)", server.writes.get());
		} catch (IOException e) {
			throw new UncheckedIOException(e);
		} finally {
			if (oldDir == null) {
				System.clearProperty(DIR);
			} else {
				System.setProperty(DIR, oldDir);
			}
			context.setScreen(() -> null);
			context.runOnClient(c -> {
				Favorites.set("emoteWheel", oldWheel);
				EmoteCatalog.clearRemote();
				Emotes.clear();
				Wearing.put(Look.NOTHING, error -> {});
				c.options.setCameraType(CameraType.FIRST_PERSON);
			});
		}
	}

	/** Was verloren ging, gesammelt statt beim ersten Fund abzubrechen: So steht nach einem Lauf alles im Protokoll. */
	private static final List<String> LOST = new ArrayList<>();

	private static void lost(String what) {
		SalamiClient.LOG.error("[Gametest] Outfits: {}", what);
		LOST.add(what);
	}

	private static Path temp() {
		try {
			return Files.createTempDirectory("salami-outfits");
		} catch (IOException e) {
			throw new UncheckedIOException(e);
		}
	}

	private static Look look(String cape, String... hats) {
		return new Look(cape, List.of(hats), List.of("scarf"), "cloud_wings", "",
			List.of(new BuddyModule.Choice("drone_buddy", BuddyModule.Place.HEAD)), "Umpinke", "hand");
	}

	private static List<String> names(OutfitStore store) {
		return store.load().stream().map(Outfit::name).toList();
	}

	// ------------------------------------------------------------------ Datei

	private static void testStore() throws IOException {
		Path dir = temp();
		OutfitStore store = new OutfitStore(dir);
		check(store.load().isEmpty(), "a new folder has outfits");
		Outfit first = store.add("Winter", look("builtin:neon", "beanie", "round_glasses"));
		Outfit second = store.add("PvP", Look.NOTHING);
		OutfitStore fresh = new OutfitStore(dir);
		check(names(fresh).equals(List.of("Winter", "PvP")), "saved outfits are not read back");
		check(fresh.load().get(0).look().equals(look("builtin:neon", "beanie", "round_glasses")), "the look changed on the way through the file");

		check(store.rename(first.id(), "Schnee") && names(fresh).equals(List.of("Schnee", "PvP")), "renaming did nothing");
		check(!store.rename("gibt-es-nicht", "x"), "renamed an outfit that does not exist");
		check(store.overwrite(second.id(), look("custom", "snapback")) && fresh.load().get(1).look().hats().equals(List.of("snapback")),
			"overwriting did nothing");
		check(OutfitStore.clean("  Ein viel zu langer Name für ein Outfit ").length() <= OutfitStore.MAX_NAME && OutfitStore.clean("a\nb").indexOf('\n') < 0,
			"long or odd names are not cleaned");

		OutfitStore.Deleted deleted = store.delete(first.id());
		check(deleted != null && names(fresh).equals(List.of("PvP")), "deleting did nothing");
		store.restore(deleted);
		check(names(fresh).equals(List.of("Schnee", "PvP")), "undoing the delete does not bring it back to its place");

		// Felder, die eine neuere Fassung schreibt, bleiben stehen
		JsonObject root = JsonParser.parseString(Files.readString(store.file())).getAsJsonObject();
		root.addProperty("later", 7);
		root.getAsJsonArray("outfits").get(0).getAsJsonObject().addProperty("colour", "red");
		root.getAsJsonArray("outfits").get(0).getAsJsonObject().getAsJsonArray("hats").add("Neue Schreibweise!");
		Files.writeString(store.file(), root.toString());
		store.rename(first.id(), "Eis");
		JsonObject old = store.replace(first.id(), look -> Look.NOTHING);
		JsonObject after = JsonParser.parseString(Files.readString(store.file())).getAsJsonObject();
		check(after.get("later").getAsInt() == 7 && after.getAsJsonArray("outfits").get(0).getAsJsonObject().get("colour").getAsString().equals("red"),
			"unknown fields are lost: " + after);

		store.rename(first.id(), "Frost");
		check(store.revert(old) && names(fresh).equals(List.of("Frost", "PvP"))
			&& Files.readString(store.file()).contains("Neue Schreibweise!") && fresh.load().get(0).look().equals(look("builtin:neon", "beanie", "round_glasses")),
			"undoing an overwrite does not bring back exactly what was there");

		while (store.load().size() < OutfitStore.MAX) {
			store.add("Outfit", Look.NOTHING);
		}
		boolean full = false;
		try {
			store.add("Zu viel", Look.NOTHING);
		} catch (OutfitStore.FullException e) {
			full = true;
		}
		check(OutfitStore.MAX == 24 && full && store.load().size() == 24, "more than 24 outfits fit in");
		try (Stream<Path> files = Files.list(dir)) {
			List<String> left = files.map(file -> file.getFileName().toString()).filter(name -> !name.equals("outfits.json") && !name.equals("outfits.json.lock")).toList();
			check(left.isEmpty(), "leftover files: " + left);
		}
	}

	private static void testBroken() throws IOException {
		for (String broken : List.of("{\"outfits\":[{\"id\":", "[]", "", "\u0000\u0000")) {
			Path dir = temp();
			OutfitStore store = new OutfitStore(dir);
			Files.writeString(store.file(), broken);
			check(store.load().isEmpty(), "a broken file has outfits");
			store.add("Neu", look("", "beanie"));
			check(names(new OutfitStore(dir)).equals(List.of("Neu")), "nothing can be saved after a broken file");
			try (Stream<Path> files = Files.list(dir)) {
				List<Path> aside = files.filter(file -> file.getFileName().toString().startsWith("outfits.json.kaputt-")).toList();
				check(aside.size() == 1 && Files.readString(aside.get(0)).equals(broken), "the broken file was not put aside: " + aside);
			}
		}
	}

	/** Zwei Spiele mit derselben Datei, erst nacheinander, dann wirklich gleichzeitig. */
	private static void testTwoGames() throws IOException {
		Path dir = temp();
		OutfitStore one = new OutfitStore(dir);
		OutfitStore two = new OutfitStore(dir);
		check(one.load().isEmpty() && two.load().isEmpty(), "not empty");
		Outfit a = one.add("A", Look.NOTHING);
		Outfit b = two.add("B", Look.NOTHING);
		one.add("C", Look.NOTHING);
		check(names(two).equals(List.of("A", "B", "C")), "one game drops the outfits of the other: " + names(two));
		one.delete(a.id());
		two.rename(b.id(), "B2");
		check(names(one).equals(List.of("B2", "C")), "one game undoes the delete of the other: " + names(one));

		List<Throwable> errors = java.util.Collections.synchronizedList(new ArrayList<>());
		List<Thread> threads = new ArrayList<>();
		for (OutfitStore game : List.of(one, two)) {
			Thread thread = new Thread(() -> {
				for (int i = 0; i < 10; i++) {
					try {
						game.add("Zugleich", Look.NOTHING);
					} catch (IOException | RuntimeException e) {
						errors.add(e);
					}
				}
			});
			threads.add(thread);
			thread.start();
		}
		for (Thread thread : threads) {
			try {
				thread.join();
			} catch (InterruptedException e) {
				throw new AssertionError(e);
			}
		}
		check(errors.isEmpty() && one.load().size() == 22, "saving at the same time lost outfits: " + one.load().size() + " " + errors);
	}

	// ------------------------------------------------------------------ Anlegen

	private static void testWear(ClientGameTestContext context, ModuleManager modules) {
		HatsModule hats = modules.get(HatsModule.class);
		BeltsModule belts = modules.get(BeltsModule.class);
		WingsModule wings = modules.get(WingsModule.class);
		BuddyModule buddies = modules.get(BuddyModule.class);
		context.runOnClient(c -> {
			Look full = new Look("builtin:neon", List.of("beanie", "round_glasses"), List.of("scarf", "backpack"), "cloud_wings", "",
				List.of(new BuddyModule.Choice("drone_buddy", BuddyModule.Place.HEAD), new BuddyModule.Choice("jelly_buddy", BuddyModule.Place.HAND)), "Umpinke", "shoulder");
			Wearing.put(full, error -> check(false, error));
			check(Wearing.now().equals(full), "wearing a look gives another one: " + Wearing.now());
			Outfit saved = add();
			check(Outfits.active() != null && Outfits.active().id().equals(saved.id()) && Outfits.changes().none(), "a new outfit is not the active one");

			// ändern: die Leiste merkt es; ein anderes Outfit und zurück bringt alles wieder, auch die Plätze der Buddys
			hats.takeOff("beanie");
			check(Outfits.changes().things() == 1 && Outfits.changes().kind().equals("hat"), "one changed hat reads " + Outfits.changes());
			buddies.putOn("drone_buddy", BuddyModule.Place.FOLLOW);
			check(Outfits.changes().things() == 2, "a moved buddy is no change: " + Outfits.changes());
			Outfits.Before before = Outfits.before();
			Wearing.put(Look.NOTHING, error -> check(false, error));
			check(HatsModule.sharedHats().isEmpty() && WingsModule.sharedWings() == null && BuddyModule.ownAll().isEmpty() && MiniMeModule.instance().place() == MiniMeModule.Place.NONE,
				"something is left after taking everything off");
			Outfits.wear(saved, error -> check(false, error));
			check(Wearing.now().equals(full) && hats.selectedIds().containsAll(List.of("beanie", "round_glasses")), "the outfit came back differently: " + Wearing.now());
			Outfits.restore(before, error -> check(false, error));
			check(buddies.choices().contains(new BuddyModule.Choice("drone_buddy", BuddyModule.Place.FOLLOW)) && !hats.selectedIds().contains("beanie"),
				"undo does not bring back the unsaved look");
		});

		// fehlende Teile: eins gibt es nicht (mehr), zwei sind gesperrt – der Rest wird angelegt, nichts wird frei
		context.runOnClient(c -> {
			Wearing.put(Look.NOTHING, error -> check(false, error));
			Look partly = new Look("", List.of("wizard", "beanie", "kabuto"), List.of("katana"), "void_wings", "", List.of(), "", "");
			Outfit outfit = add("Lücken", partly);
			Wearing.Split split = Outfits.wear(outfit, error -> check(false, error));
			check(split.missing().size() == 4 && split.available().hats().equals(List.of("beanie")), "missing parts read wrong: " + split);
			check(hats.selectedIds().equals(List.of("beanie")) && belts.selectedIds().isEmpty() && wings.selectedId().isEmpty(), "missing parts are chosen anyway");
			check(HatsModule.sharedHats().equals(List.of("beanie")) && BeltsModule.sharedBelt() == null && WingsModule.sharedWings() == null,
				"a locked part is shared");
			check(!Rewards.has("japan_kabuto") && !Rewards.has("mystery_void_wings"), "wearing an outfit unlocked something");
			check(Outfits.changes().none(), "missing parts count as a change: " + Outfits.changes());
			// die Datei behält die Lücken: Nach dem Freischalten gehören sie wieder dazu
			check(Outfits.get(outfit.id()).look().hats().contains("kabuto"), "wearing an outfit removed the missing parts from it");
			Wearing.put(Look.NOTHING, error -> check(false, error));
		});
	}

	private static Outfit add(String name, Look look) {
		try {
			Outfit added = new OutfitStore(Outfits.dir()).add(name, look);
			Outfits.reload();
			return added;
		} catch (IOException e) {
			throw new UncheckedIOException(e);
		}
	}

	private static void overwrite(Outfit outfit) {
		try {
			check(Outfits.overwrite(outfit.id()) != null, "the outfit to overwrite is gone");
		} catch (IOException e) {
			throw new UncheckedIOException(e);
		}
	}

	/** Was gerade fehlt (offline, noch nicht freigeschaltet, noch nicht geladen), darf durch Speichern, Wechseln und „Zurück“ nie verloren gehen. */
	private static void testNothingLost(ClientGameTestContext context, ModuleManager modules, TestCapeServer server) {
		HatsModule hats = modules.get(HatsModule.class);
		BeltsModule belts = modules.get(BeltsModule.class);
		WingsModule wings = modules.get(WingsModule.class);
		BuddyModule buddies = modules.get(BuddyModule.class);

		// Speichern behält Fehlendes, solange sein Platz frei ist
		BuddyModule.Choice dragon = new BuddyModule.Choice("dragon_buddy", BuddyModule.Place.HAND);
		Outfit gaps = context.computeOnClient(c -> {
			Wearing.put(Look.NOTHING, error -> check(false, error));
			Outfit outfit = add("Fehlt gerade", new Look("official:salami_enso", List.of("kabuto"), List.of("katana"), "void_wings", "", List.of(dragon), "", ""));
			Outfits.wear(outfit, error -> check(false, error));
			hats.putOn(HatCatalog.get("round_glasses"));
			belts.putOn(BeltCatalog.get("scarf"));
			overwrite(outfit);
			Look saved = Outfits.get(outfit.id()).look();
			if (!saved.hats().containsAll(List.of("kabuto", "round_glasses")) || !saved.belts().containsAll(List.of("katana", "scarf")) || !saved.wings().equals("void_wings")
				|| !saved.cape().equals("official:salami_enso") || !saved.buddies().contains(dragon)) {
				lost("saving drops what is missing right now: " + saved);
			}
			check(Outfits.changes().none(), "something reads as changed right after saving: " + Outfits.changes());
			return outfit;
		});
		context.runOnClient(c -> {
			hats.putOn(HatCatalog.get("beanie"));
			wings.choose("cloud_wings");
			overwrite(gaps);
			Look saved = Outfits.get(gaps.id()).look();
			check(!saved.hats().contains("kabuto") && saved.hats().contains("beanie") && saved.wings().equals("cloud_wings"), "a missing part stays although its place is taken: " + saved);
		});

		// „Zurück“ holt auch Gewähltes, das noch nicht freigeschaltet ist
		context.runOnClient(c -> {
			hats.select(List.of("kabuto", "round_glasses"));
			belts.select(List.of("katana"));
			wings.choose("void_wings");
			buddies.select(List.of(dragon));
			for (boolean all : new boolean[] {true, false}) {
				Outfits.Before before = Outfits.before();
				if (all) {
					Wearing.put(Look.NOTHING, error -> check(false, error));
				} else {
					Outfits.wear(gaps, error -> check(false, error));
				}
				Outfits.restore(before, error -> check(false, error));
				if (!hats.selectedIds().equals(List.of("kabuto", "round_glasses")) || !belts.selectedIds().equals(List.of("katana"))
					|| !wings.selectedId().equals("void_wings") || !buddies.choices().equals(List.of(dragon))) {
					lost("undo loses chosen parts that are not unlocked yet: " + hats.selectedIds() + belts.selectedIds() + wings.selectedId() + buddies.choices());
				}
			}
			check(HatsModule.sharedHats().equals(List.of("round_glasses")) && WingsModule.sharedWings() == null, "undo unlocks something");
			Wearing.put(Look.NOTHING, error -> check(false, error));
		});

		// ein noch ladendes Cape überholt keine spätere Wahl
		context.runOnClient(c -> OfficialCapes.refreshSoon());
		context.waitFor(c -> OfficialCapes.get("monster_zockerbs") != null, 400);
		server.holdPictures();
		context.runOnClient(c -> {
			check(Wearing.cape().isEmpty(), "a cape is still worn");
			Wearing.cape("official:monster_zockerbs", error -> check(false, error), () -> {});
			Wearing.put(look("", "beanie"), error -> check(false, error));
		});
		server.sendPictures();
		context.waitFor(c -> !CapeLibrary.ownCapes(Outfits.dir()).isEmpty(), 200);
		context.waitTicks(2);
		String cape = context.computeOnClient(c -> {
			Wearing.refresh();
			return Wearing.cape();
		});
		if (!cape.isEmpty()) {
			lost("a cape that was still loading replaces a later choice: " + cape);
		}

		// das angelegte Outfit gilt je Spielordner: Ein anderes Spiel mit derselben Datei ändert es nicht
		context.runOnClient(c -> {
			Outfits.wear(gaps, error -> check(false, error));
			add("Anderes Profil", new Look("", List.of("snapback"), List.of(), "", "umpinke_deepdark", List.of(), "", ""));
		});
		sleep(1_100);
		Outfit active = context.computeOnClient(c -> Outfits.active());
		if (active == null || !active.id().equals(gaps.id())) {
			lost("another game folder changes which outfit is worn here: " + active);
		}

		// ein Lesefehler leert die Liste nicht
		int count = context.computeOnClient(c -> Outfits.all().size());
		Path file = new OutfitStore(Outfits.dir()).file();
		try {
			String good = Files.readString(file);
			Files.writeString(file, "{\"outfits\":[");
			sleep(1_100);
			if (context.computeOnClient(c -> Outfits.all().size()) != count) {
				lost("a file that cannot be read empties the list");
			}
			Files.writeString(file, good);
			sleep(1_100);
			check(context.computeOnClient(c -> Outfits.all().size()) == count, "the list does not come back");
		} catch (IOException e) {
			throw new UncheckedIOException(e);
		}
		context.runOnClient(c -> Wearing.put(Look.NOTHING, error -> check(false, error)));
	}

	private static double @Nullable [] point(ClientGameTestContext context, String what) {
		return context.computeOnClient(c -> screen(c).pointOf(what));
	}

	/** Dasselbe über die Bedienung: Anprobe auf den Plätzen, „Zurück“ beim Speichern, Suche und Filter. */
	private static void testMenuLosesNothing(ClientGameTestContext context, ModuleManager modules) {
		HatsModule hats = modules.get(HatsModule.class);
		WingsModule wings = modules.get(WingsModule.class);
		BuddyModule buddies = modules.get(BuddyModule.class);

		// Klick auf den Platz eines nur anprobierten Hutes beendet nur die Anprobe
		context.runOnClient(c -> hats.select(List.of("beanie")));
		context.setScreen(() -> new CosmeticsScreen(null, CosmeticsScreen.Tab.HATS));
		context.waitTicks(3);
		click(context, "filter:locked");
		click(context, "hat:kabuto");
		check("hat:kabuto".equals(context.computeOnClient(c -> MenuFigure.tried())), "a locked hat is not tried on");
		click(context, "slot:head");
		context.waitTicks(2);
		if (!hats.selectedIds().equals(List.of("beanie"))) {
			lost("clicking the place of a hat that is only tried on takes off the real one");
		}
		check(context.computeOnClient(c -> MenuFigure.tried()) == null, "clicking its place does not end trying on");
		context.runOnClient(c -> hats.select(List.of("beanie")));
		click(context, "slot:head");
		check(hats.selectedIds().isEmpty(), "clicking the place of a worn hat does not take it off");

		// der Filter eines Bereichs übersteht eine Suche
		int cards = screen(context).cards();
		context.getInput().typeChars("snap");
		context.waitTicks(2);
		check(point(context, "hat:snapback") != null, "the search does not look at everything");
		context.getInput().pressKey(InputConstants.KEY_ESCAPE);
		context.waitTicks(2);
		if (screen(context).cards() != cards) {
			lost("a search changes the filter for good");
		}
		click(context, "filter:all");

		// Enter in der Suche nimmt den ersten Treffer, nicht die Karte unter der Maus
		context.runOnClient(c -> wings.choose(null));
		context.getInput().typeChars("wings");
		context.waitTicks(2);
		hover(context, "wings:shadow_wings");
		context.getInput().pressKey(InputConstants.KEY_RETURN);
		context.waitTicks(1);
		if (!wings.selectedId().equals("cloud_wings")) {
			lost("Enter in the search takes “" + wings.selectedId() + "” instead of the first hit");
		}
		context.getInput().pressKey(InputConstants.KEY_ESCAPE);
		context.waitTicks(1);

		// „Zurück“ nach „Alles ablegen“: Das Raster macht den Zeilen der Buddys wieder Platz
		context.runOnClient(c -> buddies.select(List.of(new BuddyModule.Choice("drone_buddy", BuddyModule.Place.HEAD))));
		click(context, "tile:buddies");
		context.waitTicks(2);
		int bottom = screen(context).gridBottom();
		click(context, "slot:all");
		context.waitTicks(2);
		check(screen(context).gridBottom() > bottom, "without a buddy the grid gets no taller");
		check(buddies.choices().isEmpty(), "“Take everything off” leaves a buddy");
		click(context, "undo");
		context.waitTicks(2);
		check(point(context, "buddy1:head") != null, "undo does not bring the buddy back");
		if (screen(context).gridBottom() != bottom) {
			lost("after undo the grid lies on the rows of the buddies");
		}

		// einen Buddy umsetzen behält einen gewählten, der noch nicht freigeschaltet ist
		context.runOnClient(c -> buddies.select(List.of(new BuddyModule.Choice("dragon_buddy", BuddyModule.Place.HAND),
			new BuddyModule.Choice("drone_buddy", BuddyModule.Place.HEAD))));
		context.waitTicks(2);
		click(context, "buddy1:hand");
		if (!buddies.choices().equals(List.of(new BuddyModule.Choice("dragon_buddy", BuddyModule.Place.HEAD),
			new BuddyModule.Choice("drone_buddy", BuddyModule.Place.HAND)))) {
			lost("moving a buddy drops one that is chosen but not unlocked yet: " + buddies.choices());
		}

		// Überschreiben lässt sich zurücknehmen
		Outfit saved = context.computeOnClient(c -> {
			Wearing.put(look("", "beanie"), error -> check(false, error));
			return add();
		});
		context.runOnClient(c -> Wearing.put(look("", "snapback"), error -> check(false, error)));
		click(context, "tile:outfits");
		click(context, "dots:outfit:" + saved.id());
		click(context, "menu:overwrite");
		check(context.computeOnClient(c -> Outfits.get(saved.id()).look().hats()).equals(List.of("snapback")), "overwriting did nothing");
		if (point(context, "undo") == null) {
			lost("overwriting an outfit cannot be undone");
		} else {
			click(context, "undo");
			check(context.computeOnClient(c -> Outfits.get(saved.id()).look().hats()).equals(List.of("beanie")), "undo does not bring back what was overwritten");
			check(hats.selectedIds().equals(List.of("snapback")), "undoing the save changes what is worn");
		}
		context.setScreen(() -> null);
	}

	/** Beim Halten in die Suche geklickt: Die Taste gilt danach trotzdem als losgelassen, noch einmal drücken schließt. */
	private static void testReleasedWhileSearching(ClientGameTestContext context) {
		openWithKey(context);
		click(context, "search");
		sleep(250);
		context.getInput().releaseKey(options -> SalamiClient.get().emoteKey());
		context.waitTicks(1);
		check(context.computeOnClient(c -> c.screen) instanceof EmoteWheelScreen, "releasing the key while searching closes the menu");
		context.getInput().setCursorPos(5, 5);
		context.waitTicks(1);
		context.getInput().pressMouse(InputConstants.MOUSE_BUTTON_LEFT);
		context.waitTicks(1);
		context.getInput().pressKey(options -> SalamiClient.get().emoteKey());
		context.waitTicks(1);
		check(context.computeOnClient(c -> c.screen) == null, "the key does not close the menu after a search");
	}

	private static Outfit add() {
		try {
			return Outfits.add();
		} catch (IOException e) {
			throw new UncheckedIOException(e);
		}
	}

	/** Anprobieren sieht nur die Figur: nichts davon wird gewählt oder geteilt, auch wenn das Menü plötzlich zugeht. */
	private static void testTryOn(ClientGameTestContext context, ModuleManager modules) {
		HatsModule hats = modules.get(HatsModule.class);
		context.runOnClient(c -> hats.choose(null));
		for (CosmeticsScreen.Tab tab : List.of(CosmeticsScreen.Tab.HATS, CosmeticsScreen.Tab.OUTFITS)) {
			Screen screen = context.computeOnClient(c -> new CosmeticsScreen(null, tab));
			context.setScreen(() -> screen);
			context.waitTicks(3);
			String key = tab == CosmeticsScreen.Tab.HATS ? "hat:kabuto" : "outfit:" + context.computeOnClient(c -> Outfits.all().get(0).id());
			if (tab == CosmeticsScreen.Tab.HATS) {
				click(context, "filter:locked");
			}
			hover(context, key);
			context.waitFor(c -> key.equals(MenuFigure.tried()), 40);
			check(HatsModule.sharedHats().isEmpty() && hats.selectedIds().isEmpty() && context.computeOnClient(c -> HatsModule.hatsOf(c.player.getId())).isEmpty(),
				"trying on " + key + " is seen by others");
			if (tab == CosmeticsScreen.Tab.HATS) {
				click(context, key);
				context.waitTicks(2);
				check(hats.selectedIds().isEmpty() && key.equals(context.computeOnClient(c -> MenuFigure.tried())), "clicking a locked hat chose it");
			}
			context.setScreen(() -> null);
			context.waitTicks(2);
			check(context.computeOnClient(c -> MenuFigure.tried()) == null && HatsModule.sharedHats().isEmpty(), "something tried on stays after closing");
		}
	}

	// ------------------------------------------------------------------ Bedienung

	private static CosmeticsScreen screen(ClientGameTestContext context) {
		return context.computeOnClient(c -> (CosmeticsScreen) c.screen);
	}

	private static void hover(ClientGameTestContext context, String what) {
		context.runOnClient(c -> {
			if (c.screen instanceof CosmeticsScreen cosmetics) {
				cosmetics.reveal(what.substring(what.startsWith("dots:") || what.startsWith("heart:") ? what.indexOf(':') + 1 : 0));
			}
		});
		double[] at = context.computeOnClient(c -> {
			double[] point = c.screen instanceof CosmeticsScreen cosmetics ? cosmetics.pointOf(what) : ((EmoteWheelScreen) c.screen).pointOf(what);
			check(point != null, what + " is not to be seen");
			double scale = c.getWindow().getGuiScale();
			return new double[] {point[0] * scale, point[1] * scale};
		});
		context.getInput().setCursorPos(at[0], at[1]);
		context.waitTicks(2);
	}

	private static void click(ClientGameTestContext context, String what) {
		hover(context, what);
		context.getInput().pressMouse(InputConstants.MOUSE_BUTTON_LEFT);
		context.waitTicks(1);
	}

	private static void testMenu(ClientGameTestContext context) {
		context.runOnClient(c -> Wearing.put(look("", "beanie"), error -> check(false, error)));
		int before = context.computeOnClient(c -> Outfits.all().size());
		context.setScreen(() -> new CosmeticsScreen(null, CosmeticsScreen.Tab.OUTFITS));
		context.waitTicks(3);
		check(screen(context).cards() == before, "not every outfit has a card");

		// neu, gleich mit offenem Namensfeld
		click(context, "new");
		check(context.computeOnClient(c -> Outfits.all().size()) == before + 1 && screen(context).isTyping(), "“New outfit” does not add one with an open name field");
		context.getInput().typeChars("Mein neuer Lieblingslook");
		context.waitTicks(1);
		context.getInput().pressKey(InputConstants.KEY_RETURN);
		context.waitTicks(1);
		Outfit added = context.computeOnClient(c -> Outfits.all().getLast());
		check(added.name().equals("Mein neuer Liebl") && !screen(context).isTyping(), "typed name is " + added.name());

		// überschreiben über das Menü der Karte
		context.runOnClient(c -> HatsModule.instance().choose("snapback"));
		String card = "outfit:" + added.id();
		click(context, "dots:" + card);
		click(context, "menu:overwrite");
		check(context.computeOnClient(c -> Outfits.get(added.id()).look().hats()).equals(List.of("snapback")), "overwriting from the menu did nothing");

		// löschen fragt nach und lässt sich zurücknehmen
		click(context, "dots:" + card);
		click(context, "menu:delete");
		check(context.computeOnClient(c -> Outfits.get(added.id())) != null, "one click on delete is enough");
		click(context, "menu:delete");
		check(context.computeOnClient(c -> Outfits.get(added.id())) == null, "the second click on delete does nothing");
		check(context.computeOnClient(c -> Outfits.active()) == null, "a deleted outfit is still worn");
		click(context, "undo");
		check(context.computeOnClient(c -> Outfits.all().getLast().id()).equals(added.id()), "undo does not bring the outfit back");
		check(context.computeOnClient(c -> Outfits.active() != null && Outfits.active().id().equals(added.id())), "an outfit brought back is not worn any more");

		// Klick zieht es an, Zufall gehört zu keinem Outfit
		context.runOnClient(c -> Wearing.put(Look.NOTHING, error -> check(false, error)));
		click(context, card);
		check(HatsModule.sharedHats().equals(List.of("snapback")), "clicking an outfit does not put it on");
		click(context, "random");
		check(context.computeOnClient(c -> Outfits.active()) == null, "a random look overwrites an outfit when saving");
		check(context.computeOnClient(c -> Outfits.get(added.id()).look().hats()).equals(List.of("snapback")), "a random look changed an outfit");

		// Suche: ein Buchstabe reicht, sie geht über alles, Esc führt zurück und nicht hinaus
		click(context, "tile:hats");
		context.getInput().typeChars("snap");
		context.waitTicks(2);
		check(screen(context).isTyping() && context.computeOnClient(c -> screen(c).pointOf("hat:snapback")) != null, "typing does not search");
		context.getInput().pressKey(InputConstants.KEY_ESCAPE);
		context.waitTicks(1);
		check(context.computeOnClient(c -> c.screen) instanceof CosmeticsScreen && !screen(context).isTyping(), "Esc leaves the wardrobe instead of the search");

		// Favorit über das Herz, dann nur Favoriten
		click(context, "heart:hat:snapback");
		check(context.computeOnClient(c -> Favorites.list("cosmeticFavorites")).contains("hat:snapback"), "the heart does nothing");
		click(context, "filter:favorites");
		check(context.computeOnClient(c -> screen(c).pointOf("hat:snapback")) != null, "the favourite is not listed");
		context.runOnClient(c -> Favorites.toggle("cosmeticFavorites", "hat:snapback"));
		click(context, "filter:all");

		// Tastatur: Pfeile und Enter
		context.runOnClient(c -> HatsModule.instance().choose(null));
		context.getInput().setCursorPos(1, 1);
		context.waitTicks(2);
		context.getInput().pressKey(InputConstants.KEY_RIGHT);
		context.waitTicks(1);
		context.getInput().pressKey(InputConstants.KEY_RETURN);
		context.waitTicks(1);
		check(HatsModule.sharedHats().size() == 1, "arrow keys and Enter do not put anything on");

		// zweiter Buddy: Platz tauschen in der Zeile
		context.runOnClient(c -> BuddyModule.instance().select(List.of(new BuddyModule.Choice("drone_buddy", BuddyModule.Place.HEAD),
			new BuddyModule.Choice("jelly_buddy", BuddyModule.Place.HAND))));
		click(context, "tile:buddies");
		context.waitTicks(2);
		click(context, "buddy2:head");
		check(context.computeOnClient(c -> BuddyModule.instance().choices()).equals(List.of(new BuddyModule.Choice("drone_buddy", BuddyModule.Place.HAND),
			new BuddyModule.Choice("jelly_buddy", BuddyModule.Place.HEAD))), "a taken place does not swap: " + context.computeOnClient(c -> BuddyModule.instance().choices()));
		context.setScreen(() -> null);
	}

	private static CosmeticsScreen screen(net.minecraft.client.Minecraft c) {
		return (CosmeticsScreen) c.screen;
	}

	/** Kein Name läuft über: Alle Bereiche in beiden Sprachen und das kleine Fenster lassen sich öffnen (Bilder macht der Test „Wardrobe“). */
	private static void testLongNames(ClientGameTestContext context) {
		context.runOnClient(c -> {
			for (Outfit outfit : Outfits.all()) {
				check(outfit.name().codePointCount(0, outfit.name().length()) <= OutfitStore.MAX_NAME, "too long: " + outfit.name());
			}
		});
		for (CosmeticsScreen.Tab tab : CosmeticsScreen.Tab.values()) {
			context.setScreen(() -> new CosmeticsScreen(null, tab));
			context.waitTicks(3);
		}
		context.setScreen(() -> null);
	}

	// ------------------------------------------------------------------ Emotes

	private static List<String> wheel(ClientGameTestContext context) {
		return context.computeOnClient(c -> EmoteWheel.slots().stream().map(emote -> emote == null ? "" : emote.id()).toList());
	}

	/** Belegung: Die alte Liste gilt weiter, ein Emote liegt nur auf einer Taste, Plätze tauschen. */
	private static void testEmoteKeys(ClientGameTestContext context, ModuleManager modules) {
		context.runOnClient(c -> {
			modules.setEnabled(modules.get(EmotesModule.class), true);
			EmoteCatalog.clearRemote();
			Favorites.set("emoteWheel", List.of());
			List<String> first = EmoteCatalog.all().stream().filter(emote -> Rewards.has(emote.reward())).limit(8).map(Emote::id).toList();
			check(EmoteWheel.slots().stream().map(Emote::id).toList().equals(first), "nothing chosen yet: the keys are not the first eight emotes");
			Favorites.set("emoteWheel", List.of("bow", "wave", "dance")); // so sah die Liste des Rads aus
			check(EmoteWheel.slots().get(0).id().equals("bow") && EmoteWheel.slots().get(2).id().equals("dance") && EmoteWheel.slots().get(3) == null,
				"the emotes chosen for the wheel are lost");
			EmoteWheel.set(4, EmoteCatalog.get("cheer"));
			EmoteWheel.set(4, EmoteCatalog.get("bow"));
		});
		check(wheel(context).equals(List.of("cheer", "wave", "dance", "", "bow", "", "", "")), "assigning does not swap: " + wheel(context));
		context.runOnClient(c -> {
			EmoteWheel.set(0, null);
			EmoteWheel.swap(1, 7);
		});
		check(wheel(context).equals(List.of("", "", "dance", "", "bow", "", "", "wave")), "clearing or swapping is wrong: " + wheel(context));
	}

	private static void playing(ClientGameTestContext context, String id, String message) {
		Emote emote = context.computeOnClient(c -> Emotes.current());
		check(id == null ? emote == null : emote != null && emote.id().equals(id), message + " (" + (emote == null ? "nothing" : emote.id()) + ")");
		context.runOnClient(c -> Emotes.clear());
	}

	private static void openWithKey(ClientGameTestContext context) {
		context.setScreen(() -> null);
		context.getInput().setCursorPos(5, 5);
		context.waitTicks(2);
		context.getInput().holdKey(options -> SalamiClient.get().emoteKey());
		context.waitFor(c -> c.screen instanceof EmoteWheelScreen, 20);
		context.waitTicks(2);
	}

	private static void testEmoteMenu(ClientGameTestContext context) {
		context.runOnClient(c -> Favorites.set("emoteWheel", List.of("bow", "wave", "dance")));

		// kurz getippt: bleibt offen
		openWithKey(context);
		context.getInput().releaseKey(options -> SalamiClient.get().emoteKey());
		context.waitTicks(2);
		check(context.computeOnClient(c -> c.screen) instanceof EmoteWheelScreen, "a short tap closes the emote menu");
		check(context.computeOnClient(c -> ((EmoteWheelScreen) c.screen).cards()) == context.computeOnClient(c -> EmoteCatalog.all().size()),
			"not every emote is on the page");

		// 1–8 spielen immer die Schnellwahl, auch wenn die Maus auf etwas anderem steht
		hover(context, "clap");
		context.getInput().pressKey(InputConstants.KEY_2);
		context.waitTicks(1);
		check(context.computeOnClient(c -> c.screen) == null, "playing does not close the menu");
		playing(context, "wave", "key 2 does not play its emote");
		check(wheel(context).subList(0, 3).equals(List.of("bow", "wave", "dance")), "key 2 changed the keys");

		// Umschalt + 4 belegt
		context.setScreen(() -> new EmoteWheelScreen(SalamiClient.get().emoteKey()));
		hover(context, "clap");
		context.getInput().holdShift();
		context.getInput().pressKey(InputConstants.KEY_4);
		context.getInput().releaseShift();
		context.waitTicks(1);
		check(wheel(context).get(3).equals("clap") && context.computeOnClient(c -> c.screen) instanceof EmoteWheelScreen, "Shift+4 does not assign: " + wheel(context));
		playing(context, null, "Shift+4 plays something");

		// Ziehen: aus dem Raster auf einen Platz, dann zwei Plätze tauschen, Rechtsklick leert
		drag(context, "salute", "slot:5");
		check(wheel(context).get(5).equals("salute"), "dragging an emote to a key does nothing: " + wheel(context));
		drag(context, "slot:5", "slot:0");
		check(wheel(context).get(0).equals("salute") && wheel(context).get(5).equals("bow"), "dragging between keys does not swap: " + wheel(context));
		playing(context, null, "dragging plays something");
		hover(context, "slot:5");
		context.getInput().pressMouse(InputConstants.MOUSE_BUTTON_RIGHT);
		context.waitTicks(1);
		check(wheel(context).get(5).isEmpty(), "a right click does not clear the key");

		// Gesperrtes: ein Klick spielt nicht und lässt das Menü offen
		click(context, "merry_christmas");
		check(context.computeOnClient(c -> c.screen) instanceof EmoteWheelScreen, "clicking a locked emote closes the menu");
		playing(context, null, "a locked emote plays");
		drag(context, "merry_christmas", "slot:6");
		check(wheel(context).get(6).isEmpty(), "a locked emote can be put on a key");
		click(context, "clap");
		playing(context, "clap", "a click does not play");

		// halten, zeigen, loslassen
		openWithKey(context);
		hover(context, "dance");
		sleep(250);
		context.getInput().releaseKey(options -> SalamiClient.get().emoteKey());
		context.waitTicks(1);
		check(context.computeOnClient(c -> c.screen) == null, "holding and releasing on an emote keeps the menu open");
		playing(context, "dance", "holding and releasing does not play");

		// Maus nicht bewegt: loslassen spielt nichts, auch wenn zufällig ein Emote darunter liegt
		context.setScreen(() -> new EmoteWheelScreen(SalamiClient.get().emoteKey()));
		hover(context, "wave");
		context.setScreen(() -> null);
		context.waitTicks(1);
		context.getInput().holdKey(options -> SalamiClient.get().emoteKey());
		context.waitFor(c -> c.screen instanceof EmoteWheelScreen, 20);
		sleep(250);
		context.waitTicks(2);
		context.getInput().releaseKey(options -> SalamiClient.get().emoteKey());
		context.waitTicks(1);
		playing(context, null, "releasing without moving the mouse plays");
		context.setScreen(() -> null);
	}

	private static void drag(ClientGameTestContext context, String from, String to) {
		hover(context, from);
		context.getInput().holdMouse(InputConstants.MOUSE_BUTTON_LEFT);
		context.waitTicks(1);
		hover(context, to);
		context.getInput().releaseMouse(InputConstants.MOUSE_BUTTON_LEFT);
		context.waitTicks(1);
	}

	/** Mehr Emotes, als auf die Seite passen: Sie bleiben auf einer Seite, das Raster rollt. */
	private static void testManyEmotes(ClientGameTestContext context) {
		for (int count : new int[] {46, 47, 48, 49, 60}) {
			StringBuilder json = new StringBuilder("{\"version\":\"viele" + count + "\",\"emotes\":[");
			for (int i = 0; i < count; i++) {
				json.append(i == 0 ? "" : ",").append("{\"id\":\"viele_").append(i).append("\",\"names\":{\"en_us\":\"Emote number ").append(i)
					.append("\"},\"duration\":1,\"tracks\":{\"head\":{\"keys\":[{\"t\":0,\"rot\":[0,0,0]}]}}}");
			}
			JsonObject catalog = JsonParser.parseString(json + "]}").getAsJsonObject();
			context.runOnClient(c -> EmoteCatalog.applyRemote(catalog));
			context.setScreen(() -> new EmoteWheelScreen(SalamiClient.get().emoteKey()));
			context.waitTicks(3);
			EmoteWheelScreen menu = context.computeOnClient(c -> (EmoteWheelScreen) c.screen);
			check(menu.cards() == count && menu.scrolls() == count > 48, count + " emotes: " + menu.cards() + " cards, scrolls: " + menu.scrolls());
			check(context.computeOnClient(c -> menu.pointOf("random")) != null == (count % 8 != 0) || count > 48, count + " emotes: random is in the wrong place");
			if (count > 48) {
				hover(context, "viele_0");
				for (int i = 0; i < 12; i++) {
					context.getInput().scroll(-1);
				}
				context.waitTicks(10);
				check(context.computeOnClient(c -> menu.pointOf("viele_" + (count - 1))) != null, count + " emotes: the last one cannot be reached");
			}
			context.takeScreenshot("outfits-emotes-" + count);
			context.setScreen(() -> null);
		}
		context.runOnClient(c -> EmoteCatalog.clearRemote());
	}

	/** Das Emote-Menü auf einer Maustaste: Drücken und Loslassen verhalten sich wie bei einer Taste. */
	private static void testMouseKey(ClientGameTestContext context) {
		InputConstants.Key button = InputConstants.Type.MOUSE.getOrCreate(InputConstants.MOUSE_BUTTON_MIDDLE);
		context.runOnClient(c -> {
			SalamiClient.get().emoteKey().setKey(button);
			net.minecraft.client.KeyMapping.resetMapping();
		});
		try {
			openWithKey(context); // drückt die belegte Maustaste in der Welt
			hover(context, "clap");
			sleep(250);
			context.getInput().releaseKey(options -> SalamiClient.get().emoteKey());
			context.waitTicks(1);
			playing(context, "clap", "releasing the mouse button does not play");
		} finally {
			context.runOnClient(c -> {
				SalamiClient.get().emoteKey().setKey(SalamiClient.get().emoteKey().getDefaultKey());
				net.minecraft.client.KeyMapping.resetMapping();
			});
			context.setScreen(() -> null);
		}
	}

	private static void sleep(long millis) {
		try {
			Thread.sleep(millis);
		} catch (InterruptedException e) {
			Thread.currentThread().interrupt();
		}
	}

	private static void check(boolean condition, String message) {
		if (!condition) {
			throw new AssertionError("Outfits: " + message);
		}
	}
}
