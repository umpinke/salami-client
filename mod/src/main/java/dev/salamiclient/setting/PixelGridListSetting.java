package dev.salamiclient.setting;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;

import java.util.ArrayList;
import java.util.List;

/** Gespeicherte Pixelbilder mit Namen (eigene Fadenkreuze), höchstens {@link #max()} Stück. */
public final class PixelGridListSetting extends Setting<List<PixelGrid>> {
	private final int max;

	public PixelGridListSetting(String id, int max) {
		super(id, List.of());
		this.max = max;
	}

	public int max() {
		return max;
	}

	public boolean isFull() {
		return get().size() >= max;
	}

	/** Hängt ein Bild an; {@code false}, wenn die Liste voll ist. */
	public boolean append(PixelGrid grid) {
		if (grid == null || isFull()) {
			return false;
		}
		List<PixelGrid> next = new ArrayList<>(get());
		next.add(grid);
		set(next);
		return true;
	}

	public void replace(int index, PixelGrid grid) {
		if (grid == null || index < 0 || index >= get().size()) {
			return;
		}
		List<PixelGrid> next = new ArrayList<>(get());
		next.set(index, grid);
		set(next);
	}

	public void remove(int index) {
		if (index < 0 || index >= get().size()) {
			return;
		}
		List<PixelGrid> next = new ArrayList<>(get());
		next.remove(index);
		set(next);
	}

	@Override
	protected List<PixelGrid> sanitize(List<PixelGrid> raw) {
		if (raw == null) {
			return List.of();
		}
		List<PixelGrid> clean = new ArrayList<>();
		for (PixelGrid grid : raw) {
			if (grid != null && clean.size() < max) {
				clean.add(grid);
			}
		}
		return List.copyOf(clean);
	}

	@Override
	public JsonElement toJson() {
		JsonArray array = new JsonArray();
		get().forEach(grid -> array.add(grid.toJson()));
		return array;
	}

	@Override
	public void fromJson(JsonElement json) {
		if (json == null || !json.isJsonArray()) {
			return;
		}
		List<PixelGrid> grids = new ArrayList<>();
		for (JsonElement element : json.getAsJsonArray()) {
			PixelGrid grid = PixelGrid.fromJson(element);
			if (grid != null) {
				grids.add(grid);
			}
		}
		set(grids);
	}
}
