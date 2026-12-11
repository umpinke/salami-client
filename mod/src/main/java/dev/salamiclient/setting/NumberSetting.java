package dev.salamiclient.setting;

import com.google.gson.JsonElement;
import com.google.gson.JsonPrimitive;

/** Zahl mit Minimum, Maximum und Schrittweite (Slider in der ClickGUI). */
public final class NumberSetting extends Setting<Double> {
	private final double min;
	private final double max;
	private final double step;
	/** Einheit hinter dem Wert in den Menüs („px“, „%“, „s“) oder leer. */
	private String unit = "";

	public NumberSetting(String id, double defaultValue, double min, double max, double step) {
		super(id, defaultValue);
		if (min >= max || step <= 0) {
			throw new IllegalArgumentException("Invalid range for setting " + id);
		}
		this.min = min;
		this.max = max;
		this.step = step;
	}

	public double min() {
		return min;
	}

	public double max() {
		return max;
	}

	public double step() {
		return step;
	}

	/** Einheit, die die Menüs hinter dem Wert zeigen (nur Anzeige, gespeichert wird die Zahl). */
	public NumberSetting unit(String unit) {
		this.unit = unit == null ? "" : unit;
		return this;
	}

	public String unit() {
		return unit;
	}

	public float floatValue() {
		return get().floatValue();
	}

	public int intValue() {
		return (int) Math.round(get());
	}

	/** Anteil 0..1 für die Slider-Darstellung. */
	public double fraction() {
		return (get() - min) / (max - min);
	}

	public void setFraction(double fraction) {
		set(min + Math.max(0, Math.min(1, fraction)) * (max - min));
	}

	@Override
	protected Double sanitize(Double raw) {
		if (raw == null || raw.isNaN()) {
			return defaultValue();
		}
		double snapped = min + Math.round((raw - min) / step) * step;
		// Rundungsartefakte (0.30000000000000004) vermeiden
		snapped = Math.round(snapped * 1_000_000d) / 1_000_000d;
		return Math.max(min, Math.min(max, snapped));
	}

	/** Anzeige ohne überflüssige Nachkommastellen, mit Einheit. */
	public String display() {
		return display(get());
	}

	/** Ein beliebiger Wert dieser Einstellung als Anzeige (z. B. der Standard im Tooltip). */
	public String display(double value) {
		return number(value) + (unit.isEmpty() ? "" : unit.equals("%") || unit.equals("×") ? unit : " " + unit);
	}

	/** Der Wert als Text ohne Einheit (zum Tippen im Menü). */
	public String number() {
		return number(get());
	}

	private String number(double v) {
		if (step >= 1 && v == Math.rint(v)) {
			return Integer.toString((int) v);
		}
		return String.format(java.util.Locale.ROOT, step >= 0.1 ? "%.1f" : step >= 0.01 ? "%.2f" : "%.3f", v);
	}

	/** Getippten Wert übernehmen (Komma oder Punkt); {@code false}, wenn es keine Zahl ist. */
	public boolean parse(String raw) {
		try {
			set(Double.parseDouble(raw.trim().replace(',', '.')));
			return true;
		} catch (NumberFormatException e) {
			return false;
		}
	}

	@Override
	public JsonElement toJson() {
		return new JsonPrimitive(get());
	}

	@Override
	public void fromJson(JsonElement json) {
		if (json != null && json.isJsonPrimitive() && json.getAsJsonPrimitive().isNumber()) {
			set(json.getAsDouble());
		}
	}
}
