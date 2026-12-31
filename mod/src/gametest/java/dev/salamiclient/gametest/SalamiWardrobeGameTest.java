package dev.salamiclient.gametest;

import com.mojang.blaze3d.platform.InputConstants;
import dev.salamiclient.capes.CapeLibrary;
import dev.salamiclient.capes.Rewards;
import dev.salamiclient.cosmetics.BeltCatalog;
import dev.salamiclient.cosmetics.Catalogs;
import dev.salamiclient.cosmetics.outfits.Look;
import dev.salamiclient.cosmetics.outfits.OutfitStore;
import dev.salamiclient.cosmetics.outfits.Outfits;
import dev.salamiclient.gui.EmoteWheelScreen;
import dev.salamiclient.gui.Favorites;
import dev.salamiclient.modules.visual.BuddyModule;
import dev.salamiclient.cosmetics.BuddyCatalog;
import dev.salamiclient.cosmetics.HatCatalog;
import dev.salamiclient.cosmetics.WingsCatalog;
import dev.salamiclient.emotes.EmoteCatalog;
import dev.salamiclient.SalamiClient;
import dev.salamiclient.gui.CosmeticsScreen;
import dev.salamiclient.gui.SalamiMenuScreen;
import dev.salamiclient.gui.figure.MenuFigure;
import net.fabricmc.fabric.api.client.gametest.v1.FabricClientGameTest;
import net.fabricmc.fabric.api.client.gametest.v1.context.ClientGameTestContext;
import net.fabricmc.fabric.api.client.gametest.v1.context.TestSingleplayerContext;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Bilder der Garderobe und des Emote-Menüs: jeder Bereich, Angelegtes, Anprobieren und die Fenstergrößen. Dazu dieselben
 * Situationen wie in den Entwürfen ({@code entwurf-…}), zum Danebenlegen. Nur auf Wunsch:
 * <pre>./gradlew :1.21.11:runClientGameTest -PsalamiTests=Wardrobe</pre>
 */
public final class SalamiWardrobeGameTest implements FabricClientGameTest {
	private static final String DIR = "salami.capes.dir";

	@Override
	public void runTest(ClientGameTestContext context) {
		String only = System.getProperty("salami.tests");
		if (only == null || !only.toLowerCase(Locale.ROOT).contains("wardrobe")) {
			return;
		}
		String oldDir = System.getProperty(DIR);
		try (TestSingleplayerContext world = context.worldBuilder().create(); TestCapeServer server = new TestCapeServer()) {
			GametestCompat.waitForChunksRender(world);
			world.getServer().runCommand("time set noon");
			int[] window = context.computeOnClient(c -> new int[] {c.getWindow().getScreenWidth(), c.getWindow().getScreenHeight()});
			int oldScale = context.computeOnClient(c -> c.options.guiScale().get());
			try {
				size(context, 1920, 1080, 3);
				language(context, "de_de");
				context.runOnClient(c -> MenuFigure.skinForTests("Umpinke"));
				Path dir = Files.createTempDirectory("salami-garderobe");
				System.setProperty(DIR, dir.toString());
				server.owns("xmas_snowglobe_buddy", "xmas_frost_wings", "xmas_santa_beanie", "salami_cap", "salami_sword", "salami_pal", "silvester_glasses", "xmas2026");
				context.runOnClient(c -> {
					Catalogs.refreshSoon("bundles");
					Catalogs.refreshSoon("shop");
					Catalogs.refreshSoon("capes");
					Catalogs.refreshSoon("shields");
					Rewards.refresh(true);
				});
				context.waitTicks(100);
				designs(context, dir);
				for (CosmeticsScreen.Tab tab : CosmeticsScreen.Tab.values()) {
					open(context, tab);
					context.takeScreenshot("garderobe-1-" + tab.name().toLowerCase(Locale.ROOT));
				}
				String hat = context.computeOnClient(c -> HatCatalog.all().stream().filter(h -> h.reward() == null).findFirst().orElseThrow().id());
				String belt = context.computeOnClient(c -> BeltCatalog.all().stream().filter(b -> b.reward() == null).findFirst().map(b -> b.id()).orElse(null));
				String wings = context.computeOnClient(c -> WingsCatalog.all().stream().filter(w -> w.reward() == null).findFirst().map(w -> w.id()).orElse(null));
				String buddy = context.computeOnClient(c -> BuddyCatalog.all().stream().filter(b -> b.reward() == null).findFirst().orElseThrow().id());
				open(context, CosmeticsScreen.Tab.HATS);
				pick(context, "hat:" + hat);
				if (belt != null) {
					pick(context, "belt:" + belt);
				}
				if (wings != null) {
					pick(context, "wings:" + wings);
				}
				pick(context, "buddy:" + buddy);
				context.waitTicks(30);
				context.takeScreenshot("garderobe-2-angelegt");
				String locked = context.computeOnClient(c -> HatCatalog.all().stream().filter(h -> h.reward() != null).findFirst().map(h -> h.id()).orElse(null));
				if (locked != null) {
					pick(context, "hat:" + locked);
					context.waitTicks(10);
					context.takeScreenshot("garderobe-3-anprobe");
				}
				open(context, CosmeticsScreen.Tab.EMOTES);
				for (int i = 0; i < 3; i++) {
					int index = i * 3;
					String emote = context.computeOnClient(c -> EmoteCatalog.all().get(index).id());
					pick(context, "emote:" + emote);
					context.waitTicks(25);
					context.takeScreenshot("garderobe-4-emote-" + emote);
				}
				String costume = context.computeOnClient(c -> EmoteCatalog.all().stream().filter(e -> e.costume() != null).findFirst().map(e -> e.id()).orElse(null));
				if (costume != null) {
					pick(context, "emote:" + costume);
					context.waitTicks(40);
					context.takeScreenshot("garderobe-5-verwandlung");
				}
				context.setScreen(() -> new SalamiMenuScreen(SalamiClient.get().modules(), SalamiClient.get().config()));
				context.getInput().setCursorPos(0, 0);
				context.waitTicks(60);
				context.takeScreenshot("garderobe-8-menue");
				context.getInput().typeChars("ca");
				context.waitTicks(10);
				context.takeScreenshot("garderobe-8b-menue-suche");
				size(context, 1920, 1080, 2);
				open(context, CosmeticsScreen.Tab.HATS);
				context.takeScreenshot("garderobe-6-gui2");
				size(context, 854, 480, 2);
				open(context, CosmeticsScreen.Tab.HATS);
				context.takeScreenshot("garderobe-7-klein");
				for (int[] size : new int[][] {{1920, 1080, 1}, {1920, 1080, 4}, {854, 480, 1}, {2560, 1080, 3}}) {
					size(context, size[0], size[1], size[2]);
					String name = size[0] + "x" + size[1] + "-gui" + size[2];
					open(context, CosmeticsScreen.Tab.OUTFITS);
					context.takeScreenshot("garderobe-9-outfits-" + name);
					context.setScreen(() -> new EmoteWheelScreen(SalamiClient.get().emoteKey()));
					context.waitTicks(20);
					context.takeScreenshot("garderobe-9-emotes-" + name);
				}
			} finally {
				if (oldDir == null) {
					System.clearProperty(DIR);
				} else {
					System.setProperty(DIR, oldDir);
				}
				context.setScreen(() -> null);
				language(context, "en_us");
				context.runOnClient(c -> {
					MenuFigure.skinForTests(null);
					c.getWindow().setWindowed(window[0], window[1]);
					GametestCompat.guiScale(c, oldScale);
				});
			}
		} catch (IOException e) {
			throw new UncheckedIOException(e);
		}
	}

