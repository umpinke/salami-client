package dev.salamiclient.gametest;

import net.minecraft.world.entity.player.PlayerSkin;
import net.minecraft.core.ClientAsset;
import dev.salamiclient.config.SettingsProfiles;
import dev.salamiclient.capes.CapeShare;
import com.mojang.blaze3d.platform.InputConstants;
import dev.salamiclient.SalamiClient;
import dev.salamiclient.capes.SharedCapes;
import dev.salamiclient.capes.CapeLibrary;
import dev.salamiclient.capes.OfficialCapes;
import dev.salamiclient.cosmetics.HatCatalog;
import dev.salamiclient.emotes.EmoteCatalog;
import dev.salamiclient.gui.CosmeticsScreen;
import dev.salamiclient.gui.clickgui.ClickGuiScreen;
import dev.salamiclient.module.HudModule;
import dev.salamiclient.module.Module;
import dev.salamiclient.module.ModuleManager;
import dev.salamiclient.modules.client.GuiScaleModule;
import dev.salamiclient.modules.visual.CapesModule;
import dev.salamiclient.modules.visual.HatsModule;
import dev.salamiclient.modules.visual.MiniMeModule;
import dev.salamiclient.minime.MiniMeFollowers;
import dev.salamiclient.minime.MiniMeSkins;
import dev.salamiclient.modules.visual.InfoHudModule;
import dev.salamiclient.modules.visual.LiveTrackerModule;
import dev.salamiclient.modules.visual.ParticlesModule;
import dev.salamiclient.setting.Setting;
import com.mojang.authlib.GameProfile;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import net.fabricmc.fabric.api.client.gametest.v1.FabricClientGameTest;
import net.fabricmc.fabric.api.client.gametest.v1.context.ClientGameTestContext;
import net.fabricmc.fabric.api.client.gametest.v1.context.TestServerContext;
import net.fabricmc.fabric.api.client.gametest.v1.context.TestSingleplayerContext;
import net.minecraft.client.CameraType;
import net.minecraft.client.Minecraft;
import net.minecraft.client.player.RemotePlayer;
import net.minecraft.client.resources.language.I18n;
import net.minecraft.resources.Identifier;
import net.minecraft.world.phys.Vec3;
import org.apache.commons.lang3.function.FailableFunction;

import java.io.IOException;
import java.io.OutputStream;
import java.io.UncheckedIOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;

/**
 * Funktionstests der Visual-Module in einer echten Welt.
 * Szenen werden per Befehl aufgebaut; geprüft wird der Zustand auf dem Client.
 */
public final class SalamiModulesGameTest implements FabricClientGameTest {
	/** Standhöhe in der flachen Testwelt (Gras auf y=-61). */
	private static final int FEET_Y = -60;

	@Override
	public void runTest(ClientGameTestContext context) {
		if (!GametestCompat.selected(this)) {
			return;
		}
		ModuleManager modules = SalamiClient.get().modules();

		try (TestSingleplayerContext world = context.worldBuilder().create()) {
			GametestCompat.waitForChunksRender(world);
			TestServerContext server = world.getServer();

			testLiveTracker(context, server, modules);
			testParticles(context, server, modules);
			testCapes(context, server, modules);
			testHats(context, modules);
			testMiniMe(context, server, modules);
			testSharedCapes(context, modules);
			testLauncherLiveCapes(context);
			testGuiScale(context, modules);
		}
	}

	// ------------------------------------------------------------------ Oberfläche

	private static void testGuiScale(ClientGameTestContext context, ModuleManager modules) {
		Module gui = modules.get(GuiScaleModule.class);
		HudModule hud = modules.get(InfoHudModule.class);
		float before = context.computeOnClient(c -> hud.effectiveScale());
		set(gui, "hud_scale", 2.0);
		float after = context.computeOnClient(c -> hud.effectiveScale());
		check(Math.abs(after - before * 2) < 0.001f, "GUI scale: HUD scale " + before + " -> " + after);
		set(gui, "hud_scale", 1.0);

		set(gui, "clickgui_scale", 1.5);
		context.setScreen(() -> new ClickGuiScreen(modules, SalamiClient.get().config()));
		context.waitTicks(3);
		context.takeScreenshot("salami-14-clickgui-scaled");
		context.setScreen(() -> null);
		set(gui, "clickgui_scale", 1.0);

		// Größe direkt im Menü: Knopf „+“, Strg + Mausrad, Strg + 0, Strg + −
		context.setScreen(() -> new ClickGuiScreen(modules, SalamiClient.get().config()));
		context.waitTicks(2);
		double[] plus = context.computeOnClient(c -> {
			float ui = GuiScaleModule.clickGuiScale();
			int uiWidth = Math.round(c.getWindow().getGuiScaledWidth() / ui);
			int hudLeft = uiWidth - (c.font.width(I18n.get("salami.clickgui.hud_editor")) + 12) - 6;
			double toWindow = c.getWindow().getGuiScale() * ui;
			return new double[] {(hudLeft - 4 - 7) * toWindow, (ClickGuiScreen.barTop() + ClickGuiScreen.BAR_H / 2.0) * toWindow};
		});
		context.getInput().setCursorPos(plus[0], plus[1]);
		context.getInput().pressMouse(InputConstants.MOUSE_BUTTON_LEFT);
		context.waitTick();
		checkClickGuiScale(context, 1.1f, "+ button");
		context.runOnClient(c -> c.getToastManager().clear()); // Rezept-Meldung liegt sonst über den Knöpfen
		context.getInput().setCursorPos(plus[0] - 200, plus[1] + 200);
		context.waitTick();
		context.takeScreenshot("salami-15-clickgui-size-buttons");
		context.getInput().setCursorPos(plus[0], plus[1]);

		context.getInput().holdControl();
		context.getInput().scroll(1);
		context.waitTick();
		checkClickGuiScale(context, 1.2f, "Ctrl + scroll");
		context.getInput().pressKey(InputConstants.KEY_0);
		context.waitTick();
		checkClickGuiScale(context, 1.0f, "Ctrl + 0");
		context.getInput().pressKey(InputConstants.KEY_MINUS);
		context.waitTick();
		checkClickGuiScale(context, 0.9f, "Ctrl + -");
		context.getInput().releaseControl();
		context.setScreen(() -> null);
		set(gui, "clickgui_scale", 1.0);
	}

