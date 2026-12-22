package dev.salamiclient.gametest;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.sun.net.httpserver.HttpServer;
import dev.salamiclient.SalamiClient;
import dev.salamiclient.config.SettingsProfiles;
import dev.salamiclient.friends.ProfileShares;
import dev.salamiclient.gui.ProfilesScreen;
import dev.salamiclient.gui.ShareProfileScreen;
import dev.salamiclient.module.ModuleManager;
import dev.salamiclient.setting.Setting;
import net.fabricmc.fabric.api.client.gametest.v1.FabricClientGameTest;
import net.fabricmc.fabric.api.client.gametest.v1.context.ClientGameTestContext;
import net.fabricmc.loader.api.FabricLoader;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.Stream;

/**
 * Einstellungs-Profil per Code teilen: Code für bestimmte Leute erstellen, mit dem falschen Spieler abgelehnt werden,
 * mit dem richtigen holen und laden. Privates (AutoText, Chat-Wörter) geht nicht mit und bleibt beim anderen stehen.
 *
 * <p>Ohne weiteres gegen einen kleinen Server im Test. Mit {@code SALAMI_SHARES_URL} und {@code SALAMI_SHARES_TOKENS}
 * (Besitzer, Pepper_99, Kaese – mit Komma) gegen den echten {@code server/capes/server.mjs}.
 *
 * <pre>./gradlew :1.21.11:runClientGameTest -PsalamiTests=Shares</pre>
 */
public final class SalamiSharesGameTest implements FabricClientGameTest {
	private static final String URL = "salami.capes.url";

	@Override
	public void runTest(ClientGameTestContext context) {
		if (!GametestCompat.selected(this)) {
			return;
		}
		String realUrl = System.getenv("SALAMI_SHARES_URL");
		String[] tokens = realUrl != null ? System.getenv("SALAMI_SHARES_TOKENS").split(",") : new String[] {"Salamander", "Pepper_99", "Kaese"};
		String oldUrl = System.getProperty(URL);
		Path dir = FabricLoader.getInstance().getConfigDir().resolve("salami-gametest-shares");
		ModuleManager modules = SalamiClient.get().modules();
		HttpServer server = null;
		try {
			server = realUrl == null ? fakeServer() : null;
			String url = realUrl != null ? realUrl : "http://127.0.0.1:" + server.getAddress().getPort();
			SalamiClient.LOG.info("[Gametest] Shares: {} server", realUrl != null ? "real" : "fake");
			context.runOnClient(c -> {
				deleteTree(dir);
				System.setProperty(SettingsProfiles.DIR_PROPERTY, dir.toString());
				System.setProperty(URL, url);
				ProfileShares.tokenForTest(tokens[0]);
			});

			// Besitzer: Profil speichern und für Pepper_99 teilen
			set(modules, "auto_reconnect", "delay", 12.0);
			set(modules, "auto_text", "text_1", "mein Geheimnis");
			set(modules, "chat_tweaks", "highlight_words", List.of("klarname"));
			String profile = context.computeOnClient(c -> {
				ProfilesScreen screen = new ProfilesScreen(null);
				c.setScreen(screen);
				screen.saveForTest("PvP");
				return SettingsProfiles.list().getFirst().id();
			});
			context.waitTicks(2);
			context.takeScreenshot("salami-shares-0-profiles");
			ShareProfileScreen share = context.computeOnClient(c -> {
				ShareProfileScreen screen = new ShareProfileScreen((ProfilesScreen) c.screen, SettingsProfiles.list().getFirst());
				c.setScreen(screen);
				return screen;
			});
			context.waitTicks(10);
			context.takeScreenshot("salami-shares-1-everyone");
			context.runOnClient(c -> share.accessForTest(ProfileShares.Access.PEOPLE, "Pepper_99"));
			context.waitTicks(2);
			context.takeScreenshot("salami-shares-2-people");
			context.runOnClient(c -> share.submitForTest());
			context.waitFor(c -> share.codeForTest() != null || !share.statusForTest().isEmpty(), 200);
			String code = context.computeOnClient(c -> share.codeForTest());
			check(code != null && code.matches("[2-9A-Z]{4}-[2-9A-Z]{4}"), "no code: " + context.computeOnClient(c -> share.statusForTest()));
			context.waitTicks(2);
			context.takeScreenshot("salami-shares-3-code");
			String stored = context.computeOnClient(c -> Files.readString(dir.resolve(profile + ".json")));
			check(stored.contains("Geheimnis") && stored.contains("klarname") && stored.contains("\"friends\""), "test profile does not contain the private settings");
			String sent = context.computeOnClient(c -> SettingsProfiles.exportForShare(profile).toString());
			check(!sent.contains("Geheimnis") && !sent.contains("klarname") && !sent.contains("\"friends\""), "private settings are shared");

			// Beim anderen: eigene Werte
			context.runOnClient(c -> SettingsProfiles.delete(profile));
			set(modules, "auto_reconnect", "delay", 3.0);
			set(modules, "auto_text", "text_1", "mein eigener Text");
			set(modules, "chat_tweaks", "highlight_words", List.of("pepper"));

			// falscher Spieler
			ShareProfileScreen denied = redeem(context, tokens[2], code.toLowerCase());
			context.waitFor(c -> !denied.statusForTest().isEmpty(), 200);
			context.waitTicks(2);
			context.takeScreenshot("salami-shares-4-denied");
			check(context.computeOnClient(c -> SettingsProfiles.list().isEmpty()), "profile arrived although the code is not for this player");
			String reason = context.computeOnClient(c -> denied.statusForTest());
			SalamiClient.LOG.info("[Gametest] Shares: denied with '{}'", reason);

			// richtiger Spieler
			redeem(context, tokens[1], " " + code + " ");
			context.waitFor(c -> c.screen instanceof ProfilesScreen, 200);
			context.waitTicks(2);
			context.takeScreenshot("salami-shares-5-received");
			List<SettingsProfiles.Profile> list = context.computeOnClient(c -> SettingsProfiles.list());
			check(list.size() == 1 && list.getFirst().name().equals("PvP"), "shared profile is not in the list");
			check(get(modules, "auto_reconnect", "delay").equals(12.0) == false, "settings changed before loading");
			context.runOnClient(c -> SettingsProfiles.load(SalamiClient.get().config(), list.getFirst().id()));
			check(get(modules, "auto_reconnect", "delay").equals(12.0), "shared value not loaded");
			check(get(modules, "auto_text", "text_1").equals("mein eigener Text"), "own AutoText was replaced");
			check(get(modules, "chat_tweaks", "highlight_words").equals(List.of("pepper")), "own chat words were replaced");
			SalamiClient.LOG.info("[Gametest] Shares: passed ({} server)", realUrl != null ? "real" : "fake");
		} catch (IOException e) {
			throw new AssertionError("Shares: server", e);
		} finally {
			if (server != null) {
				server.stop(0);
			}
			context.runOnClient(c -> {
				c.setScreen(null);
				ProfileShares.tokenForTest(null);
				System.clearProperty(SettingsProfiles.DIR_PROPERTY);
				if (oldUrl != null) {
					System.setProperty(URL, oldUrl);
				} else {
					System.clearProperty(URL);
				}
				deleteTree(dir);
				SalamiClient.get().resetConfig();
			});
		}
	}

