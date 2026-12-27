package dev.salamiclient.gui;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import dev.salamiclient.SalamiClient;

import java.util.ArrayList;
import java.util.List;

/** Mit dem Stern markierte Mods (IDs); stehen im freien {@code "gui"}-Teil der Config. */
public final class Favorites {
	private static final String KEY = "favorites";

	private Favorites() {}

	/** Eine gespeicherte Liste von IDs, z. B. die Lieblings-Cosmetics. */
	public static List<String> list(String key) {
		List<String> ids = new ArrayList<>();
		if (SalamiClient.get().config().gui().get(key) instanceof JsonArray array) {
			for (JsonElement entry : array) {
				if (entry.isJsonPrimitive()) {
					ids.add(entry.getAsString());
				}
			}
		}
		return ids;
	}

	public static void set(String key, List<String> ids) {
		JsonArray next = new JsonArray();
		ids.forEach(next::add);
		SalamiClient.get().config().gui().add(key, next);
		SalamiClient.get().config().markDirty();
	}

	public static void toggle(String key, String id) {
		List<String> ids = list(key);
		if (!ids.remove(id)) {
			ids.add(id);
		}
		set(key, ids);
	}

	public static boolean contains(String id) {
		return list(KEY).contains(id);
	}

	public static void toggle(String id) {
		toggle(KEY, id);
	}
}