	// ------------------------------------------------------------------ Wie in den Entwürfen

	private static final Look WINTER = new Look("", List.of("beanie", "round_glasses"), List.of("scarf", "salami_sword"), "frost_wings", "",
		List.of(new BuddyModule.Choice("snowglobe_buddy", BuddyModule.Place.SHOULDER)), "", "");

	private static void designs(ClientGameTestContext context, Path dir) throws IOException {
		Path capes = Path.of(System.getProperty("salami.repoDir"), "server", "capes", "official-capes");
		List<String> own = new ArrayList<>();
		for (String[] cape : new String[][] {{"salami_galaxie", "Drachenauge"}, {"umpinke_deepdark", "Halbes Herz"}, {"salami_glitch", "Salami-Schädel"}}) {
			Path picture = Files.createTempDirectory("cape").resolve(cape[1] + ".png");
			Files.copy(capes.resolve(cape[0] + ".png"), picture);
			try {
				own.add(CapeLibrary.add(dir, picture).id());
			} catch (CapeLibrary.InvalidCapeException e) {
				throw new AssertionError(e);
			}
		}
		Look winter = new Look("own:" + own.get(0), WINTER.hats(), WINTER.belts(), WINTER.wings(), "", WINTER.buddies(), "", "");
		OutfitStore store = new OutfitStore(dir);
		String first = store.add("Winter", winter).id();
		store.add("PvP", new Look("builtin:neon", List.of("snapback", "shades"), List.of("backpack"), "", "", List.of(), "", ""));
		store.add("Schatten", new Look("", List.of("led_visor"), List.of("crystal_chain"), "shadow_wings", "", List.of(), "", ""));
		store.add("Salami", new Look("", List.of("salami_cap", "salami_mask"), List.of("salami_sword"), "", "",
			List.of(new BuddyModule.Choice("salami_pal", BuddyModule.Place.HAND)), "", ""));
		store.add("Musik", new Look("", List.of("headphones"), List.of("guitar"), "", "", List.of(), "", ""));
		store.add("Wolke", new Look("", List.of("neon_halo"), List.of(), "cloud_wings", "", List.of(new BuddyModule.Choice("jelly_buddy", BuddyModule.Place.HEAD)), "", ""));
		store.add("Weihnachten", new Look("", List.of("santa_beanie"), List.of("scarf"), "", "", List.of(), "", ""));
		context.runOnClient(c -> {
			Outfits.wear(Outfits.get(first), error -> SalamiClient.LOG.warn("Garderobe: {}", error));
			Favorites.set("cosmeticFavorites", List.of("hat:beanie", "hat:salami_cap", "hat:wolf_ears", "own:" + own.get(0), "buddy:drone_buddy"));
			Favorites.set("emoteWheel", List.of("wave", "cheer", "dance", "backflip", "guitar_solo", "salute", "chill", "clap"));
		});
		context.waitTicks(10);

		open(context, CosmeticsScreen.Tab.HATS);
		hover(context, "hat:ruby_crown");
		photo(context, "entwurf-1-garderobe");
		open(context, CosmeticsScreen.Tab.HATS);
		photo(context, "entwurf-1b-ohne-maus");
		open(context, CosmeticsScreen.Tab.OUTFITS);
		context.waitTicks(40);
		photo(context, "entwurf-2-outfits");
		String pvp = "outfit:" + context.computeOnClient(c -> Outfits.all().get(1).id());
		hover(context, "dots:" + pvp);
		context.getInput().pressMouse(InputConstants.MOUSE_BUTTON_LEFT);
		context.waitTicks(1);
		hover(context, "menu:rename");
		photo(context, "entwurf-2b-outfit-menue");
		context.getInput().pressMouse(InputConstants.MOUSE_BUTTON_LEFT);
		photo(context, "entwurf-2c-umbenennen");
		context.getInput().pressKey(InputConstants.KEY_ESCAPE);
		context.setScreen(() -> new EmoteWheelScreen(SalamiClient.get().emoteKey()));
		context.getInput().setCursorPos(0, 0);
		context.waitTicks(100);
		hover(context, "guitar_solo");
		context.waitTicks(20);
		photo(context, "entwurf-3-emotes");
		hover(context, "pushups");
		context.waitTicks(20);
		photo(context, "entwurf-3b-liegend-gesperrt");
		open(context, CosmeticsScreen.Tab.HATS);
		context.getInput().typeChars("sal");
		context.waitTicks(20);
		hover(context, "wings:salami_wings");
		photo(context, "entwurf-4-suche");
		open(context, CosmeticsScreen.Tab.CAPES);
		photo(context, "entwurf-5-capes");
		open(context, CosmeticsScreen.Tab.BUDDIES);
		pick(context, "buddyplace:head");
		pick(context, "buddy:salami_pal");
		photo(context, "entwurf-6-buddys");
		hover(context, "buddy2:hand");
		photo(context, "entwurf-6b-buddy-platz");
		open(context, CosmeticsScreen.Tab.EMOTES);
		context.waitTicks(40);
		photo(context, "entwurf-7-emotes-bereich");
		open(context, CosmeticsScreen.Tab.WINGS);
		hover(context, "filter:favorites");
		context.getInput().pressMouse(InputConstants.MOUSE_BUTTON_LEFT);
		photo(context, "entwurf-8-favoriten-leer");
		open(context, CosmeticsScreen.Tab.MINIME);
		photo(context, "entwurf-9-mini-me");
		pick(context, "buddy:none");
		pick(context, "none");
	}

