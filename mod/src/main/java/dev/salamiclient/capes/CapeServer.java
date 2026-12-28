package dev.salamiclient.capes;

import com.google.gson.Gson;
import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.mojang.authlib.exceptions.AuthenticationException;
//? if >=26.3 {
/*import com.mojang.authlib.minecraft.SessionService;
*///?} else
import com.mojang.authlib.minecraft.MinecraftSessionService;
import dev.salamiclient.modules.visual.BeltsModule;
import dev.salamiclient.modules.visual.BuddyModule;
import dev.salamiclient.modules.visual.HatsModule;
import dev.salamiclient.util.AuthChallenge;
import dev.salamiclient.util.ChatSafe;
import dev.salamiclient.util.LimitedBody;
import net.minecraft.client.User;
import org.jetbrains.annotations.Nullable;

import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.URISyntaxException;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.BiConsumer;
import java.util.function.Consumer;

/**
 * Verbindung zum Salami Cape-Server ({@code server/capes/}). Die Adresse kommt vom
 * Launcher als {@code -Dsalami.capes.url}; ohne sie bleibt das Teilen aus.
 *
 * <p>Anmeldung wie beim Betreten eines Minecraft-Servers: der Cape-Server gibt eine
 * zufällige serverId aus, das Spiel meldet sie bei Mojang an ({@code joinServer}), der
 * Cape-Server fragt bei Mojang nach. Das Zugangstoken geht nur an Mojang. Unterschrieben wird nur eine serverId
 * im Salami-Format ({@link AuthChallenge}), nie der Hash eines echten Minecraft-Servers.
 */
final class CapeServer {
	static final String URL_PROPERTY = "salami.capes.url";
	/** Wie im Launcher und auf dem Server. */
	static final int MAX_IMAGE_BYTES = 4 * 1024 * 1024;
	private static final Duration TIMEOUT = Duration.ofSeconds(15);
	private static final Gson GSON = new Gson();
	/** Größte JSON-Antwort (Kataloge, Lookups); alles darüber ist kaputt oder böswillig. */
	private static final int MAX_RESPONSE_BYTES = 4 * 1024 * 1024;
	/** Längste Zeile auf der Live-Verbindung. */
	private static final int MAX_EVENT_LINE_BYTES = 64 * 1024;
	/** Längste Fehlermeldung des Servers, die das Spiel anzeigt. */
	private static final int MAX_ERROR = 200;

	/** Antwort auf {@code lookup}: mitgeliefertes Cape ({@code builtin}) oder freigegebenes eigenes ({@code id}). */
	record Remote(@Nullable String builtin, @Nullable String id, List<String> hats, List<String> belts,
		@Nullable String wings, @Nullable String shield, @Nullable String miniMeName, @Nullable String miniMePlace,
		List<SharedCapes.SharedBuddy> buddies) {}

	/**
	 * Cape und Cosmetics aus einem Objekt von lookup oder events. Mehrere Teile einer Art stehen in
	 * {@code hats}, {@code belts} und {@code buddies}; fehlt die Liste, gilt das einzelne Feld
	 * ({@code hat}, {@code belt}, {@code buddy}): nur ein Teil, ein älterer Client oder ein älterer Server.
	 */
	private static Remote remote(JsonObject cape) {
		JsonElement miniMe = cape.get("minime");
		JsonObject mini = miniMe != null && miniMe.isJsonObject() ? miniMe.getAsJsonObject() : null;
		List<SharedCapes.SharedBuddy> buddies = new ArrayList<>();
		for (JsonElement raw : worn(cape, "buddies", "buddy", BuddyModule.MAX)) {
			String id = raw.isJsonObject() ? string(raw.getAsJsonObject(), "id") : null;
			String place = raw.isJsonObject() ? string(raw.getAsJsonObject(), "place") : null;
			if (id != null && place != null) {
				buddies.add(new SharedCapes.SharedBuddy(id, place));
			}
		}
		return new Remote(string(cape, "builtin"), string(cape, "id"),
			ids(worn(cape, "hats", "hat", HatsModule.MAX)), ids(worn(cape, "belts", "belt", BeltsModule.MAX)),
			string(cape, "wings"), string(cape, "shield"),
			mini == null ? null : string(mini, "name"), mini == null ? null : string(mini, "place"),
			List.copyOf(buddies));
	}

