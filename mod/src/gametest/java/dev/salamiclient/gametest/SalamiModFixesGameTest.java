package dev.salamiclient.gametest;

import com.google.gson.JsonPrimitive;
import com.mojang.blaze3d.platform.InputConstants;
import com.mojang.blaze3d.platform.NativeImage;
import dev.salamiclient.SalamiClient;
import dev.salamiclient.module.Module;
import dev.salamiclient.module.ModuleManager;
import dev.salamiclient.modules.hud.JumpResetModule;
import dev.salamiclient.modules.hud.ToggleSprintModule;
import dev.salamiclient.modules.hud.UptimeModule;
import dev.salamiclient.modules.misc.AutoReconnectModule;
import dev.salamiclient.modules.misc.ChatTweaksModule;
import dev.salamiclient.modules.visual.ArmorHudModule;
import dev.salamiclient.modules.visual.ComboCounterModule;
import dev.salamiclient.modules.visual.FovChangerModule;
import dev.salamiclient.modules.visual.HitColorModule;
import dev.salamiclient.modules.visual.HitboxModule;
import dev.salamiclient.modules.visual.LightLevelModule;
import dev.salamiclient.modules.visual.NoFogModule;
import dev.salamiclient.modules.visual.ParticlesModule;
import dev.salamiclient.modules.visual.TntTimerModule;
import dev.salamiclient.modules.visual.WeatherChangerModule;
import dev.salamiclient.render.WorldLines;
import dev.salamiclient.setting.KeybindSetting;
import dev.salamiclient.setting.Setting;
import net.fabricmc.fabric.api.client.gametest.v1.FabricClientGameTest;
import net.fabricmc.fabric.api.client.gametest.v1.context.ClientGameTestContext;
import net.fabricmc.fabric.api.client.gametest.v1.context.TestServerContext;
import net.fabricmc.fabric.api.client.gametest.v1.context.TestSingleplayerContext;
import net.minecraft.client.Minecraft;
import net.minecraft.network.chat.Component;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.entity.item.PrimedTnt;
import org.apache.commons.lang3.function.FailableFunction;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;

/**
 * Prüft die Mods, die bei der Durchsicht im Dezember 2026 nicht richtig funktioniert haben – jeweils
 * genau das, was vorher falsch war (Jump Reset zeigte nie etwas, Lichtlevel ließ eine Seite aus,
 * die Trefferfarbe war verkehrt herum, No Fog hob Blindheit auf …).
 */
public final class SalamiModFixesGameTest implements FabricClientGameTest {
	private static final int Y = -60;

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
			server.runCommand("gamerule doDaylightCycle false");
			server.runCommand("gamerule doMobSpawning false");

