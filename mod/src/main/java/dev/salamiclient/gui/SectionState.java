package dev.salamiclient.gui;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import dev.salamiclient.SalamiClient;

/**
 * Zugeklappte Abschnitte der Einstellungen („modul:abschnitt“). Stehen im freien {@code "gui"}-Teil der
 * Config unter {@code "collapsed_sections"} und gelten damit auch nach einem Neustart; Mods-Menü und
 * Panel-Ansicht teilen sich den Zustand. Ohne Config (Tests ohne Client) nur im Speicher.
 */
public final class SectionState {
	private static final String KEY = "collapsed_sections";
	private static final java.util.Set<String> FALLBACK = new java.util.HashSet<>();

	private SectionState() {}

	public static boolean isCollapsed(String key) {
		JsonArray list = list(false);
		if (list == null) {
			return FALLBACK.contains(key);
		}
		for (JsonElement element : list) {
			if (element.isJsonPrimitive() && key.equals(element.getAsString())) {
				return true;
			}
		}
		return false;
	}

	public static void setCollapsed(String key, boolean collapsed) {
		if (isCollapsed(key) == collapsed) {
			return;
		}
		JsonArray list = list(true);
		if (list == null) {
			if (collapsed) {
				FALLBACK.add(key);
			} else {
				FALLBACK.remove(key);
			}
			return;
		}
		if (collapsed) {
			list.add(key);
		} else {
			for (int i = list.size() - 1; i >= 0; i--) {
				if (list.get(i).isJsonPrimitive() && key.equals(list.get(i).getAsString())) {
					list.remove(i);
				}
			}
		}
		SalamiClient.get().config().markDirty();
	}

	private static JsonArray list(boolean create) {
		if (SalamiClient.get() == null || SalamiClient.get().config() == null) {
			return null;
		}
		JsonObject gui = SalamiClient.get().config().gui();
		if (gui.has(KEY) && gui.get(KEY).isJsonArray()) {
			return gui.getAsJsonArray(KEY);
		}
		if (!create) {
			return new JsonArray();
		}
		JsonArray list = new JsonArray();
		gui.add(KEY, list);
		return list;
	}
}
