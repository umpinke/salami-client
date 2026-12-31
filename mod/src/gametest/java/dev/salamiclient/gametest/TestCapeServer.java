package dev.salamiclient.gametest;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.mojang.blaze3d.platform.NativeImage;
import com.sun.net.httpserver.HttpServer;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Kleiner nachgebauter Cape-Server für die Garderobe: liefert die echten Kataloge aus {@code server/capes} so aus wie der
 * richtige und nimmt nichts an ({@link #writes} zählt, was jemand schicken wollte). Der echte Server bleibt außen vor.
 */
final class TestCapeServer implements AutoCloseable {
	private static final String URL = "salami.capes.url";

	private final HttpServer http;
	private final String oldUrl = System.getProperty(URL);
	private final Map<String, byte[]> answers = new HashMap<>();
	private volatile String owned = "";
	/** Anfragen, die etwas ändern wollten. */
	final AtomicInteger writes = new AtomicInteger();
	private final ExecutorService threads = Executors.newCachedThreadPool();
	private volatile CountDownLatch pictures = new CountDownLatch(0);

	TestCapeServer() throws IOException {
		Path capes = Path.of(System.getProperty("salami.repoDir"), "server", "capes");
		Map<String, JsonObject> byType = new HashMap<>();
		for (String[] kind : new String[][] {{"hats", "hat"}, {"belts", "belt"}, {"wings", "wings"}, {"buddies", "buddy"}, {"emotes", "emote"}}) {
			JsonArray list = read(capes, kind[0]);
			for (JsonElement entry : list) {
				byType.put(kind[1] + ":" + entry.getAsJsonObject().get("id").getAsString(), entry.getAsJsonObject());
			}
			catalog(kind[0], list);
		}
		JsonArray official = new JsonArray();
		for (JsonElement entry : read(capes, "official-capes", "capes")) {
			JsonObject cape = entry.getAsJsonObject().deepCopy();
			byType.put("cape:" + cape.get("id").getAsString(), cape);
			// Gesperrtes und fremdes Exklusives nennt der echte Server dem Spieler gar nicht
			if (cape.has("reward") || cape.has("owners") && !cape.get("id").getAsString().equals("umpinke_question")) {
				continue;
			}
			byte[] image = Files.readAllBytes(capes.resolve("official-capes/" + cape.get("id").getAsString() + ".png"));
			String id = sha256(image);
			try (NativeImage size = NativeImage.read(new ByteArrayInputStream(image))) {
				cape.addProperty("width", size.getWidth());
				cape.addProperty("height", size.getHeight());
			}
			cape.addProperty("cape", id);
			cape.remove("owners");
			official.add(cape);
			answers.put("/v1/capes/img/" + id + ".png", image);
		}
		catalog("capes", official);
		JsonArray shop = new JsonArray();
		for (JsonElement entry : read(capes, "shop")) {
			reward(byType, entry.getAsJsonObject().deepCopy(), shop);
		}
		catalog("shop", shop);
		JsonArray bundles = new JsonArray();
		for (JsonElement entry : read(capes, "bundles")) {
			JsonObject bundle = entry.getAsJsonObject().deepCopy();
			boolean always = bundle.has("always") && bundle.get("always").getAsBoolean();
			bundle.addProperty("startsAt", bundle.get("from").getAsString() + "T00:00:00Z");
			bundle.addProperty("endsAt", always ? "2099-12-31T23:00:00Z" : LocalDate.parse(bundle.get("to").getAsString()).plusDays(1) + "T00:00:00Z");
			bundle.addProperty("claimEndsAt", always ? "2099-12-31T23:00:00Z" : LocalDate.parse(bundle.get("claimUntil").getAsString()).plusDays(1) + "T00:00:00Z");
			for (String part : List.of("items", "more")) {
				if (bundle.has(part)) {
					JsonArray items = new JsonArray();
					bundle.getAsJsonArray(part).forEach(item -> reward(byType, item.getAsJsonObject().deepCopy(), items));
					bundle.add(part, items);
				}
			}
			bundles.add(bundle);
		}
		catalog("bundles", bundles);
		JsonArray shields = new JsonArray();
		JsonObject shield = read(capes, "shields").get(0).getAsJsonObject().deepCopy();
		String shieldId = shield.get("id").getAsString();
		shield.remove("owners");
		shield.addProperty("v", "test1");
		shields.add(shield);
		catalog("shields", shields);
		for (String[] file : new String[][] {{"img/" + shieldId + ".png", shieldId + ".png"}, {"anim/" + shieldId + ".png", shieldId + ".anim.png"}}) {
			if (Files.isRegularFile(capes.resolve("shields/" + file[1]))) {
				answers.put("/v1/shields/" + file[0], Files.readAllBytes(capes.resolve("shields/" + file[1])));
			}
		}

		http = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
		http.createContext("/", exchange -> {
			if (!exchange.getRequestMethod().equals("GET")) {
				writes.incrementAndGet();
			}
			String path = exchange.getRequestURI().getPath();
			if (path.startsWith("/v1/capes/img/")) {
				try {
					pictures.await();
				} catch (InterruptedException e) {
					Thread.currentThread().interrupt();
				}
			}
			byte[] body = path.equals("/v1/rewards") ? ("{\"rewards\":[" + owned + "],\"capes\":{}}").getBytes(StandardCharsets.UTF_8) : answers.get(path);
			exchange.sendResponseHeaders(body == null ? 404 : 200, body == null ? -1 : body.length);
			if (body != null) {
				exchange.getResponseBody().write(body);
			}
			exchange.close();
		});
		http.setExecutor(threads);
		http.start();
		System.setProperty(URL, "http://127.0.0.1:" + http.getAddress().getPort());
	}

	private static JsonArray read(Path dir, String kind) throws IOException {
		return read(dir, kind, kind);
	}

	private static JsonArray read(Path dir, String file, String list) throws IOException {
		return JsonParser.parseString(Files.readString(dir.resolve(file + ".json"))).getAsJsonObject().getAsJsonArray(list);
	}

	private void catalog(String kind, JsonArray list) {
		JsonObject root = new JsonObject();
		root.addProperty("version", "test-" + kind);
		root.add(kind, list);
		answers.put("/v1/" + kind + "/catalog", root.toString().getBytes(StandardCharsets.UTF_8));
	}

	/** Wie {@code publishBundles} und {@code publishShop}: nur Teile, die eine Belohnung haben. */
	private static void reward(Map<String, JsonObject> byType, JsonObject item, JsonArray to) {
		JsonObject found = byType.get(item.get("type").getAsString() + ":" + item.get("id").getAsString());
		if (found != null && found.has("reward") && !found.has("owners")) {
			item.add("reward", found.get("reward"));
			item.add("names", found.get("names"));
			to.add(item);
		}
	}

	private static String sha256(byte[] data) {
		try {
			return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(data));
		} catch (NoSuchAlgorithmException e) {
			throw new AssertionError(e);
		}
	}

	/** Belohnungen, die der Testspieler abgeholt hat. */
	void owns(String... rewards) {
		owned = rewards.length == 0 ? "" : "\"" + String.join("\",\"", rewards) + "\"";
	}

	/** Cape-Bilder kommen erst, wenn {@link #sendPictures} es erlaubt (langsame Leitung). */
	void holdPictures() {
		pictures = new CountDownLatch(1);
	}

	void sendPictures() {
		pictures.countDown();
	}

	@Override
	public void close() {
		sendPictures();
		if (oldUrl == null) {
			System.clearProperty(URL);
		} else {
			System.setProperty(URL, oldUrl);
		}
		http.stop(0);
		threads.shutdownNow();
	}
}
