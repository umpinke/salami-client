package dev.salamiclient.gametest;

import dev.salamiclient.SalamiClient;
import dev.salamiclient.capes.Rewards;
import dev.salamiclient.cosmetics.BeltCatalog;
import dev.salamiclient.cosmetics.BuddyCatalog;
import dev.salamiclient.cosmetics.HatCatalog;
import dev.salamiclient.cosmetics.WingsCatalog;
import dev.salamiclient.emotes.EmoteCatalog;
import dev.salamiclient.emotes.Emotes;
import dev.salamiclient.module.ModuleManager;
import dev.salamiclient.modules.visual.BeltsModule;
import dev.salamiclient.modules.visual.BuddyModule;
import dev.salamiclient.modules.visual.CapesModule;
import dev.salamiclient.modules.visual.HatsModule;
import dev.salamiclient.modules.visual.MiniMeModule;
import dev.salamiclient.modules.visual.WingsModule;
import net.fabricmc.fabric.api.client.gametest.v1.FabricClientGameTest;
import net.fabricmc.fabric.api.client.gametest.v1.context.ClientGameTestContext;
import net.fabricmc.fabric.api.client.gametest.v1.context.TestSingleplayerContext;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.CameraType;

/**
 * Bilder aller Arten von Cosmetics zum Vergleich mit und ohne Shader. Iris und ein Shaderpack bringt der Lauf mit:
 * {@code -PsalamiTests=Shader -PsalamiExtraMods=iris.jar -PsalamiExtraRunFiles=ordner} (config/iris.properties, shaderpacks/).
 */
public final class SalamiShaderGameTest implements FabricClientGameTest {
	@Override
	public void runTest(ClientGameTestContext context) {
		// nur auf Wunsch: prüft nichts, macht nur Bilder
		if (System.getProperty("salami.tests", "").isBlank() || !GametestCompat.selected(this)) {
			return;
		}
		String prefix = "salami-shader-" + (FabricLoader.getInstance().isModLoaded("iris") ? "iris-" : "ohne-");
		ModuleManager modules = SalamiClient.get().modules();
		HatsModule hats = modules.get(HatsModule.class);
		BeltsModule belts = modules.get(BeltsModule.class);
		BuddyModule buddies = modules.get(BuddyModule.class);
		WingsModule wings = modules.get(WingsModule.class);
		CapesModule capes = modules.get(CapesModule.class);
		MiniMeModule mini = modules.get(MiniMeModule.class);
		try (TestSingleplayerContext world = context.worldBuilder().create()) {
			GametestCompat.waitForChunksRender(world);
			world.getServer().runCommand("time set 3000");
			world.getServer().runCommand("tp @p 0.5 -60 0.5 30 10");
			world.getServer().runCommand("item replace entity @p weapon.offhand with minecraft:shield");
			context.runOnClient(c -> {
				Rewards.unlockAllForTests(true);
				GametestCompat.hideHud(c, true);
				for (var m : new dev.salamiclient.module.Module[] {hats, belts, buddies, wings, capes, mini}) {
					modules.setEnabled(m, true);
				}
				hats.choose(HatCatalog.get("crown") != null ? "crown" : HatCatalog.all().get(0).id());
				belts.choose(BeltCatalog.all().get(0).id());
				buddies.choose(BuddyCatalog.all().get(0).id());
				buddies.setPlace(BuddyModule.Place.SHOULDER);
				c.options.setCameraType(CameraType.THIRD_PERSON_FRONT);
			});
			context.waitTicks(40);
			context.takeScreenshot(prefix + "1-vorn");
			context.runOnClient(c -> c.options.setCameraType(CameraType.THIRD_PERSON_BACK));
			context.waitTicks(60);
			context.takeScreenshot(prefix + "2-cape");
			context.runOnClient(c -> wings.choose(WingsCatalog.all().get(0).id()));
			context.waitTicks(10);
			context.takeScreenshot(prefix + "3-fluegel");
			// was frei in der Welt steht, zeichnet ein anderer Weg
			context.runOnClient(c -> {
				buddies.choose(null);
				buddies.setPlace(BuddyModule.Place.FOLLOW);
				buddies.choose(BuddyCatalog.all().get(0).id());
				mini.setName("Umpinke");
				mini.setPlace(MiniMeModule.Place.FOLLOW);
				c.options.setCameraType(CameraType.THIRD_PERSON_BACK);
			});
			context.waitTicks(60);
			context.takeScreenshot(prefix + "4-laeuft-mit");
			context.runOnClient(c -> EmoteCatalog.all().stream().filter(e -> e.id().equals("merry_christmas")).findFirst()
				.or(() -> EmoteCatalog.all().stream().findFirst()).ifPresent(Emotes::play));
			context.waitTicks(30);
			context.takeScreenshot(prefix + "5-emote");
			world.getServer().runCommand("time set midnight");
			context.waitTicks(20);
			context.takeScreenshot(prefix + "6-nacht");
			// allein im Bild: Die Begleiter kommen von hinten nach
			world.getServer().runCommand("time set 3000");
			context.runOnClient(c -> c.options.setCameraType(CameraType.FIRST_PERSON));
			world.getServer().runCommand("tp @p 0.5 -60 4.5 180 25");
			context.waitTicks(5);
			context.takeScreenshot(prefix + "7-begleiter");
		} finally {
			context.runOnClient(c -> {
				Rewards.unlockAllForTests(false);
				GametestCompat.hideHud(c, false);
				hats.choose(null);
				belts.choose(null);
				buddies.choose(null);
				wings.choose(null);
				mini.setName("");
				mini.setPlace(MiniMeModule.Place.NONE);
				c.options.setCameraType(CameraType.FIRST_PERSON);
			});
		}
	}
}