	private static List<JsonElement> worn(JsonObject cape, String list, String single, int max) {
		if (cape.get(list) instanceof JsonArray array) {
			return array.asList().stream().limit(max).toList();
		}
		return cape.has(single) ? List.of(cape.get(single)) : List.of();
	}

	private static List<String> ids(List<JsonElement> raw) {
		return raw.stream().filter(JsonElement::isJsonPrimitive).map(JsonElement::getAsString).toList();
	}

	/** Ergebnis des Teilens: {@code approved}, {@code pending}, {@code rejected} oder {@code none}; {@code id} bei eigenen Bildern. */
	record Published(String status, @Nullable String id, @Nullable String reason) {}

	/** Live-Verbindung ({@code v1/capes/events}); {@link #close()} beendet sie, auch während sie liest. */
	static final class EventStream implements AutoCloseable {
		private volatile @Nullable InputStream body;
		private volatile boolean closed;
		/** Zuletzt etwas empfangen (auch das Lebenszeichen alle 20 s). */
		volatile long lastSeen = System.currentTimeMillis();

		@Override
		public void close() {
			closed = true;
			InputStream in = body;
			if (in != null) {
				try {
					in.close();
				} catch (IOException ignored) {
					// schon zu
				}
			}
		}
	}

	/** Antwort des Cape-Servers mit Fehlerstatus; {@code message} kommt vom Server. */
	static final class ServerException extends IOException {
		final int status;

		ServerException(int status, String message) {
			super(message);
			this.status = status;
		}

		/** Das Bild bzw. die Anfrage ist ungültig – erneut senden bringt nichts. */
		boolean permanent() {
			return status == 400 || status == 413 || status == 422;
		}
	}

	private final URI base;
	private final ExecutorService executor = Executors.newCachedThreadPool(runnable -> {
		Thread thread = new Thread(runnable, "Salami Capes");
		thread.setDaemon(true);
		return thread;
	});
	private final HttpClient http = HttpClient.newBuilder()
		.connectTimeout(TIMEOUT)
		.followRedirects(HttpClient.Redirect.NEVER)
		.executor(executor)
		.build();

	private CapeServer(URI base) {
		this.base = base;
	}

	/** Aus {@code -Dsalami.capes.url}; {@code null}, wenn nicht gesetzt oder ungültig. */
	static @Nullable CapeServer fromProperty() {
		String raw = System.getProperty(URL_PROPERTY);
		if (raw == null || raw.isBlank()) {
			return null;
		}
		try {
			URI uri = new URI(raw.trim().replaceAll("/+$", "") + "/");
			String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
			String host = uri.getHost() == null ? "" : uri.getHost();
			// HTTP nur zum lokalen Testen
			boolean local = host.equals("localhost") || host.equals("127.0.0.1");
			if (scheme.equals("https") || (scheme.equals("http") && local)) {
				return new CapeServer(uri);
			}
		} catch (URISyntaxException ignored) {
			// unten melden
		}
		dev.salamiclient.SalamiClient.LOG.warn("Cape-Server-Adresse ungültig, Capes werden nicht geteilt: {}", raw);
		return null;
	}

	/** Capes dieser Spieler (nur sichtbare; wer fehlt, hat keins). */
	CompletableFuture<Map<UUID, Remote>> lookup(Collection<UUID> players) {
		JsonObject body = new JsonObject();
		body.add("uuids", GSON.toJsonTree(players.stream().map(UUID::toString).toList()));
		return send(post("v1/capes/lookup", body)).thenApply(json -> {
			Map<UUID, Remote> result = new HashMap<>();
			JsonObject capes = json.getAsJsonObject("capes");
			if (capes == null) {
				return result;
			}
			for (Map.Entry<String, JsonElement> entry : capes.entrySet()) {
				if (!entry.getValue().isJsonObject()) {
					continue;
				}
				JsonObject cape = entry.getValue().getAsJsonObject();
				try {
					result.put(UUID.fromString(entry.getKey()), remote(cape));
				} catch (IllegalArgumentException ignored) {
					// kaputte UUID überspringen
				}
			}
			return result;
		});
	}

	/** Wer von diesen Spielern mit dem Salami Client spielt ({@code POST v1/salami/users}, für das Logo in der Tab-Liste). */
	CompletableFuture<Set<UUID>> salamiUsers(Collection<UUID> players) {
		JsonObject body = new JsonObject();
		body.add("uuids", GSON.toJsonTree(players.stream().map(UUID::toString).toList()));
		return send(post("v1/salami/users", body)).thenApply(json -> {
			Set<UUID> result = new HashSet<>();
			if (json.get("users") instanceof JsonArray users) {
				for (JsonElement raw : users) {
					try {
						result.add(UUID.fromString(raw.getAsString()));
					} catch (RuntimeException ignored) {
						// kaputte UUID überspringen
					}
				}
			}
			return result;
		});
	}

