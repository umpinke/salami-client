package dev.salamiclient.gui;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import dev.salamiclient.SalamiClient;

/** Mit dem Stern markierte Mods (IDs); stehen im freien {@code "gui"}-Teil der Config. */
public final class Favorites {
	private static final String KEY = "favorites";

	private Favorites() {}

	private static JsonArray list() {
		JsonElement value = SalamiClient.get().config().gui().get(KEY);
		return value != null && value.isJsonArray() ? value.getAsJsonArray() : new JsonArray();
	}

	public static boolean contains(String id) {
		for (JsonElement entry : list()) {
			if (entry.isJsonPrimitive() && entry.getAsString().equals(id)) {
				return true;
			}
		}
		return false;
	}

	public static void toggle(String id) {
		JsonArray next = new JsonArray();
		boolean removed = false;
		for (JsonElement entry : list()) {
			if (entry.isJsonPrimitive() && entry.getAsString().equals(id)) {
				removed = true;
			} else {
				next.add(entry);
			}
		}
		if (!removed) {
			next.add(id);
		}
		SalamiClient.get().config().gui().add(KEY, next);
		SalamiClient.get().config().markDirty();
	}
}
