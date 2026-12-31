package dev.salamiclient.cosmetics.outfits;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import dev.salamiclient.modules.visual.BuddyModule;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;

/**
 * Alles, was man zugleich tragen kann, als IDs: Cape, Hüte, Körperteile, Flügel, Schild, Buddys samt Platz und Mini Me.
 * Leerer Text heißt: nichts davon. {@code cape} ist der Kachel-Schlüssel des Cosmetics-Menüs ({@code builtin:neon},
 * {@code official:frost}, {@code own:<id>}, {@code custom}).
 */
public record Look(String cape, List<String> hats, List<String> belts, String wings, String shield, List<BuddyModule.Choice> buddies,
		String miniMe, String miniMePlace) {
	public static final Look NOTHING = new Look("", List.of(), List.of(), "", "", List.of(), "", "");
	private static final Pattern ID = Pattern.compile("[a-z0-9_]{1,40}");
	private static final Pattern CAPE = Pattern.compile("custom|launcher|(builtin|official|own):[A-Za-z0-9_-]{1,64}");
	private static final Pattern NAME = Pattern.compile("[A-Za-z0-9_]{1,16}");
	/** Mehr als das trägt niemand; schützt vor unsinnig langen Listen in der Datei. */
	private static final int MAX_LIST = 12;

	public Look {
		hats = List.copyOf(hats);
		belts = List.copyOf(belts);
		buddies = List.copyOf(buddies);
	}

	/** Zahl der Teile. */
	public int count() {
		return hats.size() + belts.size() + buddies.size() + (cape.isEmpty() ? 0 : 1) + (wings.isEmpty() ? 0 : 1) + (shield.isEmpty() ? 0 : 1)
			+ (miniMe.isEmpty() ? 0 : 1);
	}

	/** Worin sich zwei Zusammenstellungen unterscheiden; {@code things} zählt einzelne Teile. */
	public record Difference(int things, String kind) {
		public boolean none() {
			return things == 0;
		}
	}

	/** Was gegenüber {@code other} anders ist; {@code kind} ist die Art ({@code cape}, {@code hat} …), wenn es nur ein Teil ist. */
	public Difference differenceTo(Look other) {
		int[] counts = {cape.equals(other.cape) ? 0 : 1, moved(hats, other.hats), moved(belts, other.belts), wings.equals(other.wings) ? 0 : 1,
			shield.equals(other.shield) ? 0 : 1, moved(buddies, other.buddies),
			miniMe.equals(other.miniMe) && miniMePlace.equals(other.miniMePlace) ? 0 : 1};
		String[] kinds = {"cape", "hat", "belt", "wings", "shield", "buddy", "minime"};
		int total = 0;
		String kind = "";
		for (int i = 0; i < counts.length; i++) {
			total += counts[i];
			kind = counts[i] > 0 ? kinds[i] : kind;
		}
		return new Difference(total, total == 1 ? kind : "");
	}

	/** Wie viele Plätze sich ändern: getauscht zählt einmal, die Reihenfolge gar nicht. */
	private static int moved(List<?> a, List<?> b) {
		int gone = (int) a.stream().filter(entry -> !b.contains(entry)).count();
		int added = (int) b.stream().filter(entry -> !a.contains(entry)).count();
		return Math.max(gone, added);
	}

	// ------------------------------------------------------------------ Datei

	private static final List<String> FIELDS = List.of("cape", "hats", "belts", "wings", "shield", "buddies", "minime");

	/** Überträgt die Teile unverändert, auch Unverständliches einer neueren Fassung. */
	static void copyParts(JsonObject from, JsonObject to) {
		for (String field : FIELDS) {
			if (from.has(field)) {
				to.add(field, from.get(field).deepCopy());
			} else {
				to.remove(field);
			}
		}
	}

	/** Schreibt die Teile nach {@code json}; was dort sonst noch steht, bleibt. */
	void write(JsonObject json) {
		text(json, "cape", cape);
		list(json, "hats", hats);
		list(json, "belts", belts);
		text(json, "wings", wings);
		text(json, "shield", shield);
		list(json, "buddies", buddies.stream().map(BuddyModule.Choice::toString).toList());
		if (miniMe.isEmpty()) {
			json.remove("minime");
		} else {
			JsonObject mini = json.get("minime") instanceof JsonObject old ? old : new JsonObject();
			mini.addProperty("name", miniMe);
			mini.addProperty("place", miniMePlace);
			json.add("minime", mini);
		}
	}

	private static void text(JsonObject json, String key, String value) {
		if (value.isEmpty()) {
			json.remove(key);
		} else {
			json.addProperty(key, value);
		}
	}

	private static void list(JsonObject json, String key, List<String> values) {
		JsonArray array = new JsonArray();
		values.forEach(array::add);
		json.add(key, array);
	}

	/** Liest die Teile; Unverständliches wird ausgelassen (in der Datei bleibt es stehen). */
	static Look read(JsonObject json) {
		List<BuddyModule.Choice> buddies = new ArrayList<>();
		for (String raw : strings(json, "buddies", Pattern.compile("[a-z0-9_]{1,24}:[a-z]{1,16}"))) {
			int colon = raw.indexOf(':');
			BuddyModule.Place place = BuddyModule.placeOf(raw.substring(colon + 1));
			if (place != null) {
				buddies.add(new BuddyModule.Choice(raw.substring(0, colon), place));
			}
		}
		JsonObject mini = json.get("minime") instanceof JsonObject object ? object : new JsonObject();
		String name = string(mini, "name", NAME);
		String place = string(mini, "place", ID);
		return new Look(string(json, "cape", CAPE), strings(json, "hats", ID), strings(json, "belts", ID), string(json, "wings", ID),
			string(json, "shield", ID), buddies, place.isEmpty() ? "" : name, name.isEmpty() ? "" : place);
	}

	private static String string(JsonObject json, String key, Pattern allowed) {
		JsonElement value = json.get(key);
		return value != null && value.isJsonPrimitive() && allowed.matcher(value.getAsString()).matches() ? value.getAsString() : "";
	}

	private static List<String> strings(JsonObject json, String key, Pattern allowed) {
		List<String> values = new ArrayList<>();
		if (json.get(key) instanceof JsonArray array) {
			for (JsonElement entry : array) {
				if (entry.isJsonPrimitive() && allowed.matcher(entry.getAsString()).matches() && values.size() < MAX_LIST
					&& !values.contains(entry.getAsString())) {
					values.add(entry.getAsString());
				}
			}
		}
		return values;
	}
}