	/** Freischaltungen aus Special Quests ({@code GET v1/rewards}): {@code rewards} und {@code capes} (Cape → nötige Belohnung). */
	CompletableFuture<JsonObject> rewards(UUID player) {
		return send(HttpRequest.newBuilder(base.resolve("v1/rewards?uuid=" + player)).timeout(TIMEOUT).GET().build());
	}

	/** Freigegebenes Cape-Bild (höchstens {@link #MAX_IMAGE_BYTES}). */
	CompletableFuture<byte[]> image(String id) {
		return png("v1/capes/img/" + id + ".png", MAX_IMAGE_BYTES);
	}

	/** Streifen mit den Einzelbildern eines animierten Capes ({@link CapeAnimations}). */
	CompletableFuture<byte[]> anim(String id) {
		return png("v1/capes/anim/" + id + ".png", CapeAnimations.MAX_STRIP_BYTES);
	}

	/** Bild eines Schildes ({@link ShieldTextures}). */
	CompletableFuture<byte[]> shieldImage(String id) {
		return png("v1/shields/img/" + id + ".png", MAX_IMAGE_BYTES);
	}

	/** Streifen mit den Einzelbildern eines animierten Schildes. */
	CompletableFuture<byte[]> shieldAnim(String id) {
		return png("v1/shields/anim/" + id + ".png", CapeAnimations.MAX_STRIP_BYTES);
	}

	private CompletableFuture<byte[]> png(String path, int maxBytes) {
		HttpRequest request = HttpRequest.newBuilder(base.resolve(path)).timeout(TIMEOUT).GET().build();
		return http.sendAsync(request, HttpResponse.BodyHandlers.ofInputStream()).thenApply(response -> {
			try (InputStream in = response.body()) {
				if (response.statusCode() != 200) {
					throw new ServerException(response.statusCode(), "Bild nicht verfügbar");
				}
				byte[] data = in.readNBytes(maxBytes + 1);
				if (data.length > maxBytes) {
					throw new ServerException(413, "Bild zu groß");
				}
				return data;
			} catch (IOException e) {
				throw new java.io.UncheckedIOException(e);
			}
		});
	}

	/** Teilt das eigene Cape und die Cosmetics ({@link SharedCapes#worn}): anmelden (Mojang) und setzen. Läuft im Hintergrund. */
	//? if >=26.3 {
	/*CompletableFuture<Published> publish(User user, SessionService session, CapeShare share, JsonObject worn) {
	*///?} else
	CompletableFuture<Published> publish(User user, MinecraftSessionService session, CapeShare share, JsonObject worn) {
		return send(post("v1/auth/challenge", new JsonObject())).thenApplyAsync(challenge -> {
			// Nur eine serverId im Salami-Format unterschreiben, nie den Hash eines echten Minecraft-Servers
			String serverId = AuthChallenge.require(string(challenge, "serverId"));
			try {
				session.joinServer(user.getProfileId(), user.getAccessToken(), serverId);
			} catch (AuthenticationException e) {
				throw new IllegalStateException("Anmeldung bei Mojang fehlgeschlagen: " + e.getMessage(), e);
			}
			JsonObject body = new JsonObject();
			body.addProperty("name", user.getName());
			body.addProperty("serverId", serverId);
			body.add("cape", share.toJson());
			// ältere Cape-Server ignorieren die Felder, die sie nicht kennen
			worn.entrySet().forEach(field -> body.add(field.getKey(), field.getValue()));
			return body;
		}, executor).thenCompose(body -> send(request("v1/capes/me")
				// Anmeldung zusätzlich als Kopfzeilen: neuere Cape-Server prüfen sie, bevor sie das (große) Bild lesen
				.header("X-Salami-Name", body.get("name").getAsString())
				.header("X-Salami-Server-Id", body.get("serverId").getAsString())
				.PUT(json(body))
				.build()))
			// Der Ablehnungsgrund landet im Chat: ohne Formatierung und Steuerzeichen
			.thenApply(json -> new Published(String.valueOf(string(json, "status")), string(json, "id"), reason(string(json, "reason"))));
	}