	private static void checkClickGuiScale(ClientGameTestContext context, float expected, String via) {
		float actual = context.computeOnClient(c -> GuiScaleModule.clickGuiScale());
		check(Math.abs(actual - expected) < 0.001f, "GUI scale via " + via + ": expected " + expected + ", got " + actual);
	}

	// ------------------------------------------------------------------ Partikel

	private static void testParticles(ClientGameTestContext context, TestServerContext server, ModuleManager modules) {
		server.runCommand("tp @p 90.5 " + FEET_Y + " 0.5 180 0");
		context.waitTicks(3);
		Module particles = modules.get(ParticlesModule.class);
		set(particles, "explosions", true);
		String spawn = "particle minecraft:explosion 90.5 " + (FEET_Y + 1) + " -2.5 0.5 0.5 0.5 0 20 force";

		context.runOnClient(c -> modules.setEnabled(particles, true));
		context.runOnClient(c -> c.particleEngine.clearParticles());
		server.runCommand(spawn);
		context.waitTicks(3);
		int hidden = context.computeOnClient(GametestCompat::particleCount);

		context.runOnClient(c -> modules.setEnabled(particles, false));
		context.runOnClient(c -> c.particleEngine.clearParticles());
		server.runCommand(spawn);
		context.waitTicks(3);
		int shown = context.computeOnClient(GametestCompat::particleCount);

		check(shown >= 10, "Particles: test setup spawned only " + shown + " explosion particles");
		check(hidden == 0, "Particles: " + hidden + " explosion particles were not hidden");
	}

	// ------------------------------------------------------------------ Capes

	/** Neon-Cape: gemalt und animiert, die Textur heißt {@code cape/neon/…}. */
	private static boolean neonCape(Identifier texture) {
		return texture.getNamespace().equals("salami") && texture.getPath().startsWith("cape/neon/");
	}

	private static void testCapes(ClientGameTestContext context, TestServerContext server, ModuleManager modules) {
		Module capes = modules.get(CapesModule.class);
		set(capes, "cape", CapesModule.Cape.NEON);
		context.runOnClient(c -> modules.setEnabled(capes, true));
		// das Cape wird erst gemalt – das dauert ein paar Zehntelsekunden
		check(waitFor(context, 200, c -> c.player.getSkin().cape() != null
				&& neonCape(c.player.getSkin().cape().texturePath())),
			"Capes: own player has no salami cape");
		context.runOnClient(c -> c.options.setCameraType(CameraType.THIRD_PERSON_BACK));
		context.waitTicks(5);
		context.takeScreenshot("salami-10-cape");

		// Elytra mit Cape-Design: normale Elytra-Form, nur andere Textur
		server.runCommand("item replace entity @p armor.chest with minecraft:elytra");
		context.waitTicks(5);
		check(context.computeOnClient(c -> c.player.getSkin().elytra() != null
				&& neonCape(c.player.getSkin().elytra().texturePath())),
			"Capes: elytra does not use the cape texture");
		context.takeScreenshot("salami-10b-elytra-salami");
		// eigenes HD-Cape (512x256) – hier die Vorlage aus dem Launcher
		java.nio.file.Path template = capeTemplate();
		set(capes, "cape", CapesModule.Cape.LAUNCHER);
		System.setProperty("salami.cape", template.toString());
		context.waitTicks(5);
		context.takeScreenshot("salami-10c-elytra-template");
		System.clearProperty("salami.cape");
		set(capes, "cape", CapesModule.Cape.NEON);
		server.runCommand("item replace entity @p armor.chest with minecraft:air");
		context.runOnClient(c -> c.options.setCameraType(CameraType.FIRST_PERSON));

		// Auswahl aus dem Launcher (-Dsalami.cape)
		set(capes, "cape", CapesModule.Cape.LAUNCHER);
		System.setProperty("salami.cape", "builtin:prism");
		check(capeIs(context, "prism"),
			"Capes: launcher selection builtin:prism not applied");
		System.setProperty("salami.cape", "none");
		check(context.computeOnClient(c -> c.player.getSkin().cape() == null
				|| !c.player.getSkin().cape().texturePath().getNamespace().equals("salami")),
			"Capes: launcher selection none still shows a salami cape");

		// Alte Config mit festem Cape: die Launcher-Auswahl muss trotzdem gelten …
		set(capes, "cape", CapesModule.Cape.PRISM);
		System.setProperty("salami.cape", "builtin:dragon"); // entferntes Cape → Neon
		check(capeIs(context, "neon"), "Capes: config cape overrides the launcher selection");
		check(context.computeOnClient(c -> capes.settings().stream()
				.anyMatch(s -> s.id().equals("cape") && s.get() == CapesModule.Cape.LAUNCHER)),
			"Capes: mode was not switched to LAUNCHER");
		// … und im Spiel umstellen geht danach weiterhin
		set(capes, "cape", CapesModule.Cape.PRISM);
		check(capeIs(context, "prism"), "Capes: changing the cape in game after launch has no effect");
		set(capes, "cape", CapesModule.Cape.LAUNCHER);
		System.clearProperty("salami.cape");
	}

