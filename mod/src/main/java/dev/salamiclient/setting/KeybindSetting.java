package dev.salamiclient.setting;

import com.google.gson.JsonElement;
import com.google.gson.JsonPrimitive;
import com.mojang.blaze3d.platform.InputConstants;
import dev.salamiclient.util.Keys;
import net.minecraft.network.chat.Component;

/** Tastencode wie in {@link InputConstants} (bis 26.2 GLFW, ab 26.3 SDL-Scancode); {@link #NONE} = keine Taste. */
public final class KeybindSetting extends Setting<Integer> {
	public static final int NONE = Keys.NONE;

	public KeybindSetting(String id, int defaultKey) {
		super(id, defaultKey);
	}

	public int key() {
		return get();
	}

	public boolean isBound() {
		return get() != NONE;
	}

	/** Lokalisierter Tastenname, z. B. "R" oder "Rechte Umschalttaste". */
	public String keyName() {
		if (!isBound()) {
			return "-";
		}
		return InputConstants.Type.KEYSYM.getOrCreate(get()).getDisplayName().getString();
	}

	/** Tastenname für das Feld in den Menüs; ohne Taste „keine“. */
	public String shownName() {
		return isBound() ? keyName() : Component.translatable("salami.setting.no_key").getString();
	}

	/** Tastenname für Texte („Zoom-Taste (C) halten …“); ohne Taste „nicht belegt“. */
	public Component label() {
		return isBound() ? Component.literal(keyName()) : Component.translatable("salami.setting.unbound");
	}

	/** Nur gültige Tastencodes (siehe {@link Keys#isValid}); alles andere = keine Taste. */
	@Override
	protected Integer sanitize(Integer raw) {
		if (raw == null) {
			return defaultValue();
		}
		return Keys.isValid(raw) ? raw : NONE;
	}

	/**
	 * Gespeichert wird der Name der Taste („key.keyboard.k“) und nicht ihre Nummer: die Nummern sind bis
	 * 26.2 GLFW-Codes und ab 26.3 SDL-Scancodes. Mit Nummern läge eine Taste nach dem Wechsel der
	 * Minecraft-Version (oder über ein Profil für alle Versionen) plötzlich auf einer anderen.
	 */
	@Override
	public JsonElement toJson() {
		if (!isBound()) {
			return new JsonPrimitive(UNBOUND);
		}
		return new JsonPrimitive(InputConstants.Type.KEYSYM.getOrCreate(get()).getName());
	}

	private static final String UNBOUND = "none";

	@Override
	public void fromJson(JsonElement json) {
		if (json == null || !json.isJsonPrimitive()) {
			return;
		}
		if (json.getAsJsonPrimitive().isNumber()) {
			// alte Dateien: die Nummer, wie sie die Version kannte, die sie geschrieben hat
			double raw = json.getAsDouble();
			// Kommazahlen/NaN -> keine Taste; zu große Werte landen über sanitize() ebenfalls bei NONE
			set(raw == Math.rint(raw) ? (int) raw : NONE);
			return;
		}
		String name = json.getAsString();
		if (name.equals(UNBOUND)) {
			set(NONE);
			return;
		}
		try {
			InputConstants.Key key = InputConstants.getKey(name);
			set(key.getType() == InputConstants.Type.KEYSYM ? key.getValue() : NONE);
		} catch (RuntimeException unknown) {
			// unbekannter Name: Standard behalten
		}
	}
}