	/** Meldet sich für Emotes an (Mojang wie beim Cape) und liefert das Token ({@code v1/emotes/session}). */
	//? if >=26.3 {
	/*CompletableFuture<String> emoteSession(User user, SessionService session) {
	*///?} else
	CompletableFuture<String> emoteSession(User user, MinecraftSessionService session) {
		return send(post("v1/auth/challenge", new JsonObject())).thenApplyAsync(challenge -> {
			String serverId = AuthChallenge.require(string(challenge, "serverId"));
			try {
				session.joinServer(user.getProfileId(), user.getAccessToken(), serverId);
			} catch (AuthenticationException e) {
				throw new IllegalStateException("Anmeldung bei Mojang fehlgeschlagen: " + e.getMessage(), e);
			}
			JsonObject body = new JsonObject();
			body.addProperty("name", user.getName());
			body.addProperty("serverId", serverId);
			return body;
		}, executor).thenCompose(body -> send(post("v1/emotes/session", body))).thenApply(json -> {
			String token = string(json, "token");
			if (token == null) {
				throw new IllegalStateException("Cape-Server hat kein Token geschickt");
			}
			return token;
		});
	}

	/**
	 * Ein Cosmetics-Katalog als Daten ({@code v1/<kind>/catalog} mit {@code emotes}, {@code hats}, {@code belts},
	 * {@code wings} …) – so kommt Neues ohne Update an.
	 */
	CompletableFuture<JsonObject> catalog(String kind) {
		String query = "";
		if ("capes".equals(kind) || "shields".equals(kind)) {
			// Exklusive Capes und Schilde bietet der Server nur ihren Besitzern an – dafür muss er wissen, wer fragt.
			var user = net.minecraft.client.Minecraft.getInstance().getUser();
			if (user != null && user.getProfileId() != null) {
				query = "?uuid=" + user.getProfileId();
			}
		}
		return send(HttpRequest.newBuilder(base.resolve("v1/" + kind + "/catalog" + query)).timeout(TIMEOUT).GET().build());
	}

	/** Spielt ein Emote für alle Mitspieler ab ({@code v1/emotes}); 401 = Token abgelaufen. */
	CompletableFuture<Void> emote(String token, String id) {
		JsonObject body = new JsonObject();
		body.addProperty("emote", id);
		return send(request("v1/emotes").header("Authorization", "Bearer " + token).POST(json(body)).build())
			.thenApply(json -> null);
	}

	/**
	 * Öffnet die Live-Verbindung: jede Cape-Änderung eines Salami-Spielers kommt sofort als
	 * (Spieler, sichtbares Cape oder {@code null}) an {@code onEvent}. {@code onOpen} meldet die
	 * Verbindung, {@code onEnd} ihr Ende ({@code null} = mit {@link EventStream#close()} beendet).
	 * Emotes anderer Spieler kommen auf derselben Verbindung an {@code onEmote} (Spieler, Emote-Name);
	 * {@code onCatalog} meldet, dass sich ein Katalog auf dem Server geändert hat ({@code emotes},
	 * {@code hats}, {@code belts}, {@code wings}, {@code shields}, {@code bundles}, {@code capes} oder {@code null}, wenn der
	 * Server es nicht sagt).
	 * Alle Rückrufe kommen aus einem Hintergrund-Thread.
	 */
	void events(EventStream stream, BiConsumer<UUID, @Nullable Remote> onEvent, BiConsumer<UUID, String> onEmote,
			Consumer<@Nullable String> onCatalog, Runnable onOpen, Consumer<@Nullable Throwable> onEnd) {
		// Ohne Timeout: die Verbindung bleibt offen; tote Verbindungen erkennt SharedCapes am fehlenden Lebenszeichen
		HttpRequest request = HttpRequest.newBuilder(base.resolve("v1/capes/events"))
			.header("Accept", "text/event-stream")
			.GET()
			.build();
		http.sendAsync(request, HttpResponse.BodyHandlers.ofInputStream()).whenComplete((response, error) -> {
			if (error != null) {
				onEnd.accept(stream.closed ? null : error);
				return;
			}
			executor.execute(() -> read(stream, response, onEvent, onEmote, onCatalog, onOpen, onEnd));
		});
	}