	/**
	 * Andere Salami-Spieler: ein Mini-Cape-Server liefert für zwei fremde Spieler ein
	 * mitgeliefertes und ein (freigegebenes) eigenes Cape – der Mod muss beide anzeigen und
	 * Wechsel über die Live-Verbindung sofort übernehmen. Derselbe Server liefert auch die Kataloge:
	 * ein neuer Hut und ein offizielles Cape kommen ohne Update an.
	 */
	private static void testSharedCapes(ClientGameTestContext context, ModuleManager modules) {
		UUID builtinPlayer = UUID.fromString("0f1e2d3c-4b5a-4978-8796-a5b4c3d2e1f0");
		UUID customPlayer = UUID.fromString("11111111-2222-4333-8444-555555555555");
		UUID unknownPlayer = UUID.fromString("22222222-3333-4444-8555-666666666666");
		String customId = "ab".repeat(32);
		// Was der Server gerade für jeden Spieler meldet (wie capes.json auf dem echten Server)
		Map<UUID, String> visible = new ConcurrentHashMap<>();
		visible.put(builtinPlayer, "{\"builtin\":\"prism\"}");
		visible.put(customPlayer, "{\"id\":\"" + customId + "\"}");
		BlockingQueue<String> events = new LinkedBlockingQueue<>();
		AtomicBoolean live = new AtomicBoolean();
		AtomicBoolean stopped = new AtomicBoolean();
		// Kataloge, wie sie der Server aus hats.json und official-capes.json ausliefert
		String snapback = "{\"id\":\"snapback\",\"names\":{\"en_us\":\"Snapback\"},\"parts\":[{\"color\":\"#ecbe3a\",\"boxes\":[[-4.5,-9.5,-4.5,9,2,9]]}]}";
		String wizard = "{\"id\":\"wizard\",\"names\":{\"en_us\":\"Wizard hat\"},\"parts\":[{\"color\":\"#4b2a9e\",\"boxes\":[[-6,-8.75,-6,12,0.75,12],[-3,-13,-3,6,4.25,6]]}]}";
		String ghost = "{\"id\":\"ghost\",\"names\":{\"en_us\":\"Ghost\"},\"anchor\":\"shoulder\",\"scale\":0.5,\"parts\":[{\"color\":\"#f4f6ff\",\"boxes\":[[-2.5,-6,-2.5,5,6,5]]}]}";
		AtomicReference<String> hats = new AtomicReference<>("{\"version\":\"h1\",\"hats\":[" + snapback + "," + wizard + "]}");
		AtomicReference<String> official = new AtomicReference<>("{\"version\":\"c0\",\"capes\":[]}");
		ExecutorService handlers = Executors.newCachedThreadPool();
		HttpServer http;
		try {
			byte[] customPng = Files.readAllBytes(capeTemplate());
			// Breite und Höhe stehen im PNG-Kopf
			java.nio.ByteBuffer header = java.nio.ByteBuffer.wrap(customPng, 16, 8);
			official.set("{\"version\":\"c1\",\"capes\":[{\"id\":\"frost\",\"names\":{\"en_us\":\"Frost\",\"de_de\":\"Frost\"},\"cape\":\"" + customId
				+ "\",\"width\":" + header.getInt() + ",\"height\":" + header.getInt() + "}]}");
			http = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
			http.setExecutor(handlers); // die Live-Verbindung bleibt offen und darf andere Anfragen nicht blockieren
			http.createContext("/v1/hats/catalog", exchange -> respond(exchange, 200, "application/json", hats.get().getBytes(StandardCharsets.UTF_8)));
			http.createContext("/v1/capes/catalog", exchange -> respond(exchange, 200, "application/json", official.get().getBytes(StandardCharsets.UTF_8)));
			http.createContext("/v1/capes/lookup", exchange -> {
				StringBuilder json = new StringBuilder("{\"capes\":{");
				visible.forEach((uuid, cape) -> json.append(json.length() > 10 ? "," : "").append('"').append(uuid).append("\":").append(cape));
				respond(exchange, 200, "application/json", json.append("}}").toString().getBytes(StandardCharsets.UTF_8));
			});
			http.createContext("/v1/capes/img/" + customId + ".png", exchange -> respond(exchange, 200, "image/png", customPng));
			http.createContext("/v1/capes/events", exchange -> {
				exchange.getResponseHeaders().set("Content-Type", "text/event-stream");
				exchange.sendResponseHeaders(200, 0);
				try (OutputStream out = exchange.getResponseBody()) {
					out.write(": verbunden\n\n".getBytes(StandardCharsets.UTF_8));
					out.flush();
					live.set(true);
					while (!stopped.get()) {
						String event = events.poll(100, TimeUnit.MILLISECONDS);
						if (event != null) {
							out.write(("data: " + event + "\n\n").getBytes(StandardCharsets.UTF_8));
							out.flush();
						}
					}
				} catch (InterruptedException e) {
					Thread.currentThread().interrupt();
				} catch (IOException ignored) {
					// Mod hat die Verbindung geschlossen
				}
			});
			// Teilen des eigenen Capes (Challenge) gibt es hier nicht – kein Mojang-Login im Test
			http.createContext("/", exchange -> respond(exchange, 404, "application/json", "{\"error\":\"nicht gefunden\"}".getBytes(StandardCharsets.UTF_8)));
			http.start();
		} catch (IOException e) {
			throw new UncheckedIOException(e);
		}
		System.setProperty("salami.capes.url", "http://127.0.0.1:" + http.getAddress().getPort());
		try {
			Module capes = modules.get(CapesModule.class);
			set(capes, "others", true);
			RemotePlayer[] others = context.computeOnClient(c -> new RemotePlayer[] {
				new RemotePlayer(c.level, new GameProfile(builtinPlayer, "Salamitester")),
				new RemotePlayer(c.level, new GameProfile(customPlayer, "Pepper_99")),
				new RemotePlayer(c.level, new GameProfile(unknownPlayer, "KeinSalami")),
			});
			Identifier custom = Identifier.fromNamespaceAndPath("salami", "cape/shared/" + customId);
			check(waitFor(context, 200, c -> painted(capePath(others[0]), "prism") && capePath(others[1]).equals(custom)),
				"Shared capes: other players' capes not shown (" + context.computeOnClient(c -> capePath(others[0]) + ", " + capePath(others[1])) + ")");
			check(context.computeOnClient(c -> capePath(others[2]).getNamespace().equals("minecraft")),
				"Shared capes: player without Salami cape got one");

			// Live: Wechsel kommen ohne neue Abfrage innerhalb einer Sekunde an
			check(waitFor(context, 100, c -> live.get()), "Shared capes: no live connection to the cape server");
			context.waitTicks(5);
			visible.put(builtinPlayer, "{\"builtin\":\"neon\"}");
			events.add("{\"uuid\":\"" + builtinPlayer + "\",\"cape\":{\"builtin\":\"neon\"}}");
			check(waitFor(context, 200, c -> painted(capePath(others[0]), "neon")),
				"Shared capes: live change to board not applied (" + context.computeOnClient(c -> capePath(others[0])) + ")");
			visible.remove(customPlayer);
			events.add("{\"uuid\":\"" + customPlayer + "\",\"cape\":null}");
			check(waitFor(context, 20, c -> !capePath(others[1]).getNamespace().equals("salami")),
				"Shared capes: live removal not applied");

			set(capes, "others", false);
			check(context.computeOnClient(c -> !capePath(others[0]).getNamespace().equals("salami")),
				"Shared capes: still shown with 'others' off");
			set(capes, "others", true);

			testCatalogsOverNetwork(context, capes, builtinPlayer, visible, events, hats, snapback, wizard, ghost);

			// ohne Cape-Server (Launcher ohne Adresse): keine fremden Salami-Capes, Cache wird geleert
			System.clearProperty("salami.capes.url");
			check(context.computeOnClient(c -> !capePath(others[0]).getNamespace().equals("salami")),
				"Shared capes: still shown without a cape server");
		} finally {
			System.clearProperty("salami.capes.url");
			stopped.set(true);
			http.stop(0);
			handlers.shutdownNow();
			// wieder die mitgelieferten Listen, für die Tests danach
			context.runOnClient(c -> {
				HatCatalog.clearRemote();
				OfficialCapes.clearRemote();
				EmoteCatalog.clearRemote();
			});
		}
	}

