package dev.salamiclient.setting;

import com.google.gson.JsonElement;
import com.google.gson.JsonPrimitive;

import java.util.ArrayList;
import java.util.List;
import java.util.function.Supplier;

/**
 * Auswahl eines Geräts dieses Rechners (Mikrofon, Lautsprecher) nach Namen; leer = Standardgerät des Systems.
 * Welche es gibt, sagt {@code devices} bei jedem Öffnen neu. Ein gemerktes Gerät, das gerade nicht
 * angeschlossen ist, bleibt gewählt und in der Liste.
 */
public final class DeviceSetting extends Setting<String> {
	public static final String DEFAULT = "";
	private static final int MAX_LENGTH = 256;

	private final Supplier<List<String>> devices;

	public DeviceSetting(String id, Supplier<List<String>> devices) {
		super(id, DEFAULT);
		this.devices = devices;
	}

	/** Wählbare Werte: erst das Standardgerät, dann alle vorhandenen. */
	public List<String> choices() {
		List<String> list = new ArrayList<>();
		list.add(DEFAULT);
		list.addAll(devices.get());
		if (!list.contains(get())) {
			list.add(get());
		}
		return list;
	}

	public void cycle(int direction) {
		List<String> list = choices();
		set(list.get(Math.floorMod(list.indexOf(get()) + (direction < 0 ? -1 : 1), list.size())));
	}

	@Override
	protected String sanitize(String raw) {
		return raw == null || raw.length() > MAX_LENGTH ? DEFAULT : raw;
	}

	@Override
	public JsonElement toJson() {
		return new JsonPrimitive(get());
	}

	@Override
	public void fromJson(JsonElement json) {
		if (json != null && json.isJsonPrimitive() && json.getAsJsonPrimitive().isString()) {
			set(json.getAsString());
		}
	}
}