			testUptime(context);
			testJumpReset(context, server, modules);
			testToggleSprint(context, server, modules);
			testHitColor(context, server, modules);
			testFovSpyglass(context, server, modules);
			testBlindness(context, server, modules);
			testCombo(context, server, modules);
			testArmorHud(context, server, modules);
			testTntTimer(context, server, modules);
			testExplosionCloud(context, server, modules);
			testHitboxFlag(context, modules);
			testWeather(context, server, modules);
			testLightLevel(context, server, modules);
			testBorderless(context, modules);
			//? if >=26.2
			/*check(WorldLines.frames() > 100, "World lines: frames are not counted (" + WorldLines.frames() + "), the late-draw check is blind");*/
			check(WorldLines.lateDraws() == 0, "World lines: " + WorldLines.lateDraws() + " batches were drawn one frame late");
		}
	}

	// ------------------------------------------------------------------ ohne Welt

	private static void testLogic(ClientGameTestContext context) {
		context.runOnClient(c -> {
			// Tasten stehen als Name in der Datei, nicht als Nummer der Minecraft-Version
			KeybindSetting saved = new KeybindSetting("test", InputConstants.KEY_K);
			check(saved.toJson().getAsString().equals("key.keyboard.k"), "Keybind: saved as " + saved.toJson());
			KeybindSetting loaded = new KeybindSetting("test", KeybindSetting.NONE);
			loaded.fromJson(saved.toJson());
			check(loaded.key() == InputConstants.KEY_K, "Keybind: name not read back");
			loaded.fromJson(new JsonPrimitive("none"));
			check(!loaded.isBound(), "Keybind: 'none' did not unbind");
			loaded.fromJson(new JsonPrimitive(InputConstants.KEY_R));
			check(loaded.key() == InputConstants.KEY_R, "Keybind: number from an old file not read");
			loaded.fromJson(new JsonPrimitive("key.keyboard.does_not_exist"));
			check(loaded.key() == InputConstants.KEY_R, "Keybind: unknown name changed the key");
			KeybindSetting unbound = new KeybindSetting("test", KeybindSetting.NONE);
			check(unbound.toJson().getAsString().equals("none"), "Keybind: unbound saved as " + unbound.toJson());

			// Chat: die eigene Nachricht ist keine Erwähnung, auch nicht mit Rang davor
			check(!ChatTweaksModule.mentions("<Umpinke> hallo", "Umpinke"), "mention: own vanilla message");
			check(!ChatTweaksModule.mentions("Umpinke: hallo", "Umpinke"), "mention: own message with colon");
			check(!ChatTweaksModule.mentions("[VIP] Umpinke » hallo zusammen", "Umpinke"), "mention: own message with rank");
			check(!ChatTweaksModule.mentions("[12:34] [Owner] Umpinke: hi", "Umpinke"), "mention: own message with time and rank");
			check(ChatTweaksModule.mentions("<Japix01> hey umpinke", "Umpinke"), "mention: named by someone else");
			check(ChatTweaksModule.mentions("[VIP] Japix01 » Umpinke komm mal", "Umpinke"), "mention: named behind a rank");
			check(ChatTweaksModule.mentions("[VIP] Umpinke » ich bin Umpinke", "Umpinke"), "mention: own name twice");
			check(!ChatTweaksModule.mentions("Umpinke joined the game", "Umpinke"), "mention: join message");
			check(!ChatTweaksModule.mentions("<Japix01> hallo", "Umpinke"), "mention: not named");
			check(!ChatTweaksModule.mentions("<Japix01> hallo", null), "mention: no name");

			// Auto-Reconnect: nach Kick oder Bann nicht von selbst zurück
			check(AutoReconnectModule.refusesAutomatic(Component.translatable("multiplayer.disconnect.kicked")), "reconnect: vanilla kick");
			check(AutoReconnectModule.refusesAutomatic(Component.literal("Du wurdest gekickt: Spam")), "reconnect: kick with text");
			check(AutoReconnectModule.refusesAutomatic(Component.literal("You are banned from this server!")), "reconnect: ban with text");
			check(AutoReconnectModule.refusesAutomatic(Component.literal("Kicked by an operator")), "reconnect: /kick");
			check(!AutoReconnectModule.refusesAutomatic(Component.literal("Server closed")), "reconnect: server stop must reconnect");
			check(!AutoReconnectModule.refusesAutomatic(Component.literal("Server is restarting")), "reconnect: restart must reconnect");
			check(!AutoReconnectModule.refusesAutomatic(Component.translatable("disconnect.timeout")), "reconnect: timeout must reconnect");
			check(!AutoReconnectModule.refusesAutomatic(Component.literal("Verbindung verloren")), "reconnect: lost connection must reconnect");
		});
	}

	// ------------------------------------------------------------------ Uptime

	private static void testUptime(ClientGameTestContext context) {
		// Das Modul ist aus – die Zeit läuft trotzdem ab dem Beitritt
		context.waitTicks(30);
		long seconds = context.computeOnClient(c -> UptimeModule.seconds());
		check(seconds >= 1, "Uptime: does not count from joining (" + seconds + " s)");
	}

	// ------------------------------------------------------------------ Jump Reset

	private static void testJumpReset(ClientGameTestContext context, TestServerContext server, ModuleManager modules) {
		server.runCommand("gamemode survival @p");
		server.runCommand("tp @p 400.5 " + Y + " 0.5 0 0");
		context.waitTicks(10);
		JumpResetModule module = modules.get(JumpResetModule.class);
		context.runOnClient(c -> modules.setEnabled(module, true));
		context.waitTicks(2);
		check(context.computeOnClient(c -> module.lastDelay()) == -1, "Jump Reset: shows a value before any hit");

		// Treffer ohne Sprung: der Schaden allein ist kein Sprung
		server.runCommand("damage @p 1");
		context.waitTicks(15);
		check(context.computeOnClient(c -> module.lastDelay()) == -1, "Jump Reset: counted a jump although the player did not jump");

		server.runCommand("damage @p 1");
		context.waitTicks(2);
		context.getInput().holdKey(options -> options.keyJump);
		context.waitTicks(6);
		context.getInput().releaseKey(options -> options.keyJump);
		int delay = context.computeOnClient(c -> module.lastDelay());
		check(delay >= 0 && delay <= 10, "Jump Reset: jump after a hit not measured (delay " + delay + ")");
		context.takeScreenshot("salami-95-jump-reset");
		context.runOnClient(c -> modules.setEnabled(module, false));
		server.runCommand("gamemode creative @p");
		context.waitTicks(15);
	}

	// ------------------------------------------------------------------ Toggle Sprint

	private static void testToggleSprint(ClientGameTestContext context, TestServerContext server, ModuleManager modules) {
		server.runCommand("gamemode survival @p");
		server.runCommand("tp @p 420.5 " + Y + " 0.5 0 0");
		context.waitTicks(10);
		Module sprint = modules.get(ToggleSprintModule.class);
		// Vanilla steht auf „Sprinten: Umschalten“ – damit flackerte „Immer“ früher
		context.runOnClient(c -> c.options.toggleSprint().set(true));
		set(sprint, "mode", ToggleSprintModule.Mode.ALWAYS);
		context.runOnClient(c -> modules.setEnabled(sprint, true));
		context.getInput().holdKey(options -> options.keyUp);
		context.waitTicks(10);
		int sprinting = 0;
		for (int i = 0; i < 12; i++) {
			if (context.computeOnClient(c -> c.player.isSprinting())) {
				sprinting++;
			}
			context.waitTick();
		}
		context.getInput().releaseKey(options -> options.keyUp);
		check(sprinting == 12, "Toggle Sprint: sprint flickers in 'always' mode with vanilla toggle sprint (" + sprinting + "/12 ticks)");
		check(!context.computeOnClient(c -> c.options.toggleSprint().get()), "Toggle Sprint: vanilla toggle option still on in 'always' mode");
		context.runOnClient(c -> modules.setEnabled(sprint, false));
		context.waitTicks(2);
		check(context.computeOnClient(c -> c.options.toggleSprint().get()), "Toggle Sprint: vanilla option not restored after disabling");
		check(!context.computeOnClient(c -> c.options.keySprint.isDown()), "Toggle Sprint: sprint key still held after disabling");

		// Umschalt-Modus: setzt die Vanilla-Option und gibt sie beim Ausschalten zurück
		context.runOnClient(c -> c.options.toggleSprint().set(false));
		set(sprint, "mode", ToggleSprintModule.Mode.TOGGLE);
		context.runOnClient(c -> modules.setEnabled(sprint, true));
		context.waitTicks(3);
		check(context.computeOnClient(c -> c.options.toggleSprint().get()), "Toggle Sprint: toggle mode did not switch the vanilla option on");
		context.runOnClient(c -> modules.setEnabled(sprint, false));
		context.waitTicks(2);
		check(!context.computeOnClient(c -> c.options.toggleSprint().get()), "Toggle Sprint: vanilla option stays on after disabling");
		server.runCommand("gamemode creative @p");
	}

	// ------------------------------------------------------------------ Trefferfarbe

	private static void testHitColor(ClientGameTestContext context, TestServerContext server, ModuleManager modules) {
		server.runCommand("tp @p 440.5 " + Y + " 0.5 0 0");
		context.waitTicks(10);
		server.runCommand("summon minecraft:husk 440.5 " + Y + " 3.5 {NoAI:1b,Silent:1b,PersistenceRequired:1b,Rotation:[180f,0f],Tags:[\"salami_hit\"]}");
		Module hitColor = modules.get(HitColorModule.class);
		set(hitColor, "color", 0xFF00FF00);
		set(hitColor, "strength", 1.0);
		context.runOnClient(c -> modules.setEnabled(hitColor, true));
		context.waitTicks(5);
		server.runCommand("damage @e[tag=salami_hit,limit=1] 1");
		context.waitTicks(4);
		long strong = greenPixels(context.takeScreenshot("salami-96-hit-color-strong"));
		context.waitTicks(20);

		set(hitColor, "strength", 0.1);
		context.waitTicks(3);
		server.runCommand("damage @e[tag=salami_hit,limit=1] 1");
		context.waitTicks(4);
		long weak = greenPixels(context.takeScreenshot("salami-96b-hit-color-weak"));
		context.runOnClient(c -> modules.setEnabled(hitColor, false));
		server.runCommand("kill @e[tag=salami_hit]");
		check(strong > 300, "Hit Color: full strength does not colour the mob (" + strong + " green pixels)");
		check(weak * 4 < strong, "Hit Color: low strength colours as much as full strength (" + weak + " vs " + strong + ")");
		context.waitTicks(25);
	}

	// ------------------------------------------------------------------ FOV + Fernrohr

	private static void testFovSpyglass(ClientGameTestContext context, TestServerContext server, ModuleManager modules) {
		Module fov = modules.get(FovChangerModule.class);
		set(fov, "fov", 90.0);
		set(fov, "static", true);
		context.runOnClient(c -> modules.setEnabled(fov, true));
		server.runCommand("item replace entity @p weapon.mainhand with minecraft:spyglass");
		context.waitTicks(5);
		float base = context.computeOnClient(c -> c.options.fov().get().floatValue());
		// Sprint-Zoom (Vanilla rechnet 15 % dazu) bleibt bei „fest“ weg
		float sprint = context.computeOnClient(c -> FovChangerModule.apply(base * 1.15F, true));
		check(Math.abs(sprint - 90F) < 0.01F, "FOV Changer: static FOV still zooms while sprinting (" + sprint + ")");
		context.getInput().holdKey(options -> options.keyUse);
		context.waitTicks(10);
		check(context.computeOnClient(c -> c.player.isScoping()), "Test setup: player is not using the spyglass");
		float scoped = context.computeOnClient(c -> FovChangerModule.apply(base * 0.1F, true));
		context.getInput().releaseKey(options -> options.keyUse);
		check(Math.abs(scoped - 9F) < 0.01F, "FOV Changer: spyglass does not zoom with static FOV (" + scoped + ")");
		context.runOnClient(c -> modules.setEnabled(fov, false));
		set(fov, "static", false);
		server.runCommand("clear @p");
		context.waitTicks(5);
	}

	// ------------------------------------------------------------------ Blindheit bleibt

	private static void testBlindness(ClientGameTestContext context, TestServerContext server, ModuleManager modules) {
		server.runCommand("tp @p 460.5 " + Y + " 0.5 0 -20");
		context.waitTicks(10);
		Module noFog = modules.get(NoFogModule.class);
		context.runOnClient(c -> modules.setEnabled(noFog, true));
		context.waitTicks(5);
		double clear = darkShare(context.takeScreenshot("salami-97-no-fog-clear"));
		server.runCommand("effect give @p minecraft:blindness 30 0 true");
		context.waitTicks(40);
		check(context.computeOnClient(c -> NoFogModule.effectFog()), "Test setup: no blindness on the client");
		double blind = darkShare(context.takeScreenshot("salami-97b-no-fog-blindness"));
		server.runCommand("effect clear @p");
		context.runOnClient(c -> modules.setEnabled(noFog, false));
		check(clear < 0.2, "Test setup: daylight view is dark (" + clear + ")");
		check(blind > 0.6, "No Fog: removes the blindness effect (only " + Math.round(blind * 100) + " % of the screen is dark)");
		context.waitTicks(30);
	}

	// ------------------------------------------------------------------ Combo

	private static void testCombo(ClientGameTestContext context, TestServerContext server, ModuleManager modules) {
		server.runCommand("gamemode survival @p");
		server.runCommand("tp @p 480.5 " + Y + " 0.5 0 0");
		context.waitTicks(10);
		server.runCommand("summon minecraft:husk 480.5 " + Y + " 2.5 {NoAI:1b,Silent:1b,PersistenceRequired:1b,Tags:[\"salami_combo\"]}");
		server.runCommand("summon minecraft:armor_stand 482.5 " + Y + " 1.5 {Tags:[\"salami_combo\"]}");
		ComboCounterModule combo = modules.get(ComboCounterModule.class);
		context.runOnClient(c -> modules.setEnabled(combo, true));
		context.waitTicks(10);

		// Rüstungsständer: Schlag ohne Treffer zählt nicht
		context.runOnClient(c -> attack(c, true));
		context.waitTicks(8);
		check(context.computeOnClient(c -> combo.combo()) == 0, "Combo Counter: counted a swing at an armor stand");

		context.runOnClient(c -> attack(c, false));
		context.waitTicks(8);
		check(context.computeOnClient(c -> combo.combo()) == 1, "Combo Counter: confirmed hit not counted (" + context.computeOnClient(c -> combo.combo()) + ")");

		// zweiter Schlag in der Schutzzeit des Ziels: der Server wertet ihn nicht
		context.runOnClient(c -> attack(c, false));
		context.waitTicks(2);
		context.runOnClient(c -> attack(c, false));
		context.waitTicks(8);
		int after = context.computeOnClient(c -> combo.combo());
		check(after <= 2, "Combo Counter: counted swings during the target's invulnerability (" + after + ")");

		context.runOnClient(c -> modules.setEnabled(combo, false));
		server.runCommand("kill @e[tag=salami_combo]");
		server.runCommand("gamemode creative @p");
		context.waitTicks(5);
	}

	private static void attack(Minecraft c, boolean armorStand) {
		List<LivingEntity> targets = c.level.getEntitiesOfClass(LivingEntity.class, c.player.getBoundingBox().inflate(5),
			e -> e != c.player && e instanceof net.minecraft.world.entity.decoration.ArmorStand == armorStand);
		check(!targets.isEmpty(), "Test setup: no target to attack");
		c.gameMode.attack(c.player, targets.get(0));
	}

	// ------------------------------------------------------------------ Armor HUD

	private static void testArmorHud(ClientGameTestContext context, TestServerContext server, ModuleManager modules) {
		// weg von den Resten des Combo-Tests (fallen gelassene Items) – die Hand muss leer bleiben
		server.runCommand("kill @e[type=minecraft:item]");
		server.runCommand("tp @p 490.5 " + Y + " 30.5 0 0");
		server.runCommand("clear @p");
		ArmorHudModule armor = modules.get(ArmorHudModule.class);
		context.runOnClient(c -> modules.setEnabled(armor, true));
		context.waitTicks(5);
		check(!context.computeOnClient(c -> armor.hasContent()), "Armor HUD: shows an empty box without armor");
		server.runCommand("item replace entity @p armor.chest with minecraft:diamond_chestplate");
		context.waitTicks(5);
		check(context.computeOnClient(c -> armor.hasContent()), "Armor HUD: nothing shown with a chestplate");
		check(context.computeOnClient(c -> armor.height()) == 17, "Armor HUD: empty rows kept (" + context.computeOnClient(c -> armor.height()) + " px for one piece)");
		context.takeScreenshot("salami-98-armor-hud-one-piece");
		context.runOnClient(c -> modules.setEnabled(armor, false));
		server.runCommand("clear @p");
	}

	// ------------------------------------------------------------------ TNT Timer

	private static void testTntTimer(ClientGameTestContext context, TestServerContext server, ModuleManager modules) {
		server.runCommand("tp @p 500.5 " + Y + " 0.5 0 0");
		context.waitTicks(10);
		Module timer = modules.get(TntTimerModule.class);
		context.runOnClient(c -> modules.setEnabled(timer, true));
		server.runCommand("summon minecraft:tnt 500.5 " + Y + " 4.5 {fuse:400}");
		context.waitTicks(10);
		check(tntName(context) != null, "TNT Timer: no time above the TNT");
		// weit weg (außerhalb der Suchreichweite): die Zeit muss weiterlaufen
		server.runCommand("tp @p 500.5 " + Y + " 70.5 180 0");
		context.waitTicks(5);
		String before = tntName(context);
		context.waitTicks(12);
		String later = tntName(context);
		check(before != null && later != null && !before.equals(later), "TNT Timer: time froze after walking away (" + before + " → " + later + ")");
		context.runOnClient(c -> modules.setEnabled(timer, false));
		server.runCommand("kill @e[type=minecraft:tnt]");
		context.waitTicks(5);
	}

	private static String tntName(ClientGameTestContext context) {
		return context.computeOnClient(c -> {
			for (Entity entity : c.level.entitiesForRendering()) {
				if (entity instanceof PrimedTnt tnt) {
					return tnt.getCustomName() == null ? null : tnt.getCustomName().getString();
				}
			}
			return null;
		});
	}

	// ------------------------------------------------------------------ Explosionen

	private static void testExplosionCloud(ClientGameTestContext context, TestServerContext server, ModuleManager modules) {
		server.runCommand("tp @p 540.5 " + Y + " 0.5 0 0");
		context.waitTicks(40); // alte Partikel ausklingen lassen
		Module particles = modules.get(ParticlesModule.class);
		context.runOnClient(c -> modules.setEnabled(particles, true)); // Explosionen sind standardmäßig ausgeblendet
		int before = context.computeOnClient(GametestCompat::particleCount);
		server.runCommand("summon minecraft:tnt 540.5 " + Y + " 8.5 {fuse:0}");
		context.waitTicks(4);
		int hidden = context.computeOnClient(GametestCompat::particleCount);
		context.takeScreenshot("salami-99-explosion-hidden");
		context.runOnClient(c -> modules.setEnabled(particles, false));
		check(hidden <= before, "Particles: explosion still leaves a cloud (" + (hidden - before) + " particles)");
		context.waitTicks(40);
	}

	// ------------------------------------------------------------------ Hitbox merkt sich seinen Schalter

	private static void testHitboxFlag(ClientGameTestContext context, ModuleManager modules) {
		Module hitbox = modules.get(HitboxModule.class);
		context.runOnClient(c -> modules.setEnabled(hitbox, true));
		context.waitTicks(3);
		// gespeichert, damit das Modul nach einem Neustart noch weiß, dass die Hitboxen von ihm stammen
		check(Boolean.TRUE.equals(get(hitbox, "turned_on")), "Hitbox: does not remember that it switched the hitboxes on");
		context.runOnClient(c -> modules.setEnabled(hitbox, false));
		context.waitTicks(2);
		check(Boolean.FALSE.equals(get(hitbox, "turned_on")), "Hitbox: flag stays set after disabling");
	}

	// ------------------------------------------------------------------ Wetter

	private static void testWeather(ClientGameTestContext context, TestServerContext server, ModuleManager modules) {
		server.runCommand("tp @p 560.5 " + Y + " 0.5 0 0");
		Module weather = modules.get(WeatherChangerModule.class);
		server.runCommand("weather rain");
		check(waitFor(context, 300, c -> c.level.getRainLevel(1.0F) > 0.9F), "Test setup: it does not rain on the client");
		set(weather, "weather", WeatherChangerModule.Weather.CLEAR);
		context.runOnClient(c -> modules.setEnabled(weather, true));
		context.waitTicks(3);
		check(context.computeOnClient(c -> c.level.getRainLevel(1.0F)) < 0.01F, "Weather Changer: still shows rain");
		// Spielmechanik (Sog-Dreizack) fragt weiter das echte Wetter
		check(context.computeOnClient(c -> c.level.isRainingAt(c.player.blockPosition().above(2))),
			"Weather Changer: 'clear' hides the real rain from game mechanics (riptide)");
		context.runOnClient(c -> modules.setEnabled(weather, false));

		server.runCommand("weather clear");
		check(waitFor(context, 300, c -> c.level.getRainLevel(1.0F) < 0.01F), "Test setup: rain does not stop on the client");
		set(weather, "weather", WeatherChangerModule.Weather.RAIN);
		context.runOnClient(c -> modules.setEnabled(weather, true));
		context.waitTicks(3);
		check(context.computeOnClient(c -> c.level.getRainLevel(1.0F)) > 0.99F, "Weather Changer: shows no rain");
		check(!context.computeOnClient(c -> c.level.isRainingAt(c.player.blockPosition().above(2))),
			"Weather Changer: 'rain' makes game mechanics believe it rains (riptide)");
		context.runOnClient(c -> modules.setEnabled(weather, false));
		set(weather, "weather", WeatherChangerModule.Weather.CLEAR);
	}

	// ------------------------------------------------------------------ Lichtlevel

	private static void testLightLevel(ClientGameTestContext context, TestServerContext server, ModuleManager modules) {
		int x = 600;
		server.runCommand("time set midnight");
		server.runCommand("tp @p " + x + ".5 " + Y + " 0.5 -40 25");
		context.waitTicks(20);
		server.runCommand("setblock " + x + " " + Y + " -20 minecraft:torch");
		server.runCommand("setblock " + x + " " + Y + " 4 minecraft:rail");
		server.runCommand("setblock " + (x + 2) + " " + Y + " 4 minecraft:snow[layers=1]");
		server.runCommand("setblock " + (x + 4) + " " + (Y + 1) + " 4 minecraft:stone");
		server.runCommand("setblock " + (x + 6) + " " + Y + " 4 minecraft:stone_slab");
		server.runCommand("setblock " + (x + 8) + " " + Y + " 4 minecraft:water");
		// großes Dach: in der Mitte kommt kaum Himmelslicht an → dort können Monster auch am Tag spawnen
		server.runCommand("fill " + (x + 2) + " " + (Y + 3) + " 8 " + (x + 20) + " " + (Y + 3) + " 24 minecraft:stone");

		LightLevelModule light = modules.get(LightLevelModule.class);
		set(light, "range", 24.0);
		context.runOnClient(c -> modules.setEnabled(light, true));
		context.waitTicks(40); // Licht verteilen und einen ganzen Suchdurchlauf abwarten

		check(mark(context, light, x - 22, Y, 0) == 1, "Light Level: open ground in the west not marked");
		check(mark(context, light, x + 22, Y, 0) == 1, "Light Level: open ground in the east not marked (one side cut off)");
		check(mark(context, light, x, Y, 22) == 1 && mark(context, light, x + 14, Y, -24) == 1, "Light Level: north/south edge not marked");
		check(mark(context, light, x, Y, -19) == 0, "Light Level: marked a block next to a torch");
		check(mark(context, light, x, Y, 4) == 0, "Light Level: marked a rail (nothing spawns inside)");
		check(mark(context, light, x + 2, Y, 4) == 1, "Light Level: block under a snow layer not marked");
		check(mark(context, light, x + 4, Y, 4) == 0, "Light Level: marked a gap that is only one block high");
		check(mark(context, light, x + 6, Y, 4) == 0 && mark(context, light, x + 6, Y + 1, 4) == 0, "Light Level: marked a slab");
		check(mark(context, light, x + 8, Y, 4) == 0, "Light Level: marked water");
		check(mark(context, light, x + 11, Y, 16) == 2, "Light Level: dark place under a roof not marked red (" + mark(context, light, x + 11, Y, 16) + ")");
		check(mark(context, light, x + 4, Y + 4, 10) == 1, "Light Level: top of the roof not marked");
		int count = context.computeOnClient(c -> light.markCount());
		check(count > 2000 && count <= 3000, "Light Level: " + count + " marks");
		context.takeScreenshot("salami-100-light-level");

		// Fackel dazu: die Markierungen darum verschwinden nach dem nächsten Durchlauf
		server.runCommand("setblock " + (x - 5) + " " + Y + " 2 minecraft:torch");
		context.waitTicks(30);
		check(mark(context, light, x - 5, Y, 3) == 0, "Light Level: marks stay after placing a torch");
		set(light, "style", LightLevelModule.Style.FRAME);
		server.runCommand("tp @p " + x + ".5 " + Y + " 0.5 60 20");
		context.waitTicks(5);
		context.takeScreenshot("salami-100b-light-level-frame");
		set(light, "style", LightLevelModule.Style.CROSS);
		set(light, "range", 12.0);
		context.runOnClient(c -> modules.setEnabled(light, false));
		server.runCommand("time set day");
	}

	private static int mark(ClientGameTestContext context, LightLevelModule light, int x, int y, int z) {
		return context.computeOnClient(c -> light.markAt(x, y, z));
	}

	// ------------------------------------------------------------------ Randloses Vollbild

	/**
	 * Modul an/aus, während das Spiel schon im Vollbild läuft: der Wechsel muss sofort kommen. Ab 26.3
	 * macht Minecraft das randlose Fenster selbst; ohne echtes Vollbild (Testumgebung) wird übersprungen.
	 */
	private static void testBorderless(ClientGameTestContext context, ModuleManager modules) {
		//? if <26.3 {
		Module borderless = modules.get(dev.salamiclient.modules.client.BorderlessFullscreenModule.class);
		context.runOnClient(c -> c.getWindow().toggleFullScreen());
		context.waitTicks(10);
		boolean real = context.computeOnClient(c -> org.lwjgl.glfw.GLFW.glfwGetWindowMonitor(org.lwjgl.glfw.GLFW.glfwGetCurrentContext()) != 0L);
		if (!real) {
			SalamiClient.LOG.info("[Gametest] Borderless: kein echtes Vollbild in dieser Umgebung – übersprungen");
			context.runOnClient(c -> {
				if (c.getWindow().isFullscreen()) {
					c.getWindow().toggleFullScreen();
				}
			});
			context.waitTicks(10);
			return;
		}
		context.runOnClient(c -> modules.setEnabled(borderless, true));
		context.waitTicks(3);
		boolean windowed = context.computeOnClient(c -> org.lwjgl.glfw.GLFW.glfwGetWindowMonitor(org.lwjgl.glfw.GLFW.glfwGetCurrentContext()) == 0L);
		boolean stillFullscreen = context.computeOnClient(c -> c.getWindow().isFullscreen());
		context.runOnClient(c -> modules.setEnabled(borderless, false));
		context.waitTicks(3);
		boolean back = context.computeOnClient(c -> org.lwjgl.glfw.GLFW.glfwGetWindowMonitor(org.lwjgl.glfw.GLFW.glfwGetCurrentContext()) != 0L);
		context.runOnClient(c -> c.getWindow().toggleFullScreen());
		context.waitTicks(10);
		SalamiClient.LOG.info("[Gametest] Borderless: im echten Vollbild geprüft");
		check(windowed && stillFullscreen, "Borderless Fullscreen: enabling in fullscreen does not switch at once");
		check(back, "Borderless Fullscreen: disabling does not return to real fullscreen at once");
		//?}
	}

	// ------------------------------------------------------------------ Helfer

	/** Pixel in kräftigem Grün (die Test-Trefferfarbe). */
	private static long greenPixels(Path screenshot) {
		long count = 0;
		try (InputStream in = Files.newInputStream(screenshot); NativeImage image = NativeImage.read(in)) {
			for (int y = 0; y < image.getHeight(); y++) {
				for (int x = 0; x < image.getWidth(); x++) {
					int argb = image.getPixel(x, y);
					if ((argb >> 8 & 0xFF) > 150 && (argb >> 16 & 0xFF) < 60 && (argb & 0xFF) < 60) {
						count++;
					}
				}
			}
		} catch (IOException e) {
			throw new AssertionError("screenshot", e);
		}
		return count;
	}

	/** Anteil fast schwarzer Pixel. */
	private static double darkShare(Path screenshot) {
		long dark = 0;
		long all = 0;
		try (InputStream in = Files.newInputStream(screenshot); NativeImage image = NativeImage.read(in)) {
			for (int y = 0; y < image.getHeight(); y++) {
				for (int x = 0; x < image.getWidth(); x++) {
					int argb = image.getPixel(x, y);
					if ((argb >> 16 & 0xFF) < 40 && (argb >> 8 & 0xFF) < 40 && (argb & 0xFF) < 40) {
						dark++;
					}
					all++;
				}
			}
		} catch (IOException e) {
			throw new AssertionError("screenshot", e);
		}
		return (double) dark / all;
	}

	private static boolean waitFor(ClientGameTestContext context, int ticks, FailableFunction<Minecraft, Boolean, RuntimeException> condition) {
		for (int i = 0; i < ticks; i++) {
			if (context.computeOnClient(condition)) {
				return true;
			}
			context.waitTick();
		}
		return context.computeOnClient(condition);
	}

	private static Object get(Module module, String settingId) {
		for (Setting<?> setting : module.settings()) {
			if (setting.id().equals(settingId)) {
				return setting.get();
			}
		}
		throw new IllegalArgumentException(module.id() + " has no setting " + settingId);
	}

	@SuppressWarnings("unchecked")
	private static void set(Module module, String settingId, Object value) {
		for (Setting<?> setting : module.settings()) {
			if (setting.id().equals(settingId)) {
				((Setting<Object>) setting).set(value);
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
