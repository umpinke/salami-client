package dev.salamiclient.friends;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import dev.salamiclient.SalamiClient;
import dev.salamiclient.util.ChatSafe;
import net.minecraft.client.Minecraft;
import net.minecraft.network.chat.Component;
import org.jetbrains.annotations.Nullable;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import java.util.function.Consumer;
import java.util.function.Function;

/**
 * Einstellungs-Profile per Code teilen ({@code server/capes/shares.mjs}, README „Profile teilen“).
 *
 * <p>Benutzt die Anmeldung der Freunde. Ist das Freunde-Modul aus, meldet sich das Spiel nur für das Teilen an
 * (ohne Live-Verbindung – niemand sieht einen dadurch online). Alle Rückrufe kommen im Spiel-Thread.
 */
public final class ProfileShares {
	/** Wer den Code einlösen darf. */
	public enum Access {
		EVERYONE, FRIENDS, PEOPLE;

		public String id() {
			return name().toLowerCase(Locale.ROOT);
		}

		static Access of(@Nullable String id) {
			for (Access access : values()) {
				if (access.id().equals(id)) {
					return access;
				}
			}
			return EVERYONE;
		}
	}

	/** Ein eigener Code. */
	public record Share(String code, String name, Access access, List<String> people, int uses) {}

	/** Eingelöster Code: Name des Profils, wer es geteilt hat, Inhalt. */
	public record Opened(String name, String from, JsonObject data) {}

	/** Ergebnis oder Fehlertext (genau eins von beiden). */
	public record Outcome<T>(@Nullable T value, @Nullable Component error) {}

	private static final String KIND = "settings";
	private static final int MAX_NAME = 64;
	/** Eigenes Token, wenn das Freunde-Modul keins hat. */
	private static @Nullable String ownToken;
	private static @Nullable String ownUrl;

	private ProfileShares() {}

	/** Ob es überhaupt einen Server gibt (Start über den Salami-Launcher). */
	public static boolean available() {
		return FriendsApi.configured();
	}

	public static void create(String name, JsonObject data, Access access, List<String> people, Consumer<Outcome<Share>> done) {
		JsonObject body = access(access, people);
		body.addProperty("kind", KIND);
		body.addProperty("name", name);
		body.add("data", data);
		run("POST", "v1/shares", body, ProfileShares::share, done);
	}

	public static void update(String code, Access access, List<String> people, Consumer<Outcome<Share>> done) {
		JsonObject body = access(access, people);
		body.addProperty("code", code);
		run("POST", "v1/shares/update", body, ProfileShares::share, done);
	}

	public static void delete(String code, Consumer<Outcome<Boolean>> done) {
		JsonObject body = new JsonObject();
		body.addProperty("code", code);
		run("POST", "v1/shares/delete", body, json -> true, done);
	}

	/** Eigene Codes für Einstellungs-Profile (die der Launcher-Profile verwaltet der Launcher). */
	public static void list(Consumer<Outcome<List<Share>>> done) {
		run("GET", "v1/shares", null, json -> {
			List<Share> out = new ArrayList<>();
			if (json.get("shares") instanceof JsonArray array) {
				for (JsonElement entry : array) {
					if (entry instanceof JsonObject share && KIND.equals(FriendsApi.string(share, "kind"))) {
						out.add(share(share));
					}
				}
			}
			return List.copyOf(out);
		}, done);
	}

	public static void open(String code, Consumer<Outcome<Opened>> done) {
		JsonObject body = new JsonObject();
		body.addProperty("code", code);
		body.addProperty("kind", KIND);
		run("POST", "v1/shares/open", body, json -> {
			if (!(json.get("data") instanceof JsonObject data)) {
				throw new CompletionException(new FriendsApi.ServerException(500, "Der Code enthält kein lesbares Profil"));
			}
			String from = json.get("from") instanceof JsonObject owner ? FriendsApi.name(owner, "name") : null;
			return new Opened(ChatSafe.clean(FriendsApi.string(json, "name"), MAX_NAME), from != null ? from : "?", data);
		}, done);
	}

	private static JsonObject access(Access access, List<String> people) {
		JsonObject body = new JsonObject();
		body.addProperty("access", access.id());
		JsonArray names = new JsonArray();
		if (access == Access.PEOPLE) {
			people.forEach(names::add);
		}
		body.add("people", names);
		return body;
	}

	private static Share share(JsonObject json) {
		List<String> people = new ArrayList<>();
		if (json.get("people") instanceof JsonArray array) {
			for (JsonElement entry : array) {
				String name = entry instanceof JsonObject player ? FriendsApi.name(player, "name") : null;
				if (name != null) {
					people.add(name);
				}
			}
		}
		int uses = json.get("uses") instanceof JsonElement e && e.isJsonPrimitive() && e.getAsJsonPrimitive().isNumber() ? e.getAsInt() : 0;
		return new Share(ChatSafe.clean(FriendsApi.string(json, "code"), 16), ChatSafe.clean(FriendsApi.string(json, "name"), MAX_NAME),
			Access.of(FriendsApi.string(json, "access")), List.copyOf(people), uses);
	}

	// ------------------------------------------------------------------ Anmeldung und Aufruf

	private static <T> void run(String method, String path, @Nullable JsonObject body, Function<JsonObject, T> read, Consumer<Outcome<T>> done) {
		Minecraft mc = Minecraft.getInstance();
		FriendsApi api = Friends.apiForShares();
		if (api == null) {
			done.accept(new Outcome<>(null, Component.translatable("salami.shares.no_server")));
			return;
		}
		String property = System.getProperty(FriendsApi.URL_PROPERTY);
		if (!property.equals(ownUrl)) {
			ownUrl = property;
			ownToken = null;
		}
		String known = Friends.currentToken() != null ? Friends.currentToken() : ownToken;
		CompletableFuture<JsonObject> first = known != null ? api.json(method, path, body, known) : login(mc, api).thenCompose(t -> api.json(method, path, body, t));
		// Token abgelaufen: genau einmal neu anmelden
		CompletableFuture<JsonObject> request = known == null ? first : first.handle((json, failure) -> {
			if (failure == null) {
				return CompletableFuture.completedFuture(json);
			}
			if (FriendsApi.unwrap(failure) instanceof FriendsApi.ServerException server && server.status == 401) {
				return login(mc, api).thenCompose(t -> api.json(method, path, body, t));
			}
			return CompletableFuture.<JsonObject>failedFuture(failure);
		}).thenCompose(next -> next);
		request.thenApply(read).whenComplete((value, failure) -> mc.execute(() -> {
			if (failure == null) {
				done.accept(new Outcome<>(value, null));
				return;
			}
			Throwable cause = FriendsApi.unwrap(failure);
			SalamiClient.LOG.warn("Teilen fehlgeschlagen ({}): {}", path, cause.toString());
			done.accept(new Outcome<>(null, Friends.describe(cause)));
		}));
	}

	private static CompletableFuture<String> login(Minecraft mc, FriendsApi api) {
		return api.login(mc.getUser(), mc.services().sessionService()).thenApply(token -> {
			mc.execute(() -> ownToken = token);
			return token;
		});
	}

	/** Für Tests: statt der Anmeldung bei Mojang. */
	public static void tokenForTest(@Nullable String token) {
		ownUrl = System.getProperty(FriendsApi.URL_PROPERTY);
		ownToken = token;
	}
}