	/**
	 * Kataloge über das Netz (der Mini-Server von {@link #testSharedCapes} läuft): Beim Verbinden holt
	 * das Spiel Hüte und offizielle Capes, ein Mitspieler trägt einen Hut, den die Mod nicht kennt,
	 * eine Live-Meldung lädt den Katalog neu, und ein Klick im Menü holt ein offizielles Cape vom
	 * Server zu den eigenen Capes und zieht es an.
	 */
	private static void testCatalogsOverNetwork(ClientGameTestContext context, Module capes, UUID otherPlayer, Map<UUID, String> visible,
			BlockingQueue<String> events, AtomicReference<String> hats, String snapback, String wizard, String ghost) {
		check(waitFor(context, 200, c -> HatCatalog.get("wizard") != null && OfficialCapes.get("frost") != null),
			"Catalogs: hats and official capes not loaded from the cape server");
		check(context.computeOnClient(c -> HatCatalog.all().size()) == 2, "Catalogs: server hat list not applied");

		// ein Mitspieler trägt den neuen Hut und einen Gürtel
		visible.put(otherPlayer, "{\"builtin\":\"neon\",\"hat\":\"wizard\",\"belt\":\"katana\"}");
		events.add("{\"uuid\":\"" + otherPlayer + "\",\"cape\":{\"builtin\":\"neon\",\"hat\":\"wizard\",\"belt\":\"katana\"}}");
		check(waitFor(context, 20, c -> "wizard".equals(SharedCapes.hatOf(otherPlayer))), "Catalogs: new hat of another player not received");
		check("katana".equals(context.computeOnClient(c -> SharedCapes.beltOf(otherPlayer))), "Catalogs: belt of another player not received");
		// mehrere Teile zugleich: die Listen gelten, die Felder daneben sind für ältere Spiele
		String many = "{\"hat\":\"wizard\",\"belt\":\"katana\",\"buddy\":{\"id\":\"dino_buddy\",\"place\":\"follow\"},"
			+ "\"hats\":[\"wizard\",\"snapback\"],\"belts\":[\"katana\",\"scarf\",\"backpack\"],"
			+ "\"buddies\":[{\"id\":\"dino_buddy\",\"place\":\"follow\"},{\"id\":\"drone_buddy\",\"place\":\"hand\"}]}";
		visible.put(otherPlayer, many);
		events.add("{\"uuid\":\"" + otherPlayer + "\",\"cape\":" + many + "}");
		check(waitFor(context, 20, c -> SharedCapes.hatsOf(otherPlayer).equals(List.of("wizard", "snapback"))), "Catalogs: several hats of another player not received");
		check(context.computeOnClient(c -> SharedCapes.beltsOf(otherPlayer)).equals(List.of("katana", "scarf", "backpack")), "Catalogs: several belts of another player not received");
		check(context.computeOnClient(c -> SharedCapes.buddiesOf(otherPlayer)).equals(List.of(new SharedCapes.SharedBuddy("dino_buddy", "follow"),
			new SharedCapes.SharedBuddy("drone_buddy", "hand"))), "Catalogs: several buddies of another player not received");
		// ein älteres Spiel oder ein älterer Server: ohne Listen gelten wieder die einzelnen Felder
		String single = "{\"hat\":\"wizard\",\"buddy\":{\"id\":\"drone_buddy\",\"place\":\"head\"}}";
		visible.put(otherPlayer, single);
		events.add("{\"uuid\":\"" + otherPlayer + "\",\"cape\":" + single + "}");
		check(waitFor(context, 20, c -> SharedCapes.hatsOf(otherPlayer).equals(List.of("wizard")) && SharedCapes.beltsOf(otherPlayer).isEmpty()
			&& SharedCapes.buddiesOf(otherPlayer).equals(List.of(new SharedCapes.SharedBuddy("drone_buddy", "head")))),
			"Catalogs: single fields of an older game not received");

		// nur ein Hut: das Mojang-Cape bleibt. Mit Salami-Cape geht dieses vor, auch wenn sein Bild (noch) fehlt
		check(waitFor(context, 1, c -> mojangShown(c, otherPlayer)), "Catalogs: Mojang cape of another player is missing");
		String missing = "{\"id\":\"" + "f".repeat(64) + "\"}";
		visible.put(otherPlayer, missing);
		events.add("{\"uuid\":\"" + otherPlayer + "\",\"cape\":" + missing + "}");
		check(waitFor(context, 20, c -> !mojangShown(c, otherPlayer)), "Catalogs: the Mojang cape covers the Salami cape of another player");

		// der Server meldet eine Änderung: der Katalog wird neu geholt, ohne Neustart
		hats.set("{\"version\":\"h2\",\"hats\":[" + snapback + "," + wizard + "," + ghost + "]}");
		events.add("{\"catalog\":\"h2\",\"kind\":\"hats\"}");
		check(waitFor(context, 200, c -> HatCatalog.get("ghost") != null), "Catalogs: change announced by the server not loaded");

		// offizielles Cape: die Vorschau lädt vom Server
		OfficialCapes.Cape frost = context.computeOnClient(c -> OfficialCapes.get("frost"));
		check(waitFor(context, 100, c -> OfficialCapes.preview(frost) != null), "Catalogs: preview of the official cape not loaded");

		// ein Klick im Menü holt es zu den eigenen Capes (im Launcher-Ordner) und zieht es an
		Object modeBefore = setting(capes, "cape").get();
		java.nio.file.Path dir;
		try {
			dir = Files.createTempDirectory("salami-capes-official");
		} catch (IOException e) {
			throw new UncheckedIOException(e);
		}
		System.setProperty("salami.capes.dir", dir.toString());
		try {
			context.setScreen(() -> new CosmeticsScreen(null));
			context.waitTicks(2);
			for (int i = 0; i < 5; i++) {
				context.getInput().scroll(-1);
			}
			context.waitTicks(2);
			context.takeScreenshot("salami-13c-cosmetics-official-cape");
			context.runOnClient(c -> ((CosmeticsScreen) c.screen).pick("official:frost"));
			String ownId = OfficialCapes.ownId(frost);
			check(waitFor(context, 100, c -> ownId.equals(CapeLibrary.selected(dir))), "Catalogs: official cape not equipped from the menu");
			check(context.computeOnClient(c -> CapeLibrary.ownCapes(dir).size()) == 1 && Files.isRegularFile(dir.resolve(ownId + ".png")),
				"Catalogs: official cape not stored with the own capes");
			check(waitFor(context, 40, c -> ownCape(c).equals(Identifier.fromNamespaceAndPath("salami", "cape/custom"))),
				"Catalogs: official cape is not worn (" + context.computeOnClient(SalamiModulesGameTest::ownCape) + ")");
			// noch ein Klick: nichts wird doppelt geholt
			context.runOnClient(c -> ((CosmeticsScreen) c.screen).pick("official:frost"));
			context.waitTicks(25); // das Menü liest die Auswahl einmal pro Sekunde
			check(context.computeOnClient(c -> CapeLibrary.ownCapes(dir).size()) == 1, "Catalogs: official cape stored twice");
			context.takeScreenshot("salami-13d-cosmetics-official-equipped");
			context.setScreen(() -> null);
		} finally {
			System.clearProperty("salami.capes.dir");
			set(capes, "cape", modeBefore);
			try (var files = Files.list(dir)) {
				for (java.nio.file.Path file : files.toList()) {
					Files.deleteIfExists(file);
				}
				Files.deleteIfExists(dir);
			} catch (IOException ignored) {
				// Temp-Ordner
			}
		}
	}

