package dev.salamiclient.setting;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Liste von Strings (z. B. Wörter für den Chat-Filter). Im Einstellungsfenster als eine Zeile
 * mit Kommas bearbeitbar ({@link #joined()}/{@link #setJoined}); die Panel-Ansicht zeigt die Anzahl.
 * Einträge werden klein geschrieben gespeichert.
 */
public final class StringListSetting extends Setting<List<String>> {
	/** Ohne {@link #limit} unbegrenzt und nicht im Menü bearbeitbar (z. B. die Slots eines Kits, mit Doppelten). */
	private int maxEntries = Integer.MAX_VALUE;
	private int maxLength = Integer.MAX_VALUE;
	private boolean editable;

	public StringListSetting(String id, List<String> defaultValue) {
		super(id, List.copyOf(defaultValue));
	}

	/**
	 * Wortliste zum Bearbeiten im Menü: höchstens so viele Einträge, jeder höchstens {@code maxLength}
	 * Zeichen, keine Doppelten.
	 */
	public StringListSetting limit(int maxEntries, int maxLength) {
		this.maxEntries = maxEntries;
		this.maxLength = maxLength;
		this.editable = true;
		return this;
	}

	/** Im Einstellungsfenster als Zeile bearbeitbar? */
	public boolean editable() {
		return editable;
	}

	public int maxEntries() {
		return maxEntries;
	}

	/** Längster Text, den {@link #setJoined} annimmt. */
	public int maxJoinedLength() {
		return editable ? maxEntries * (maxLength + 2) : 0;
	}

	/** Alle Einträge mit Komma getrennt (zum Bearbeiten in einer Zeile). */
	public String joined() {
		return String.join(", ", get());
	}

	/** Übernimmt eine mit Kommas (oder Semikolons) getrennte Zeile. */
	public void setJoined(String line) {
		set(line == null ? List.of() : List.of(line.split("[,;]")));
	}

	@Override
	protected List<String> sanitize(List<String> raw) {
		if (raw == null) {
			return defaultValue();
		}
		List<String> cleaned = new ArrayList<>(raw.size());
		for (String entry : raw) {
			if (entry == null || entry.isBlank() || cleaned.size() >= maxEntries) {
				continue;
			}
			String text = entry.trim().toLowerCase(Locale.ROOT);
			if (text.length() > maxLength) {
				text = text.substring(0, maxLength);
			}
			if (!editable || !cleaned.contains(text)) {
				cleaned.add(text);
			}
		}
		return List.copyOf(cleaned);
	}

	@Override
	public JsonElement toJson() {
		JsonArray array = new JsonArray();
		get().forEach(array::add);
		return array;
	}

	@Override
	public void fromJson(JsonElement json) {
		if (json == null || !json.isJsonArray()) {
			return;
		}
		List<String> values = new ArrayList<>();
		for (JsonElement element : json.getAsJsonArray()) {
			if (element.isJsonPrimitive()) {
				values.add(element.getAsString());
			}
		}
		set(values);
	}
}
