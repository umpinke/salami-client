package dev.salamiclient.friends;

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
import dev.salamiclient.SalamiClient;
import dev.salamiclient.util.AuthChallenge;
import dev.salamiclient.util.ChatSafe;
import dev.salamiclient.util.LimitedBody;
import net.minecraft.client.User;
import org.jetbrains.annotations.Nullable;

import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.URISyntaxException;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.Consumer;

/**
 * Verbindung zur Freunde-API des Salami-Servers ({@code server/capes/friends.mjs}) – derselbe
 * Server wie für die Capes, Adresse vom Launcher als {@code -Dsalami.capes.url}.
 *
 * <p>Anmeldung wie beim Betreten eines Minecraft-Servers: der Server gibt eine zufällige
 * serverId aus, das Spiel meldet sie bei Mojang an, der Server fragt bei Mojang nach und gibt
 * ein eigenes Sitzungs-Token zurück. Das Minecraft-Zugangstoken geht nur an Mojang.
 */
final class FriendsApi {
	/** Wie {@code CapeServer.URL_PROPERTY}: Freunde laufen über den Cape-Server. */
	static final String URL_PROPERTY = "salami.capes.url";
	private static final Duration TIMEOUT = Duration.ofSeconds(15);
	private static final Gson GSON = new Gson();
	/** Größte Antwort (Freundesliste, 100 Nachrichten …); alles darüber ist kaputt oder böswillig. */
	private static final int MAX_RESPONSE_BYTES = 1024 * 1024;
	/** Längste Zeile auf der Live-Verbindung. */
	private static final int MAX_EVENT_LINE_BYTES = 64 * 1024;
	/** Längster angezeigter Nachrichtentext (der Server erlaubt 256 Zeichen). */
	private static final int MAX_TEXT = 512;
	/** Längste angezeigte Fehlermeldung des Servers. */
	private static final int MAX_ERROR = 200;

	/** {@code callable}: online und mindestens ein Gerät nimmt Anrufe an. */
	record Friend(UUID uuid, String name, boolean online, boolean callable) {}

	record Request(UUID uuid, String name) {}

	record Message(String id, UUID from, UUID to, String text, long at) {}

	record Overview(UUID me, String myName, List<Friend> friends, List<Request> incoming, List<Request> outgoing,
			Map<UUID, Integer> unread) {}

	/** Antwort auf Anfragen/Annehmen/Entfernen: {@code requested}, {@code friends} oder {@code none}. */
	record Result(String status, @Nullable UUID uuid, @Nullable String name) {}

	/** Antwort mit Fehlerstatus; {@code message} kommt vom Server (deutsch, für Spieler gedacht). */
	static final class ServerException extends IOException {
		final int status;

		ServerException(int status, String message) {
			super(message);
			this.status = status;
		}
	}

	/** Mojang hat die Anmeldung abgelehnt (Sitzung abgelaufen, Konto ohne Multiplayer …). */
	static final class MojangLoginException extends IllegalStateException {
		MojangLoginException(Throwable cause) {
			super("Anmeldung bei Mojang fehlgeschlagen: " + cause.getMessage(), cause);
		}
	}

	/** Live-Verbindung ({@code v1/friends/events}); {@link #close()} beendet sie, auch während sie liest. */
	static final class EventStream implements AutoCloseable {
		private volatile @Nullable InputStream body;
		volatile boolean closed;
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

	private final URI base;
	private final ExecutorService executor = Executors.newCachedThreadPool(runnable -> {
		Thread thread = new Thread(runnable, "Salami Friends");
		thread.setDaemon(true);
		return thread;
	});
	private final HttpClient http;

	private FriendsApi(URI base) {
		this.base = base;
		this.http = HttpClient.newBuilder()
			// Ohne TLS (nur lokal zum Testen) fragt Java sonst mit „Upgrade: h2c“ nach HTTP/2 – der Server hält jedes
			// Upgrade für einen Anruf und lehnt ab
			.version("https".equalsIgnoreCase(base.getScheme()) ? HttpClient.Version.HTTP_2 : HttpClient.Version.HTTP_1_1)
			.connectTimeout(TIMEOUT)
			.followRedirects(HttpClient.Redirect.NEVER)
			.executor(executor)
			.build();
	}

