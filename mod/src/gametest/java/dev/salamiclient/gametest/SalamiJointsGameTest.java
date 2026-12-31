package dev.salamiclient.gametest;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.mojang.authlib.GameProfile;
import com.mojang.blaze3d.platform.InputConstants;
import dev.salamiclient.SalamiClient;
import dev.salamiclient.capes.Rewards;
import dev.salamiclient.emotes.BentModel;
import dev.salamiclient.emotes.Emote;
import dev.salamiclient.emotes.EmoteCatalog;
import dev.salamiclient.emotes.Emotes;
import dev.salamiclient.emotes.Joints;
import dev.salamiclient.gui.CosmeticsScreen;
import dev.salamiclient.module.Module;
import dev.salamiclient.module.ModuleManager;
import dev.salamiclient.modules.visual.BeltsModule;
import dev.salamiclient.modules.visual.CapesModule;
import dev.salamiclient.modules.social.EmotesModule;
import dev.salamiclient.modules.visual.HatsModule;
import dev.salamiclient.render.SkinLayersBend;
import dev.salamiclient.setting.Setting;
import net.fabricmc.fabric.api.client.gametest.v1.FabricClientGameTest;
import net.fabricmc.fabric.api.client.gametest.v1.context.ClientGameTestContext;
import net.fabricmc.fabric.api.client.gametest.v1.context.TestSingleplayerContext;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.CameraType;
import net.minecraft.client.Minecraft;
//? if >=1.21.11 {
import net.minecraft.client.model.player.PlayerModel;
//?} else {
/*import net.minecraft.client.model.PlayerModel;
*///?}
import net.minecraft.client.model.geom.ModelPart;
import net.minecraft.client.player.RemotePlayer;
import net.minecraft.client.renderer.entity.player.AvatarRenderer;
import net.minecraft.network.syncher.EntityDataAccessor;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.EquipmentSlot;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;

import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.UncheckedIOException;
import java.lang.reflect.Field;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.OptionalInt;
import java.util.UUID;
import java.util.function.Consumer;

/**
 * Ellbogen, Knie und Taille in Emotes ({@link dev.salamiclient.emotes.Joints}): die Prüfwerte der Vorlage, das Lesen der neuen
 * Felder und Bilder zum Ansehen – jede Haltung von vier Seiten, mit Rüstung, Elytra, Cape, Gürtel, Gegenstand in der Hand und
 * mehreren Spielern mit verschiedenen Emotes nebeneinander.
 */
public final class SalamiJointsGameTest implements FabricClientGameTest {
	private static final int FEET_Y = -60;
	/** Drehung der vier Figuren einer Reihe: von vorn, schräg, von der Seite, von hinten. */
	private static final float[] TURNS = {180f, 125f, 90f, 20f};

	@Override
	public void runTest(ClientGameTestContext context) {
		if (!GametestCompat.selected(this)) {
			return;
		}
		try {
			SalamiClient.LOG.info("[Gametest] Joints: {}", JointValues.check(Path.of(System.getProperty("salami.repoDir"), "scripts", "emotes", "gelenk-pruefwerte.json")));
		} catch (IOException e) {
			throw new UncheckedIOException(e);
		}
		testFormat();

		ModuleManager modules = SalamiClient.get().modules();
		int[] window = context.computeOnClient(c -> new int[] {c.getWindow().getScreenWidth(), c.getWindow().getScreenHeight()});
		try (TestSingleplayerContext world = context.worldBuilder().create()) {
			GametestCompat.waitForChunksRender(world);
			world.getServer().runCommand("time set noon");
			world.getServer().runCommand("weather clear");
			Rewards.unlockAllForTests(true);
			install(context);
			context.runOnClient(c -> {
				c.getWindow().setWindowed(1760, 990);
				c.options.fov().set(33);
				modules.setEnabled(modules.get(EmotesModule.class), true);
			});
			// wie im Spiel: ohne HUD, Namen und die eigene Hand davor
			context.getInput().pressKey(InputConstants.KEY_F1);
			try {
				testOthers(context, world);
				// die zweite Hautlage von „3D Skin Layers“ (-PpackMods) muss mitgehen
				check(!FabricLoader.getInstance().isModLoaded("skinlayers3d") || SkinLayersBend.bentCount() > 0, "3D skin layers do not bend");
				if (FabricLoader.getInstance().isModLoaded("skinlayers3d")) {
					testBrokenSkinLayers(context);
				}
				testOwn(context, world, modules);
				context.setScreen(() -> new CosmeticsScreen(null, CosmeticsScreen.Tab.EMOTES));
				context.waitTicks(5);
				context.takeScreenshot("salami-j-30-menu");
				context.setScreen(() -> null);
			} finally {
				Rewards.unlockAllForTests(false);
				context.runOnClient(c -> {
					Emotes.clear();
					EmoteCatalog.clearRemote();
					c.options.fov().set(70);
					c.options.setCameraType(CameraType.FIRST_PERSON);
					c.getWindow().setWindowed(window[0], window[1]);
				});
			}
		}
	}