	private static Setting<?> setting(Module module, String settingId) {
		for (Setting<?> setting : module.settings()) {
			if (setting.id().equals(settingId)) {
				return setting;
			}
		}
		throw new IllegalArgumentException(module.id() + " has no setting " + settingId);
	}

	/**
	 * Launcher live: im Launcher ein anderes Cape wählen, während das Spiel läuft – salami-core
	 * liest capes.json aus dem Launcher-Ordner ({@code -Dsalami.capes.dir}) und wechselt sofort.
	 */
	private static void testLauncherLiveCapes(ClientGameTestContext context) {
		java.nio.file.Path dir;
		try {
			dir = Files.createTempDirectory("salami-capes-live");
			java.nio.file.Path template = capeTemplate();
			Files.copy(template, dir.resolve("meins.png"));
		} catch (IOException e) {
			throw new UncheckedIOException(e);
		}
		System.setProperty("salami.capes.dir", dir.toString());
		try {
			writeCapeStore(dir, "\"builtin:prism\"", 1);
			check(waitFor(context, 200, c -> painted(ownCape(c), "prism")),
				"Launcher live: selection prism not applied");
			writeCapeStore(dir, "\"builtin:board\"", 2);
			check(waitFor(context, 200, c -> painted(ownCape(c), "neon")),
				"Launcher live: switching to neon while playing has no effect");
			writeCapeStore(dir, "\"meins\"", 3);
			check(waitFor(context, 40, c -> ownCape(c).equals(Identifier.fromNamespaceAndPath("salami", "cape/custom"))),
				"Launcher live: own cape from the launcher not applied (" + context.computeOnClient(SalamiModulesGameTest::ownCape) + ")");
			// Ohne Freigabe (hier gar kein Cape-Server) trägt man ein eigenes Bild nicht – auch nicht selbst
			System.setProperty(SharedCapes.REQUIRE_APPROVAL_PROPERTY, "true");
			try {
				check(waitFor(context, 20, c -> !ownCape(c).getNamespace().equals("salami")),
					"Launcher live: own cape is shown before it was approved (" + context.computeOnClient(SalamiModulesGameTest::ownCape) + ")");
				check(waitFor(context, 1, c -> !mojangShown(c, c.player.getUUID())), "Launcher live: the Mojang cape shows while the own cape is checked");
				// früher schon freigegeben: gilt ab dem Spielstart, auch ohne Antwort vom Server
				String oldProfiles = System.getProperty(SettingsProfiles.DIR_PROPERTY);
				java.nio.file.Path profiles = Files.createDirectory(dir.resolve("profiles"));
				UUID account = context.computeOnClient(c -> c.getUser().getProfileId());
				Files.writeString(profiles.resolve("approved-capes"), account + " " + CapeShare.png(Files.readAllBytes(dir.resolve("meins.png"))).key() + " " + "a".repeat(64) + "\n");
				System.setProperty(SettingsProfiles.DIR_PROPERTY, profiles.toString());
				try {
					check(waitFor(context, 20, c -> ownCape(c).equals(Identifier.fromNamespaceAndPath("salami", "cape/custom"))),
						"Launcher live: a cape approved earlier is missing without an answer from the server");
				} finally {
					if (oldProfiles == null) {
						System.clearProperty(SettingsProfiles.DIR_PROPERTY);
					} else {
						System.setProperty(SettingsProfiles.DIR_PROPERTY, oldProfiles);
					}
					Files.deleteIfExists(profiles.resolve("approved-capes"));
					Files.deleteIfExists(profiles);
				}
			} catch (IOException e) {
				throw new UncheckedIOException(e);
			} finally {
				System.clearProperty(SharedCapes.REQUIRE_APPROVAL_PROPERTY);
			}
			check(waitFor(context, 20, c -> ownCape(c).equals(Identifier.fromNamespaceAndPath("salami", "cape/custom"))),
				"Launcher live: own cape missing again in the development environment");
			writeCapeStore(dir, "null", 4);
			check(waitFor(context, 40, c -> !ownCape(c).getNamespace().equals("salami")),
				"Launcher live: 'no cape' still shows a salami cape");
			check(waitFor(context, 1, c -> mojangShown(c, c.player.getUUID())), "Launcher live: 'no cape' hides the Mojang cape");

			// Cosmetics im Spiel: anlegen und hochladen landen in derselben capes.json wie im Launcher
			try {
				context.runOnClient(c -> CapeLibrary.select(dir, "builtin:neon"));
				check(waitFor(context, 200, c -> painted(ownCape(c), "neon")),
					"Cosmetics: equipping a built-in cape from the game has no effect");
				CapeLibrary.OwnCape uploaded = context.computeOnClient(c -> CapeLibrary.add(dir, capeTemplate()));
				check(context.computeOnClient(c -> CapeLibrary.ownCapes(dir).stream().anyMatch(own -> own.id().equals(uploaded.id()))),
					"Cosmetics: uploaded cape missing from the launcher store");
				context.runOnClient(c -> CapeLibrary.select(dir, uploaded.id()));
				check(waitFor(context, 10, c -> ownCape(c).equals(Identifier.fromNamespaceAndPath("salami", "cape/custom"))),
					"Cosmetics: uploaded cape not applied (" + context.computeOnClient(SalamiModulesGameTest::ownCape) + ")");
				check(context.computeOnClient(c -> uploaded.id().equals(CapeLibrary.selected(dir))), "Cosmetics: selection not stored");
				boolean rejected = context.computeOnClient(c -> {
					java.nio.file.Path wrong = dir.resolve("falsch.png");
					Files.write(wrong, new byte[] {1, 2, 3});
					try {
						CapeLibrary.add(dir, wrong);
						return false;
					} catch (CapeLibrary.InvalidCapeException e) {
						return true;
					}
				});
				check(rejected, "Cosmetics: a broken image was accepted");
				context.setScreen(() -> new CosmeticsScreen(null));
				context.waitTicks(20);
				context.takeScreenshot("salami-13-cosmetics");
				// ganz nach unten: die letzte Reihe ist vollständig zu sehen, nichts halb abgeschnitten
				for (int i = 0; i < 5; i++) {
					context.getInput().scroll(-1);
				}
				context.waitTicks(2);
				context.takeScreenshot("salami-13b-cosmetics-bottom");
				context.setScreen(() -> null);
			} catch (Exception e) {
				throw new RuntimeException("Cosmetics test failed", e);
			}
		} finally {
			System.clearProperty("salami.capes.dir");
			try (var files = Files.list(dir)) {
				for (java.nio.file.Path file : files.toList()) {
					Files.deleteIfExists(file);
				}
				Files.deleteIfExists(dir);
			} catch (IOException ignored) {
				// Temp-Ordner
			}
		}
	}