	/** Aus {@code -Dsalami.capes.url}; {@code null}, wenn nicht gesetzt oder ungültig. */
	static @Nullable FriendsApi fromProperty() {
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
				return new FriendsApi(uri);
			}
		} catch (URISyntaxException ignored) {
			// unten melden
		}
		SalamiClient.LOG.warn("Server-Adresse ungültig, Freunde sind aus: {}", raw);
		return null;
	}

	// ------------------------------------------------------------------ Anmeldung

	/** Meldet den Spieler an (Mojang) und liefert das Sitzungs-Token. Läuft im Hintergrund. */
	//? if >=26.3 {
	/*CompletableFuture<String> login(User user, SessionService session) {
	*///?} else
	CompletableFuture<String> login(User user, MinecraftSessionService session) {
		return send(post("v1/auth/challenge", new JsonObject(), null)).thenApplyAsync(challenge -> {
			// Nur eine serverId im Salami-Format unterschreiben, nie den Hash eines echten Minecraft-Servers
			String serverId = AuthChallenge.require(string(challenge, "serverId"));
			try {
				session.joinServer(user.getProfileId(), user.getAccessToken(), serverId);
			} catch (AuthenticationException e) {
				throw new MojangLoginException(e);
			}
			JsonObject body = new JsonObject();
			body.addProperty("name", user.getName());
			body.addProperty("serverId", serverId);
			return body;
		}, executor).thenCompose(body -> send(post("v1/friends/session", body, null))).thenApply(json -> {
			String token = string(json, "token");
			if (token == null || token.isBlank()) {
				throw new CompletionException(new ServerException(500, "Server hat kein Token geschickt"));
			}
			return token;
		});
	}

	// ------------------------------------------------------------------ Freunde

	CompletableFuture<Overview> overview(String token) {
		return send(builder("v1/friends", token).GET().build()).thenApply(json -> {
			JsonObject me = json.getAsJsonObject("me");
			UUID myUuid = me != null ? uuid(me, "uuid") : null;
			String myName = me != null ? string(me, "name") : null;
			List<Friend> friends = new ArrayList<>();
			for (JsonObject entry : objects(json, "friends")) {
				UUID uuid = uuid(entry, "uuid");
				if (uuid != null) {
					boolean online = CallProtocol.flag(entry, "online");
					friends.add(new Friend(uuid, nameOr(entry, uuid), online, online && CallProtocol.flag(entry, "callable")));
				}
			}
			Map<UUID, Integer> unread = new HashMap<>();
			JsonElement counts = json.get("unread");
			if (counts != null && counts.isJsonObject()) {
				for (Map.Entry<String, JsonElement> entry : counts.getAsJsonObject().entrySet()) {
					try {
						unread.put(UUID.fromString(entry.getKey()), entry.getValue().getAsInt());
					} catch (RuntimeException ignored) {
						// kaputter Eintrag
					}
				}
			}
			String cleanName = ChatSafe.name(myName);
			return new Overview(myUuid, cleanName != null ? cleanName : "", friends, requests(json, "incoming"), requests(json, "outgoing"), unread);
		});
	}

	CompletableFuture<Result> request(String token, String name) {
		JsonObject body = new JsonObject();
		body.addProperty("name", name);
		return send(post("v1/friends/request", body, token)).thenApply(FriendsApi::result);
	}

	CompletableFuture<Result> accept(String token, UUID uuid) {
		return send(post("v1/friends/accept", uuidBody("uuid", uuid), token)).thenApply(FriendsApi::result);
	}

	/** Lehnt eine Anfrage ab oder zieht die eigene zurück. */
	CompletableFuture<Result> deny(String token, UUID uuid) {
		return send(post("v1/friends/deny", uuidBody("uuid", uuid), token)).thenApply(FriendsApi::result);
	}

	CompletableFuture<Result> remove(String token, UUID uuid) {
		return send(post("v1/friends/remove", uuidBody("uuid", uuid), token)).thenApply(FriendsApi::result);
	}

	// ------------------------------------------------------------------ Chat

	/** Die letzten Nachrichten mit diesem Freund (älteste zuerst); setzt „ungelesen“ zurück. */
	CompletableFuture<List<Message>> messages(String token, UUID with) {
		String query = "v1/friends/messages?with=" + URLEncoder.encode(with.toString(), StandardCharsets.UTF_8);
		return send(builder(query, token).GET().build()).thenApply(json -> {
			List<Message> result = new ArrayList<>();
			for (JsonObject entry : objects(json, "messages")) {
				Message message = message(entry);
				if (message != null) {
					result.add(message);
				}
			}
			return result;
		});
	}

	CompletableFuture<Message> send(String token, UUID to, String text) {
		JsonObject body = uuidBody("to", to);
		body.addProperty("text", text);
		return send(post("v1/friends/messages", body, token)).thenApply(json -> {
			JsonElement entry = json.get("message");
			Message message = entry != null && entry.isJsonObject() ? message(entry.getAsJsonObject()) : null;
			if (message == null) {
				throw new CompletionException(new ServerException(500, "Server hat die Nachricht nicht bestätigt"));
			}
			return message;
		});
	}

	CompletableFuture<Void> read(String token, UUID with) {
		return send(post("v1/friends/read", uuidBody("with", with), token)).thenApply(json -> null);
	}

	// ------------------------------------------------------------------ Anrufe

	/** Klingelnden Anruf ablehnen. */
	CompletableFuture<Void> declineCall(String token, String callId) {
		JsonObject body = new JsonObject();
		body.addProperty("callId", callId);
		return send(post("v1/friends/call/decline", body, token)).thenApply(json -> null);
	}

	/** Öffnet den WebSocket eines Anrufs; angemeldet wird mit der ersten Nachricht (nicht über die Adresse). */
	CallSocket callSocket(CallSocket.Handler handler) {
		return CallSocket.open(http, CallSocket.address(base), handler);
	}

	// ------------------------------------------------------------------ Live

	/**
	 * Öffnet die Live-Verbindung. Jede Zeile {@code data: {…}} kommt als JSON an {@code onEvent};
	 * {@code onEnd} meldet das Ende ({@code null} = mit {@link EventStream#close()} beendet).
	 * Alle Rückrufe kommen aus einem Hintergrund-Thread.
	 *
	 * @param calls dieses Spiel nimmt Anrufe an ({@code calls=1}, siehe docs/CALLS.md) – nur dann schickt der
	 *              Server {@code call}-Ereignisse und meldet uns Freunden als anrufbar
	 */
	void events(String token, boolean calls, EventStream stream, Consumer<JsonObject> onEvent, Runnable onOpen, Consumer<@Nullable Throwable> onEnd) {
		// Ohne Timeout: die Verbindung bleibt offen; tote Verbindungen erkennt Friends am fehlenden Lebenszeichen
		HttpRequest request = HttpRequest.newBuilder(base.resolve(calls ? "v1/friends/events?calls=1" : "v1/friends/events"))
			.header("Accept", "text/event-stream")
			.header("Authorization", "Bearer " + token)
			.GET()
			.build();
		http.sendAsync(request, HttpResponse.BodyHandlers.ofInputStream()).whenComplete((response, error) -> {
			if (error != null) {
				onEnd.accept(stream.closed ? null : error);
				return;
			}
			executor.execute(() -> read(stream, response, onEvent, onOpen, onEnd));
		});
	}

	private static void read(EventStream stream, HttpResponse<InputStream> response, Consumer<JsonObject> onEvent,
			Runnable onOpen, Consumer<@Nullable Throwable> onEnd) {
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
					try {
						JsonElement json = JsonParser.parseString(line.substring("data:".length()).trim());
						if (json.isJsonObject()) {
							onEvent.accept(json.getAsJsonObject());
						}
					} catch (RuntimeException ignored) {
						// kaputte Zeile überspringen
					}
				}
			}
		} catch (Exception e) {
			failure = e;
		} finally {
			onEnd.accept(stream.closed ? null : failure);
		}
	}

	// ------------------------------------------------------------------ Profile teilen

	/** Ob eine Server-Adresse gesetzt ist. */
	static boolean configured() {
		String raw = System.getProperty(URL_PROPERTY);
		return raw != null && !raw.isBlank();
	}

	/** Angemeldete Anfrage mit JSON hin und zurück ({@link ProfileShares}). */
	CompletableFuture<JsonObject> json(String method, String path, @Nullable JsonObject body, String token) {
		return send("GET".equals(method) ? builder(path, token).GET().build() : post(path, body != null ? body : new JsonObject(), token));
	}

	// ------------------------------------------------------------------ JSON

	static @Nullable Message message(JsonObject json) {
		String id = string(json, "id");
		UUID from = uuid(json, "from");
		UUID to = uuid(json, "to");
		String text = string(json, "text");
		if (id == null || from == null || to == null || text == null) {
			return null;
		}
		long at;
		try {
			String raw = string(json, "at");
			at = raw != null ? Instant.parse(raw).toEpochMilli() : System.currentTimeMillis();
		} catch (RuntimeException e) {
			at = System.currentTimeMillis();
		}
		// Ohne §-Formatierung, Steuer- und Bidi-Zeichen – der Text landet im Chat und im Freunde-Menü
		return new Message(id, from, to, ChatSafe.clean(text, MAX_TEXT), at);
	}

	private static Result result(JsonObject json) {
		String status = string(json, "status");
		return new Result(status != null ? status : "none", uuid(json, "uuid"), name(json, "name"));
	}

	private static List<Request> requests(JsonObject json, String key) {
		List<Request> result = new ArrayList<>();
		for (JsonObject entry : objects(json, key)) {
			UUID uuid = uuid(entry, "uuid");
			if (uuid != null) {
				result.add(new Request(uuid, nameOr(entry, uuid)));
			}
		}
		return result;
	}

	private static List<JsonObject> objects(JsonObject json, String key) {
		JsonElement value = json.get(key);
		List<JsonObject> result = new ArrayList<>();
		if (value != null && value.isJsonArray()) {
			for (JsonElement entry : (JsonArray) value) {
				if (entry.isJsonObject()) {
					result.add(entry.getAsJsonObject());
				}
			}
		}
		return result;
	}

	private static String nameOr(JsonObject json, UUID uuid) {
		String name = name(json, "name");
		return name != null ? name : uuid.toString().substring(0, 8);
	}

	/** Spielername aus dem JSON, bereinigt für Chat und Menü ({@link ChatSafe}); {@code null}, wenn er fehlt. */
	static @Nullable String name(JsonObject json, String key) {
		return ChatSafe.name(string(json, key));
	}

	static @Nullable String string(JsonObject json, String key) {
		JsonElement value = json.get(key);
		return value != null && value.isJsonPrimitive() ? value.getAsString() : null;
	}

	static @Nullable UUID uuid(JsonObject json, String key) {
		String raw = string(json, key);
		if (raw == null) {
			return null;
		}
		try {
			return UUID.fromString(raw);
		} catch (IllegalArgumentException e) {
			return null;
		}
	}

	private static JsonObject uuidBody(String key, UUID uuid) {
		JsonObject body = new JsonObject();
		body.addProperty(key, uuid.toString());
		return body;
	}

	// ------------------------------------------------------------------ HTTP

	private HttpRequest post(String path, JsonObject body, @Nullable String token) {
		return builder(path, token).POST(HttpRequest.BodyPublishers.ofString(GSON.toJson(body), StandardCharsets.UTF_8)).build();
	}

	private HttpRequest.Builder builder(String path, @Nullable String token) {
		HttpRequest.Builder builder = HttpRequest.newBuilder(base.resolve(path))
			.timeout(TIMEOUT)
			.header("Content-Type", "application/json");
		if (token != null) {
			builder.header("Authorization", "Bearer " + token);
		}
		return builder;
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
				// Die Meldung zeigt das Spiel im Menü und im Chat: ohne Formatierung und Steuerzeichen
				String error = ChatSafe.clean(string(json, "error"), MAX_ERROR);
				throw new CompletionException(
					new ServerException(response.statusCode(), !error.isEmpty() ? error : "HTTP " + response.statusCode()));
			}
			return json;
		});
	}

	/** Eigentliche Ursache aus CompletableFuture-Hüllen. */
	static Throwable unwrap(Throwable error) {
		Throwable cause = error;
		while ((cause instanceof CompletionException || cause instanceof java.io.UncheckedIOException)
			&& cause.getCause() != null) {
			cause = cause.getCause();
		}
		return cause;
	}
}