	private static void photo(ClientGameTestContext context, String name) {
		context.waitTicks(15);
		context.takeScreenshot(name);
	}

	private static void hover(ClientGameTestContext context, String what) {
		context.runOnClient(c -> {
			if (c.screen instanceof CosmeticsScreen cosmetics) {
				cosmetics.reveal(what.substring(what.startsWith("dots:") || what.startsWith("heart:") ? what.indexOf(':') + 1 : 0));
			}
		});
		double[] at = context.computeOnClient(c -> {
			double[] point = c.screen instanceof CosmeticsScreen cosmetics ? cosmetics.pointOf(what) : ((EmoteWheelScreen) c.screen).pointOf(what);
			if (point == null) {
				throw new AssertionError("Wardrobe: " + what + " is not to be seen");
			}
			double scale = c.getWindow().getGuiScale();
			return new double[] {point[0] * scale, point[1] * scale};
		});
		context.getInput().setCursorPos(at[0], at[1]);
		context.waitTicks(2);
	}

	private static void open(ClientGameTestContext context, CosmeticsScreen.Tab tab) {
		context.setScreen(() -> new CosmeticsScreen(null, tab));
		context.getInput().setCursorPos(0, 0);
		context.waitTicks(60);
	}

	private static void pick(ClientGameTestContext context, String key) {
		context.runOnClient(c -> ((CosmeticsScreen) c.screen).pick(key));
		context.waitTicks(3);
	}

	private static void size(ClientGameTestContext context, int width, int height, int guiScale) {
		context.runOnClient(c -> {
			c.getWindow().setWindowed(width, height);
			GametestCompat.guiScale(c, guiScale);
		});
		context.waitTicks(10);
	}

	private static void language(ClientGameTestContext context, String code) {
		context.runOnClient(c -> {
			c.options.languageCode = code;
			c.getLanguageManager().setSelected(code);
			c.getLanguageManager().onResourceManagerReload(c.getResourceManager());
		});
	}
}