	/** Ein gültiges Cape-Bild, 512 x 256. */
	private static java.nio.file.Path capeTemplate() {
		var image = new java.awt.image.BufferedImage(512, 256, java.awt.image.BufferedImage.TYPE_INT_ARGB);
		for (int y = 0; y < image.getHeight(); y++) {
			for (int x = 0; x < image.getWidth(); x++) {
				image.setRGB(x, y, 0xFF8A1018 | x / 4 << 8);
			}
		}
		try {
			java.nio.file.Path file = Files.createTempFile("salami-cape", ".png");
			file.toFile().deleteOnExit();
			javax.imageio.ImageIO.write(image, "png", file.toFile());
			return file;
		} catch (IOException e) {
			throw new UncheckedIOException(e);
		}
	}

	/** capes.json wie der Launcher sie schreibt; Änderungszeit ausdrücklich weiterzählen. */
	private static void writeCapeStore(java.nio.file.Path dir, String selected, int step) {
		java.nio.file.Path store = dir.resolve("capes.json");
		String json = "{\"selected\":" + selected + ",\"capes\":[{\"id\":\"meins\",\"name\":\"Meins\",\"created\":\"2026-10-25T00:00:00Z\"}]}";
		try {
			Files.writeString(store, json);
			Files.setLastModifiedTime(store, java.nio.file.attribute.FileTime.fromMillis(System.currentTimeMillis() + step * 10_000L));
		} catch (IOException e) {
			throw new UncheckedIOException(e);
		}
	}

	private static final ClientAsset.Texture MOJANG_CAPE = new ClientAsset.ResourceTexture(Identifier.withDefaultNamespace("test/mojang_cape"));

	/** Ob von einem Spieler, der auch ein Cape von Mojang hat, dieses zu sehen ist. */
	private static boolean mojangShown(Minecraft c, UUID player) {
		PlayerSkin skin = c.player.getSkin();
		PlayerSkin shown = CapesModule.apply(player, new PlayerSkin(skin.body(), MOJANG_CAPE, null, skin.model(), skin.secure()));
		return MOJANG_CAPE.equals(shown.cape());
	}

	/** Cape-Textur des eigenen Spielers; ohne Cape {@code minecraft:none}. */
	private static Identifier ownCape(Minecraft c) {
		var cape = c.player.getSkin().cape();
		return cape == null ? Identifier.withDefaultNamespace("none") : cape.texturePath();
	}

	/** Cape-Textur eines Spielers; ohne Cape {@code minecraft:none}. */
	private static Identifier capePath(RemotePlayer player) {
		var cape = player.getSkin().cape();
		return cape == null ? Identifier.withDefaultNamespace("none") : cape.texturePath();
	}