	/** Was gelesen wird und was das ganze Emote verwirft – wie der Server. */
	private static void testFormat() {
		String start = "{\"id\":\"x\",\"names\":{\"en_us\":\"x\"},\"duration\":2,\"tracks\":{";
		String arm = start + "\"right_arm\":{\"keys\":[{\"t\":0,\"rot\":[0,0,0],\"curve\":\"linear\"},{\"t\":1,\"rot\":[0,0,0],\"bend\":%s}]}}";
		float[] values = new float[5];
		Emote.Track bent = emote(arm.formatted("[90,90]") + "}").tracks().get(0);
		bent.sample(0.5f, values);
		check(bent.bends() && Math.abs(values[3]) < 1e-4 && Math.abs(Math.toDegrees(values[4]) + 45) < 1e-3, "bend is read wrong");
		emote(arm.formatted("90") + "}").tracks().get(0).sample(1f, values);
		check(Math.abs(Math.toDegrees(values[3]) + 90) < 1e-3 && Math.abs(values[4]) < 1e-4, "elbow bends the wrong way");
		check(!emote(arm.formatted("0") + "}").tracks().get(0).bends(), "a straight arm bends");
		Emote waist = emote(arm.formatted("0") + ",\"waist\":{\"cycle\":2,\"keys\":[{\"t\":0,\"rot\":[100,-45,60]}]},"
			+ "\"particles\":[{\"kind\":\"heart\"},{\"kind\":\"heart\",\"half\":\"lower\"},{\"kind\":\"heart\",\"on\":\"left_leg\",\"half\":\"lower\"},"
			+ "{\"kind\":\"heart\",\"on\":\"left_leg\",\"half\":\"upper\"}]}");
		check(waist.waist() != null && waist.waist().cycle() == 2f, "waist is not read");
		check(!waist.particles().get(0).other() && waist.particles().get(1).other() && !waist.particles().get(2).other() && waist.particles().get(3).other(),
			"half is read wrong");
		for (String broken : List.of(arm.formatted("131") + "}", arm.formatted("-1") + "}", arm.formatted("[10]") + "}", arm.formatted("[10,181]") + "}",
			arm.formatted("\"weit\"") + "}",
			start + "\"head\":{\"keys\":[{\"t\":0,\"rot\":[0,0,0],\"bend\":10}]}}}",
			arm.formatted("0") + ",\"waist\":{\"keys\":[]}}",
			arm.formatted("0") + ",\"waist\":{\"keys\":[{\"t\":0,\"rot\":[101,0,0]}]}}",
			arm.formatted("0") + ",\"waist\":{\"keys\":[{\"t\":0,\"rot\":[0,46,0]}]}}",
			arm.formatted("0") + ",\"waist\":{\"keys\":[{\"t\":0}]}}",
			arm.formatted("0") + ",\"particles\":[{\"kind\":\"heart\",\"half\":\"middle\"}]}",
			arm.formatted("0") + ",\"particles\":[{\"kind\":\"heart\",\"on\":\"head\",\"half\":\"upper\"}]}")) {
			boolean rejected = false;
			try {
				emote(broken);
			} catch (IllegalArgumentException expected) {
				rejected = true;
			}
			check(rejected, "accepted " + broken);
		}
	}

