package dev.salamiclient.setting;

import com.google.gson.JsonElement;

/**
 * Ein Pixelbild als Einstellung (das eigene Fadenkreuz). Bearbeitet wird es in einem eigenen
 * Zeichen-Bildschirm, nicht in der Zeile des Menüs.
 */
public final class PixelGridSetting extends Setting<PixelGrid> {
	public PixelGridSetting(String id, PixelGrid defaultValue) {
		super(id, defaultValue);
	}

	@Override
	public JsonElement toJson() {
		return get().toJson();
	}

	@Override
	public void fromJson(JsonElement json) {
		PixelGrid grid = PixelGrid.fromJson(json);
		if (grid != null) {
			set(grid);
		}
	}
}