	private static void respond(HttpExchange exchange, int status, String type, byte[] body) throws IOException {
		exchange.getResponseHeaders().set("Content-Type", type);
		exchange.sendResponseHeaders(status, body.length);
		try (OutputStream out = exchange.getResponseBody()) {
			out.write(body);
		}
	}

	/** Ob der eigene Spieler dieses mitgelieferte Cape trägt (gemalte brauchen beim ersten Mal einen Moment). */
	private static boolean capeIs(ClientGameTestContext context, String name) {
		return waitFor(context, 200, c -> painted(ownCape(c), name));
	}

	/** Textur eines gemalten Capes: {@code salami:cape/<name>/<Nummer>} (siehe {@code AnimatedCapes}). */
	private static boolean painted(Identifier texture, String name) {
		return texture.getNamespace().equals("salami") && texture.getPath().startsWith("cape/" + name + "/");
	}

	// ------------------------------------------------------------------ Hüte

	/** Ein Hut: trägt man ihn, wird er geteilt und von vorne gezeigt. */
	private static void testHats(ClientGameTestContext context, ModuleManager modules) {
		Module hats = modules.get(HatsModule.class);
		set(hats, "hat", "beanie");
		context.runOnClient(c -> {
			modules.setEnabled(hats, true);
			c.options.setCameraType(CameraType.THIRD_PERSON_FRONT);
		});
		context.waitTicks(5);
		check(context.computeOnClient(c -> {
			dev.salamiclient.cosmetics.Hat worn = HatsModule.hatOf(c.player.getId());
			return worn != null && worn.id().equals("beanie");
		}), "Hats: own player does not wear the beanie");
		check("beanie".equals(HatsModule.sharedHat()), "Hats: beanie is not shared");
		context.takeScreenshot("salami-10d-hat");
		context.runOnClient(c -> c.options.setCameraType(CameraType.FIRST_PERSON));
		// Einstellungen aus älteren Versionen (Auswahl groß geschrieben, keine als NONE) gelten weiter
		set(hats, "hat", "BEANIE");
		check("beanie".equals(HatsModule.sharedHat()), "Hats: old upper-case setting is not understood");
		set(hats, "hat", "NONE");
		check(HatsModule.sharedHat() == null, "Hats: old setting NONE is not understood");
		set(hats, "hat", "");
		check(HatsModule.sharedHat() == null, "Hats: hat still shared after taking it off");
		check(context.computeOnClient(c -> HatsModule.hatOf(c.player.getId()) == null), "Hats: hat still shown after taking it off");
	}

	// ------------------------------------------------------------------ Mini Me

	/** Mini Me mit dem Skin eines Namens: läuft hinterher, sitzt auf Kopf und Schulter, hängt an der Hand. */
	private static void testMiniMe(ClientGameTestContext context, TestServerContext server, ModuleManager modules) {
		MiniMeModule mini = modules.get(MiniMeModule.class);
		float[] before = context.computeOnClient(c -> new float[] {(float) c.player.getX(), (float) c.player.getY(), (float) c.player.getZ(), c.player.getYRot()});
		server.runCommand("tp @p 120.5 " + FEET_Y + " 0.5 180 0");
		context.waitTicks(5);
		context.runOnClient(c -> {
			mini.setName("Notch");
			mini.setPlace(MiniMeModule.Place.FOLLOW);
			modules.setEnabled(mini, true);
			c.options.setCameraType(CameraType.THIRD_PERSON_FRONT);
		});
		// Skin von Mojang laden (braucht Netz; ohne Netz bleibt es beim Standard-Skin)
		for (int i = 0; i < 300 && context.computeOnClient(c -> MiniMeSkins.state("Notch")) == MiniMeSkins.State.LOADING; i++) {
			context.waitTicks(1);
		}
		MiniMeSkins.State loaded = context.computeOnClient(c -> MiniMeSkins.state("Notch"));
		if (loaded != MiniMeSkins.State.READY) {
			System.out.println("[salami-test] Mini Me: skin of Notch not loaded (" + loaded + "), default skin is shown");
		}
		MiniMeModule.Wish own = MiniMeModule.own();
		check(own != null && own.name().equals("Notch") && own.place() == MiniMeModule.Place.FOLLOW, "Mini Me: own wish missing");
		check(context.computeOnClient(c -> MiniMeModule.of(c.player)) != null, "Mini Me: own player has no Mini Me");
		// von hinten: das Mini Me steht schräg hinter dem Spieler
		context.runOnClient(c -> {
			c.options.setCameraType(CameraType.THIRD_PERSON_BACK);
			c.gui.getChat().clearMessages(false); // Chat und Meldungen verdecken sonst das Mini Me
			c.getToastManager().clear();
		});
		context.waitTicks(20);
		context.takeScreenshot("salami-10e-minime-follow");
		testMiniMeFollow(context, server);
		server.runCommand(String.format(java.util.Locale.ROOT, "tp @p %.3f %.3f %.3f %.1f 0", before[0], before[1], before[2], before[3]));
		context.waitTicks(5);
		context.runOnClient(c -> c.options.setCameraType(CameraType.THIRD_PERSON_FRONT));

		String[] shots = {"head", "shoulder", "hand"};
		MiniMeModule.Place[] places = {MiniMeModule.Place.HEAD, MiniMeModule.Place.SHOULDER, MiniMeModule.Place.HAND};
		for (int i = 0; i < places.length; i++) {
			MiniMeModule.Place place = places[i];
			context.runOnClient(c -> mini.setPlace(place));
			context.waitTicks(5);
			context.takeScreenshot("salami-10f-minime-" + shots[i]);
		}

		// Cosmetics-Reiter mit Namensfeld und den Plätzen
		context.runOnClient(c -> c.options.setCameraType(CameraType.FIRST_PERSON));
		context.setScreen(() -> new CosmeticsScreen(null, CosmeticsScreen.Tab.MINIME));
		context.waitTicks(10);
		context.takeScreenshot("salami-13c-cosmetics-minime");
		context.setScreen(() -> null);

		// Platz „Kein Mini Me“: nichts mehr zu sehen und nichts geteilt
		context.runOnClient(c -> mini.setPlace(MiniMeModule.Place.NONE));
		check(MiniMeModule.own() == null, "Mini Me: still shared after putting it away");
		context.runOnClient(c -> modules.setEnabled(mini, false));
	}