	/** Reihen aus vier Spielern, die nur im Client stehen. */
	private static void testOthers(ClientGameTestContext context, TestSingleplayerContext world) {
		look(context, world, 0f, 4f);
		String[] sit = {"joints_sit", "joints_sit", "joints_sit", "joints_sit"};
		String[] twist = {"joints_twist", "joints_twist", "joints_twist", "joints_twist"};
		String[] max = {"joints_max", "joints_max", "joints_max", "joints_max"};
		row(context, "01-sit", false, sit, TURNS, Items.IRON_SWORD);
		row(context, "02-twist", false, twist, TURNS, null);
		row(context, "03-twist-slim", true, twist, TURNS, Items.IRON_SWORD);
		row(context, "04-max-slim", true, max, TURNS, null);
		row(context, "05-sit-armor", false, sit, TURNS, Items.IRON_SWORD, Items.DIAMOND_HELMET, Items.DIAMOND_CHESTPLATE, Items.DIAMOND_LEGGINGS, Items.DIAMOND_BOOTS);
		row(context, "06-twist-armor-slim", true, twist, TURNS, null, Items.GOLDEN_HELMET, Items.GOLDEN_CHESTPLATE, Items.GOLDEN_LEGGINGS, Items.GOLDEN_BOOTS);
		row(context, "07-sit-elytra", false, sit, TURNS, null, null, Items.ELYTRA, null, null);
		row(context, "08-props", false, new String[] {"joints_props", "joints_props", "joints_props", "joints_props"}, TURNS, null);
		// jeder etwas anderes: keiner darf die Gelenke des anderen abbekommen
		row(context, "09-mixed", false, new String[] {"joints_sit", null, "joints_twist", "joints_still"}, new float[] {150f, 150f, 150f, 150f}, null);
		// Glieder in der Ebene des Körpers: ohne Versatz flimmert die Rüstung, wo sie ineinander steckt
		String[] side = {"joints_side", "joints_side", "joints_side", "joints_side"};
		row(context, "14-side-armor", true, side, TURNS, null, null, Items.IRON_CHESTPLATE, Items.IRON_LEGGINGS, Items.IRON_BOOTS);
		row(context, "15-side", true, side, TURNS, null);
		// was Minecraft neben das Modell hängt oder hineinsteckt
		dressedRow(context, "16-parrots", false, new String[] {null, "joints_twist", "joints_sit", "joints_back"}, new float[] {180f, 180f, 90f, 20f}, player -> {
			set(player, "DATA_SHOULDER_PARROT_LEFT", OptionalInt.of(0));
			set(player, "DATA_SHOULDER_PARROT_RIGHT", OptionalInt.of(3));
		});
		dressedRow(context, "17-arrows", false, new String[] {null, "joints_sit", "joints_twist", "joints_max"}, new float[] {125f, 125f, 125f, 125f}, player -> player.setArrowCount(40));
	}

	/**
	 * „3D Skin Layers“ in einer Version, die nicht mehr passt: gebogene Teile stehen ohne zweite Hautlage da, der Rest wie immer. Danach
	 * geht es wieder. Der Fehler ist echt: das Netz wird für ein Teil verlangt, das keines hat.
	 */
	private static void testBrokenSkinLayers(ClientGameTestContext context) {
		context.runOnClient(c -> {
			PlayerModel model = ((AvatarRenderer<?>) (Object) c.getEntityRenderDispatcher().getRenderer(c.player)).getModel();
			Joints.Bend elbow = BentModel.of(model, Joints.Part.RIGHT_ARM);
			elbow.limb(-1f, 0f);
			try {
				Object provider = Class.forName("dev.tr7zw.skinlayers.api.SkinLayersAPI").getMethod("getMeshTransformerProvider").invoke(null);
				Object answer = Class.forName("dev.tr7zw.skinlayers.api.MeshTransformerProvider").getMethod("prepareTransformer", ModelPart.class).invoke(provider, model.rightArm);
				check(answer != null, "no transformer for a broken mesh");
			} catch (ReflectiveOperationException e) {
				throw new AssertionError(e);
			}
			elbow.straighten();
			check(SkinLayersBend.broken(), "broken 3D skin layers are not noticed");
		});
		long before = SkinLayersBend.bentCount();
		dressedRow(context, "18-broken-skin-layers", false, new String[] {"joints_sit", null, "joints_twist", "joints_still"}, new float[] {150f, 150f, 150f, 150f}, player -> {});
		check(SkinLayersBend.bentCount() == before, "broken 3D skin layers are still drawn on bent parts");
		context.runOnClient(c -> SkinLayersBend.register());
		check(!SkinLayersBend.broken(), "3D skin layers stay broken");
	}

	private static void row(ClientGameTestContext context, String name, boolean slim, String[] emotes, float[] turns, Item hand, Item... armor) {
		dressedRow(context, name, slim, emotes, turns, player -> {
			if (hand != null) {
				player.setItemSlot(EquipmentSlot.MAINHAND, new ItemStack(hand));
			}
			EquipmentSlot[] slots = {EquipmentSlot.HEAD, EquipmentSlot.CHEST, EquipmentSlot.LEGS, EquipmentSlot.FEET};
			for (int k = 0; k < armor.length; k++) {
				if (armor[k] != null) {
					player.setItemSlot(slots[k], new ItemStack(armor[k]));
				}
			}
		});
	}

