package dev.salamiclient.capes;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import dev.salamiclient.SalamiClient;
import net.minecraft.client.Minecraft;
import org.jetbrains.annotations.Nullable;

import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * Belohnungen aus Special Quests (z. B. die Weihnachts-Quest in der Salami-App) und Bundles
 * ({@link dev.salamiclient.cosmetics.BundleCatalog}): Manche Capes, Emotes, Hüte, Gürtel und Buddys gibt
 * es erst, wenn der Spieler sie im Launcher oder in der App abgeholt hat. Der Cape-Server weiß, was
 * freigeschaltet ist ({@code GET /v1/rewards}), und lehnt Gesperrtes ab; hier fragt das Spiel nach, damit
 * es Gesperrtes gar nicht erst trägt oder abspielt.
 *
 * <p>Solange die Antwort fehlt (offline, Start ohne Launcher), gilt alles mit Belohnung als gesperrt – die
 * Auswahl des Spielers bleibt dabei stehen und gilt, sobald die Antwort da ist. Alles auf dem Client-Thread.
 */
public final class Rewards {
	/** Capes mit Belohnung, falls der Server (noch) nichts gemeldet hat. Wie {@code BUILTIN_REWARDS} im Cape-Server. */
	private static final Map<String, String> DEFAULT_CAPES = Map.of("winter", "xmas2026");
	private static final Pattern ID = Pattern.compile("[a-z0-9_]{1,24}");
	/** So oft höchstens nachfragen; nach dem Abholen der Quest reicht ein neuer Blick ins Menü. */
	private static final long REFRESH_MS = 60_000L;

	private static final Set<String> owned = new HashSet<>();
	private static final Map<String, String> capes = new HashMap<>(DEFAULT_CAPES);
	/** Konto, zu dem {@link #owned} gehört. */
	private static @Nullable UUID loadedFor;
	/** Konto der letzten Anfrage – auch einer gescheiterten, sonst fragte ein gesperrter Hut jedes Bild neu. */
	private static @Nullable UUID askedFor;
	private static long fetchedAt;
	private static boolean loading;
	private static int revision;

	private Rewards() {}

	/** Belohnung, die das mitgelieferte Cape {@code name} braucht, sonst {@code null}. */
	public static @Nullable String capeReward(String name) {
		return capes.get(name);
	}

	/** Darf der Spieler das mitgelieferte Cape {@code name} tragen? */
	public static boolean capeUnlocked(String name) {
		refresh(false);
		return has(capes.get(name));
	}

	/**
	 * Ist die Belohnung freigeschaltet? {@code null} (keine nötig) → immer. Darf jedes Bild gefragt werden:
	 * Beim Server fragt das Spiel nur nach, solange sie fehlt, und höchstens einmal pro Minute.
	 */
	public static boolean has(@Nullable String reward) {
		if (reward == null || unlockedForTests) {
			return true;
		}
		if (!owned(reward)) {
			refresh(false);
		}
		return owned(reward);
	}

	private static boolean owned(String reward) {
		return owned.contains(reward) && Minecraft.getInstance().getUser().getProfileId().equals(loadedFor);
	}

	/** Die erste Antwort steht noch aus: gleich kann sich ändern, was der Spieler tragen darf. */
	static boolean waiting() {
		return loading && loadedFor == null;
	}

	/** Nur für Gametests: alle Belohnungen gelten als abgeholt (der Testspieler hat keine). */
	public static void unlockAllForTests(boolean on) {
		unlockedForTests = on;
		revision++;
	}

	private static boolean unlockedForTests;

	/** Zählt bei jeder Änderung hoch (Menüs bauen ihre Kacheln dann neu). */
	public static int revision() {
		return revision;
	}

	/** Beim Server nachfragen (höchstens einmal pro Minute, mit {@code force} sofort). */
	public static void refresh(boolean force) {
		Minecraft mc = Minecraft.getInstance();
		UUID player = mc.getUser().getProfileId();
		long now = System.currentTimeMillis();
		if (player == null || loading || (!force && player.equals(askedFor) && now - fetchedAt < REFRESH_MS)) {
			return;
		}
		CapeServer server = SharedCapes.currentServer();
		if (server == null) {
			return;
		}
		if (loadedFor != null && !player.equals(loadedFor)) {
			owned.clear(); // anderes Konto
			loadedFor = null;
			revision++;
		}
		loading = true;
		askedFor = player;
		fetchedAt = now;
		server.rewards(player).whenComplete((json, error) -> mc.execute(() -> {
			loading = false;
			if (error != null || json == null) {
				SalamiClient.LOG.debug("Belohnungen nicht geladen: {}", String.valueOf(CapeServer.unwrap(error)));
				return;
			}
			loadedFor = player;
			apply(json);
		}));
	}

	private static void apply(JsonObject json) {
		Set<String> nextOwned = new HashSet<>();
		JsonElement list = json.get("rewards");
		if (list != null && list.isJsonArray()) {
			for (JsonElement entry : list.getAsJsonArray()) {
				if (entry.isJsonPrimitive() && ID.matcher(entry.getAsString()).matches()) {
					nextOwned.add(entry.getAsString());
				}
			}
		}
		Map<String, String> nextCapes = new HashMap<>(DEFAULT_CAPES);
		JsonElement map = json.get("capes");
		if (map != null && map.isJsonObject()) {
			for (Map.Entry<String, JsonElement> entry : map.getAsJsonObject().entrySet()) {
				if (entry.getValue().isJsonPrimitive() && ID.matcher(entry.getValue().getAsString()).matches()) {
					nextCapes.put(entry.getKey(), entry.getValue().getAsString());
				}
			}
		}
		if (!nextOwned.equals(owned) || !nextCapes.equals(capes)) {
			owned.clear();
			owned.addAll(nextOwned);
			capes.clear();
			capes.putAll(nextCapes);
			revision++;
		}
	}
}