	/**
	 * „Folgt dir“ wie ein Haustier: steht auf dem Boden, bleibt stehen, wenn man sich nur
	 * umschaut, läuft hinterher, springt auf einen Block, geht nicht durch eine Wand (taucht
	 * dann beim Spieler auf) und schwebt nicht hoch, wenn der Spieler auf einer Säule steht.
	 */
	private static void testMiniMeFollow(ClientGameTestContext context, TestServerContext server) {
		UUID me = context.computeOnClient(c -> c.player.getUUID());
		Vec3 standing = followerOf(context, me);
		check(Math.abs(standing.y - FEET_Y) < 0.01, "Mini Me: floats at y=" + standing.y + " instead of standing on the grass");

		// nur umschauen: Kopf und Körper drehen sich, das Mini Me bleibt, wo es ist
		for (int i = 0; i < 20; i++) {
			context.runOnClient(c -> c.player.setYRot(c.player.getYRot() + 18f));
			context.waitTick();
		}
		context.waitTicks(10);
		Vec3 afterLook = followerOf(context, me);
		check(afterLook.distanceTo(standing) < 0.05, "Mini Me: moved from " + standing + " to " + afterLook + " while the player only looked around");

		// weggehen: läuft hinterher und bleibt in der Nähe stehen
		server.runCommand("tp @p 120.5 " + FEET_Y + " 8.5 0 0");
		context.waitTicks(60);
		Vec3 followed = followerOf(context, me);
		check(flatDistance(context, followed) < 3.1 && Math.abs(followed.y - FEET_Y) < 0.01, "Mini Me: did not follow, at " + followed);

		// ein Block hohe Mauer: drüberspringen
		server.runCommand("fill 110 " + FEET_Y + " 12 130 " + FEET_Y + " 12 minecraft:stone");
		server.runCommand("tp @p 120.5 " + FEET_Y + " 15.5 0 0");
		context.waitTicks(80);
		Vec3 jumped = followerOf(context, me);
		check(jumped.z > 13 && flatDistance(context, jumped) < 3.1 && Math.abs(jumped.y - FEET_Y) < 0.01, "Mini Me: did not jump over the low wall, at " + jumped);

		// hohe Mauer: läuft nicht hindurch, taucht nach einer Weile beim Spieler auf
		server.runCommand("fill 110 " + FEET_Y + " 18 130 " + (FEET_Y + 3) + " 18 minecraft:stone");
		server.runCommand("tp @p 120.5 " + FEET_Y + " 21.5 0 0");
		for (int i = 0; i < 50; i++) {
			context.waitTick();
			Vec3 at = followerOf(context, me);
			check(at.z < 17.8 + 0.01, "Mini Me: walked into the wall, at " + at);
		}
		context.waitTicks(80);
		Vec3 behindWall = followerOf(context, me);
		check(behindWall.z > 19 && flatDistance(context, behindWall) < 3.1, "Mini Me: stuck behind the wall, at " + behindWall);

		// Spieler auf einer Säule: das Mini Me bleibt unten auf dem Boden stehen
		server.runCommand("fill 120 " + FEET_Y + " 26 120 " + (FEET_Y + 2) + " 26 minecraft:stone");
		server.runCommand("tp @p 120.5 " + (FEET_Y + 3) + " 26.5 90 55"); // schaut zur Seite und runter, die Kamera sieht das Mini Me unten
		context.waitTicks(60);
		Vec3 below = followerOf(context, me);
		check(Math.abs(below.y - FEET_Y) < 0.01 && flatDistance(context, below) < 3.1, "Mini Me: not on the ground below the pillar, at " + below);
		context.takeScreenshot("salami-10g-minime-below-pillar");

		server.runCommand("fill 110 " + FEET_Y + " 12 130 " + (FEET_Y + 3) + " 26 minecraft:air");
	}

	private static Vec3 followerOf(ClientGameTestContext context, UUID player) {
		Vec3 at = context.computeOnClient(c -> MiniMeFollowers.positionOf(player));
		check(at != null, "Mini Me: no follower for the player");
		return at;
	}

	/** Waagerechter Abstand zwischen Spieler und Punkt. */
	private static double flatDistance(ClientGameTestContext context, Vec3 at) {
		return context.computeOnClient(c -> Math.hypot(c.player.getX() - at.x, c.player.getZ() - at.z));
	}

	// ------------------------------------------------------------------ Live Tracker

	private static void testLiveTracker(ClientGameTestContext context, TestServerContext server, ModuleManager modules) {
		server.runCommand("tp @p 60.5 " + FEET_Y + " 0.5 180 10");
		server.runCommand("summon minecraft:armor_stand 60.5 " + FEET_Y + " -3.5 {equipment:{"
			+ "head:{id:\"minecraft:diamond_helmet\",count:1},chest:{id:\"minecraft:netherite_chestplate\",count:1},"
			+ "legs:{id:\"minecraft:iron_leggings\",count:1},feet:{id:\"minecraft:golden_boots\",count:1},"
			+ "mainhand:{id:\"minecraft:diamond_sword\",count:1}}}");
		context.waitTicks(5);

		Module tracker = modules.get(LiveTrackerModule.class);
		set(tracker, "mobs", true);
		context.runOnClient(c -> modules.setEnabled(tracker, true));
		context.waitTicks(5);
		context.takeScreenshot("salami-09-live-tracker");
		context.runOnClient(c -> modules.setEnabled(tracker, false));
	}

	// ------------------------------------------------------------------ Helfer

	private static boolean waitFor(ClientGameTestContext context, int ticks, FailableFunction<Minecraft, Boolean, RuntimeException> condition) {
		for (int i = 0; i < ticks; i++) {
			if (context.computeOnClient(condition)) {
				return true;
			}
			context.waitTick();
		}
		return context.computeOnClient(condition);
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