	private static void dressedRow(ClientGameTestContext context, String name, boolean slim, String[] emotes, float[] turns, Consumer<RemotePlayer> dress) {
		List<RemotePlayer> players = context.computeOnClient(c -> {
			List<RemotePlayer> row = new ArrayList<>();
			for (int i = 0; i < emotes.length; i++) {
				RemotePlayer player = player(c, name + i, 920_000 + i, slim, 2.6 - 1.75 * i, turns[i]);
				dress.accept(player);
				row.add(player);
			}
			return row;
		});
		context.waitTicks(2);
		context.runOnClient(c -> {
			for (int i = 0; i < emotes.length; i++) {
				if (emotes[i] != null) {
					Emotes.onRemote(players.get(i).getUUID(), emotes[i]);
				}
			}
		});
		context.waitTicks(10);
		context.takeScreenshot("salami-j-" + name);
		context.runOnClient(c -> {
			for (RemotePlayer player : players) {
				c.level.removeEntity(player.getId(), Entity.RemovalReason.DISCARDED);
			}
		});
		context.waitTick();
	}

	/** Ein Spieler mit Standardskin (breite oder schmale Arme) samt zweiter Hautlage. */
	private static RemotePlayer player(Minecraft c, String row, int id, boolean slim, double x, float turn) {
		for (int i = 0; ; i++) {
			String name = row + "x" + i; // je Reihe andere: ein Emote läuft sonst in der nächsten weiter
			RemotePlayer player = new RemotePlayer(c.level, new GameProfile(UUID.nameUUIDFromBytes(name.getBytes(StandardCharsets.UTF_8)), name));
			if (String.valueOf(player.getSkin().model()).toLowerCase(java.util.Locale.ROOT).contains("slim") != slim) {
				continue;
			}
			player.setId(id);
			player.snapTo(x, FEET_Y, 6.5, turn, 0f);
			player.setYHeadRot(turn);
			player.yHeadRotO = turn;
			player.setYBodyRot(turn);
			player.yBodyRotO = turn;
			set(player, "DATA_PLAYER_MODE_CUSTOMISATION", (byte) 0x7F); // ohne das sind alle Hautlagen aus
			c.level.addEntity(player);
			return player;
		}
	}

	/** Setzt, was sonst das Spiel des anderen oder der Server schickt. */
	@SuppressWarnings("unchecked")
	private static <T> void set(RemotePlayer player, String name, T value) {
		for (Class<?> type = player.getClass(); type != null; type = type.getSuperclass()) {
			for (Field field : type.getDeclaredFields()) {
				if (field.getName().equals(name)) {
					try {
						field.setAccessible(true);
						player.getEntityData().set((EntityDataAccessor<T>) field.get(null), value);
						return;
					} catch (IllegalAccessException e) {
						throw new AssertionError(e);
					}
				}
			}
		}
		throw new AssertionError("Joints: no field " + name);
	}