	private static ShareProfileScreen redeem(ClientGameTestContext context, String token, String code) {
		return context.computeOnClient(c -> {
			ProfileShares.tokenForTest(token);
			ShareProfileScreen screen = new ShareProfileScreen(new ProfilesScreen(null), null);
			c.setScreen(screen);
			screen.typeForTest(code);
			screen.submitForTest();
			return screen;
		});
	}

	/** Das Nötigste von {@code shares.mjs}; das Token ist hier einfach der Spielername. */
	private static HttpServer fakeServer() throws IOException {
		Map<String, JsonObject> shares = new ConcurrentHashMap<>();
		HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
		server.createContext("/", exchange -> {
			String me = exchange.getRequestHeaders().getFirst("Authorization").substring("Bearer ".length());
			String text = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
			JsonObject body = text.isEmpty() ? new JsonObject() : JsonParser.parseString(text).getAsJsonObject();
			JsonObject out = new JsonObject();
			int status = 200;
			switch (exchange.getRequestMethod() + " " + exchange.getRequestURI().getPath()) {
				case "GET /v1/shares" -> out.add("shares", new JsonArray());
				case "POST /v1/shares" -> {
					JsonArray people = new JsonArray();
					body.getAsJsonArray("people").forEach(name -> {
						JsonObject player = new JsonObject();
						player.add("name", name);
						people.add(player);
					});
					out = body.deepCopy();
					out.add("people", people);
					out.addProperty("code", "K7MP-4XQD");
					out.addProperty("uses", 0);
					shares.put("K7MP4XQD", body);
				}
				case "POST /v1/shares/open" -> {
					JsonObject share = shares.get(body.get("code").getAsString().replace("-", ""));
					if (share == null || !share.get("people").toString().contains(me)) {
						status = share == null ? 404 : 403;
						out.addProperty("error", "Dieser Code ist nicht für dich freigegeben");
					} else {
						out.add("name", share.get("name"));
						out.add("data", share.get("data"));
						JsonObject from = new JsonObject();
						from.addProperty("name", "Salamander");
						out.add("from", from);
					}
				}
				default -> status = 404;
			}
			byte[] bytes = out.toString().getBytes(StandardCharsets.UTF_8);
			exchange.sendResponseHeaders(status, bytes.length);
			exchange.getResponseBody().write(bytes);
			exchange.close();
		});
		server.start();
		return server;
	}

	private static Setting<?> setting(ModuleManager modules, String module, String id) {
		return modules.all().stream().filter(m -> m.id().equals(module)).flatMap(m -> m.settings().stream())
			.filter(s -> s.id().equals(id)).findFirst().orElseThrow(() -> new IllegalArgumentException(module + "." + id));
	}

	@SuppressWarnings("unchecked")
	private static void set(ModuleManager modules, String module, String id, Object value) {
		((Setting<Object>) setting(modules, module, id)).set(value);
	}

	private static Object get(ModuleManager modules, String module, String id) {
		return setting(modules, module, id).get();
	}

	private static void deleteTree(Path dir) {
		if (!Files.exists(dir)) {
			return;
		}
		try (Stream<Path> files = Files.walk(dir)) {
			for (Path file : files.sorted(Comparator.reverseOrder()).toList()) {
				Files.delete(file);
			}
		} catch (IOException e) {
			throw new java.io.UncheckedIOException(e);
		}
	}

	private static void check(boolean condition, String message) {
		if (!condition) {
			throw new AssertionError("Shares: " + message);
		}
	}
}
