package dev.salamiclient.gametest;

import dev.salamiclient.cosmetics.BeltCatalog;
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

import java.util.Locale;

/**
 * Bilder des Cosmetics-Fensters: jeder Reiter, Angelegtes, Anprobieren und die kleinen Fenstergrößen. Nur auf Wunsch:
 * <pre>./gradlew :1.21.11:runClientGameTest -PsalamiTests=Wardrobe</pre>
 */
public final class SalamiWardrobeGameTest implements FabricClientGameTest {
	@Override
	public void runTest(ClientGameTestContext context) {
		String only = System.getProperty("salami.tests");
		if (only == null || !only.toLowerCase(Locale.ROOT).contains("wardrobe")) {
			return;
		}
		try (TestSingleplayerContext world = context.worldBuilder().create()) {
			GametestCompat.waitForChunksRender(world);
			world.getServer().runCommand("time set noon");
			int[] window = context.computeOnClient(c -> new int[] {c.getWindow().getScreenWidth(), c.getWindow().getScreenHeight()});
			int oldScale = context.computeOnClient(c -> c.options.guiScale().get());
			try {
				size(context, 1920, 1080, 3);
				language(context, "de_de");
				context.runOnClient(c -> MenuFigure.skinForTests("Umpinke"));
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
			} finally {
				context.setScreen(() -> null);
				language(context, "en_us");
				context.runOnClient(c -> {
					MenuFigure.skinForTests(null);
					c.getWindow().setWindowed(window[0], window[1]);
					GametestCompat.guiScale(c, oldScale);
				});
			}
		}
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