	private static void read(EventStream stream, HttpResponse<InputStream> response, BiConsumer<UUID, @Nullable Remote> onEvent,
			BiConsumer<UUID, String> onEmote, Consumer<@Nullable String> onCatalog, Runnable onOpen,
			Consumer<@Nullable Throwable> onEnd) {
		Throwable failure = null;
		try (InputStream in = response.body()) {
			stream.body = in;
			if (stream.closed) {
				return;
			}
			if (response.statusCode() != 200) {
				throw new ServerException(response.statusCode(), "Live-Verbindung abgelehnt");
			}
			onOpen.run();
			LimitedBody.LineReader reader = new LimitedBody.LineReader(in, MAX_EVENT_LINE_BYTES);
			for (String line; (line = reader.readLine()) != null; ) {
				stream.lastSeen = System.currentTimeMillis();
				if (line.startsWith("data:")) {
					event(line.substring("data:".length()).trim(), onEvent, onEmote, onCatalog);
				}
			}
		} catch (Exception e) {
			failure = e;
		} finally {
			onEnd.accept(stream.closed ? null : failure);
		}
	}

	private static void event(String data, BiConsumer<UUID, @Nullable Remote> onEvent, BiConsumer<UUID, String> onEmote,
			Consumer<@Nullable String> onCatalog) {
		try {
			JsonObject json = JsonParser.parseString(data).getAsJsonObject();
			// Katalog geändert: {"catalog":"<version>","kind":"emotes"|"hats"|"belts"|"wings"|"shields"|"bundles"|"capes"}
			if (json.has("catalog")) {
				onCatalog.accept(string(json, "kind"));
				return;
			}
			// Emote: {"emote":{"uuid","id"}} – bewusst ohne "uuid" oben, ältere Spiele überspringen die Zeile
			JsonElement emote = json.get("emote");
			if (emote != null && emote.isJsonObject()) {
				String player = string(emote.getAsJsonObject(), "uuid");
				String id = string(emote.getAsJsonObject(), "id");
				if (player != null && id != null) {
					onEmote.accept(UUID.fromString(player), id);
				}
				return;
			}
			String uuid = string(json, "uuid");
			if (uuid == null) {
				return;
			}
			JsonElement cape = json.get("cape");
			Remote remote = cape != null && cape.isJsonObject()
				? remote(cape.getAsJsonObject())
				: null;
			onEvent.accept(UUID.fromString(uuid), remote);
		} catch (RuntimeException ignored) {
			// kaputte Zeile überspringen
		}
	}

	private HttpRequest post(String path, JsonObject body) {
		return request(path).POST(json(body)).build();
	}

	private HttpRequest.Builder request(String path) {
		return HttpRequest.newBuilder(base.resolve(path))
			.timeout(TIMEOUT)
			.header("Content-Type", "application/json");
	}

	private static HttpRequest.BodyPublisher json(JsonObject body) {
		return HttpRequest.BodyPublishers.ofString(GSON.toJson(body), StandardCharsets.UTF_8);
	}

	private CompletableFuture<JsonObject> send(HttpRequest request) {
		return http.sendAsync(request, LimitedBody.utf8(MAX_RESPONSE_BYTES)).thenApply(response -> {
			JsonObject json;
			try {
				JsonElement parsed = JsonParser.parseString(response.body());
				json = parsed.isJsonObject() ? parsed.getAsJsonObject() : new JsonObject();
			} catch (RuntimeException e) {
				json = new JsonObject();
			}
			if (response.statusCode() / 100 != 2) {
				// Die Meldung kann im Chat landen („Cape konnte nicht geteilt werden: …“): ohne Formatierung und Steuerzeichen
				String error = ChatSafe.clean(string(json, "error"), MAX_ERROR);
				throw new java.util.concurrent.CompletionException(
					new ServerException(response.statusCode(), !error.isEmpty() ? error : "HTTP " + response.statusCode()));
			}
			return json;
		});
	}

	private static @Nullable String reason(@Nullable String raw) {
		String cleaned = ChatSafe.clean(raw, MAX_ERROR);
		return cleaned.isEmpty() ? null : cleaned;
	}

	private static @Nullable String string(JsonObject json, String key) {
		JsonElement value = json.get(key);
		return value != null && value.isJsonPrimitive() ? value.getAsString() : null;
	}

	/** Eigentliche Ursache aus CompletableFuture-Hüllen. */
	static Throwable unwrap(Throwable error) {
		Throwable cause = error;
		while ((cause instanceof java.util.concurrent.CompletionException || cause instanceof java.io.UncheckedIOException)
			&& cause.getCause() != null) {
			cause = cause.getCause();
		}
		return cause;
	}
}
