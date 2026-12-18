package dev.salamiclient.music;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;

/** Tolerantes Lesen fremder JSON-Antworten: ein fehlendes oder falsch getyptes Feld ist leer bzw. 0, kein Absturz. */
final class Json {
	private Json() {}

	static String string(JsonObject object, String key) {
		JsonElement value = object == null ? null : object.get(key);
		return value != null && value.isJsonPrimitive() ? value.getAsString() : "";
	}

	static int integer(JsonObject object, String key) {
		JsonElement value = object == null ? null : object.get(key);
		if (value == null || !value.isJsonPrimitive()) {
			return 0;
		}
		try {
			double number = value.getAsDouble();
			return Double.isNaN(number) ? 0 : (int) Math.max(Integer.MIN_VALUE, Math.min(Integer.MAX_VALUE, number));
		} catch (NumberFormatException e) {
			return 0;
		}
	}

	static JsonObject object(JsonObject object, String key) {
		JsonElement value = object == null ? null : object.get(key);
		return value != null && value.isJsonObject() ? value.getAsJsonObject() : null;
	}
}