	/** Am eigenen Spieler: Cape, Hut, Gürtel, Rucksack, Gegenstand – erst ohne, dann mit Rüstung; danach die eigene Hand. */
	private static void testOwn(ClientGameTestContext context, TestSingleplayerContext world, ModuleManager modules) {
		HatsModule hats = modules.get(HatsModule.class);
		BeltsModule belts = modules.get(BeltsModule.class);
		Module capes = modules.get(CapesModule.class);
		look(context, world, 0f, 12f);
		context.runOnClient(c -> c.options.fov().set(50));
		world.getServer().runCommand("item replace entity @p weapon.mainhand with minecraft:iron_sword");
		context.runOnClient(c -> {
			modules.setEnabled(hats, true);
			modules.setEnabled(belts, true);
			modules.setEnabled(capes, true);
			hats.choose("snapback");
			belts.choose("lantern_belt");
		});
		set(capes, "cape", CapesModule.Cape.NEON);
		try {
			for (String id : List.of("joints_sit", "joints_twist", "joints_back")) {
				own(context, "10-" + id, id);
			}
			context.runOnClient(c -> belts.choose("backpack"));
			set(capes, "cape", CapesModule.Cape.LAUNCHER);
			own(context, "11-backpack", "joints_sit");
			context.runOnClient(c -> belts.choose("lantern_belt"));
			set(capes, "cape", CapesModule.Cape.NEON);
			for (String slot : List.of("chest with minecraft:diamond_chestplate", "legs with minecraft:diamond_leggings", "feet with minecraft:diamond_boots")) {
				world.getServer().runCommand("item replace entity @p armor." + slot);
			}
			context.waitTicks(5);
			own(context, "12-armor", "joints_sit");
			own(context, "12-armor-twist", "joints_twist");
			// die Bewegung selbst, an vier Stellen
			for (int i = 0; i < 4; i++) {
				float at = 0.7f + 0.65f * i;
				// Emotes laufen nach der Uhr, nicht nach Ticks
				context.runOnClient(c -> {
					Emotes.clear();
					Emotes.play(EmoteCatalog.get("joints_move"));
				});
				context.waitFor(c -> Emotes.activeOf(c.player) != null && Emotes.activeOf(c.player).seconds() >= at);
				turnBody(context, 40f);
				context.takeScreenshot("salami-j-13-move-" + i);
			}
			world.getServer().runCommand("item replace entity @p weapon.mainhand with minecraft:air");
			context.waitTicks(5);
			context.runOnClient(c -> {
				Emotes.clear();
				Emotes.play(EmoteCatalog.get("joints_max"));
			});
			context.waitTicks(10);
			context.runOnClient(c -> {
				Emotes.clear();
				c.options.setCameraType(CameraType.FIRST_PERSON);
			});
			context.getInput().pressKey(InputConstants.KEY_F1);
			context.waitTicks(15);
			context.takeScreenshot("salami-j-20-hand-after");
		} finally {
			context.runOnClient(c -> {
				hats.choose(null);
				belts.choose(null);
			});
			set(capes, "cape", CapesModule.Cape.LAUNCHER);
		}
	}

	private static void own(ClientGameTestContext context, String name, String id) {
		context.runOnClient(c -> {
			Emotes.clear();
			Emotes.play(EmoteCatalog.get(id));
		});
		context.waitTicks(10);
		for (CameraType view : new CameraType[] {CameraType.THIRD_PERSON_FRONT, CameraType.THIRD_PERSON_BACK}) {
			context.runOnClient(c -> c.options.setCameraType(view));
			context.waitTicks(3);
			turnBody(context, view == CameraType.THIRD_PERSON_FRONT ? 45f : -50f);
			context.takeScreenshot("salami-j-" + name + (view == CameraType.THIRD_PERSON_FRONT ? "-front" : "-back"));
		}
	}

	/** Dreht den Körper für das nächste Bild gegen die Kamera; im nächsten Tick dreht ihn das Spiel zurück. */
	private static void turnBody(ClientGameTestContext context, float turn) {
		context.runOnClient(c -> {
			c.player.setYBodyRot(c.player.getYRot() + turn);
			c.player.yBodyRotO = c.player.getYRot() + turn;
		});
	}

	private static void look(ClientGameTestContext context, TestSingleplayerContext world, float yaw, float pitch) {
		world.getServer().runCommand("tp @p 0.0 " + FEET_Y + " 0.0 " + yaw + " " + pitch);
		context.waitTicks(3);
	}

	private static void install(ClientGameTestContext context) {
		JsonObject catalog;
		try (InputStream in = SalamiJointsGameTest.class.getResourceAsStream("/salami-gametest/joints.json")) {
			catalog = JsonParser.parseReader(new InputStreamReader(in, StandardCharsets.UTF_8)).getAsJsonObject();
		} catch (IOException e) {
			throw new UncheckedIOException(e);
		}
		int size = catalog.getAsJsonArray("emotes").size();
		check(context.computeOnClient(c -> EmoteCatalog.applyRemote(catalog) && EmoteCatalog.all().size() == size), "test emotes rejected");
	}

	private static Emote emote(String json) {
		return Emote.parse(JsonParser.parseString(json).getAsJsonObject());
	}

	@SuppressWarnings("unchecked")
	private static void set(Module module, String id, Object value) {
		for (Setting<?> setting : module.settings()) {
			if (setting.id().equals(id)) {
				((Setting<Object>) setting).set(value);
				return;
			}
		}
		throw new IllegalArgumentException(module.id() + " has no setting " + id);
	}

	private static void check(boolean condition, String message) {
		if (!condition) {
			throw new AssertionError("Joints: " + message);
		}
	}
}
