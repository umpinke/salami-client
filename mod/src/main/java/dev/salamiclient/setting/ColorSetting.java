package dev.salamiclient.setting;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonPrimitive;
import net.minecraft.util.Mth;

/**
 * ARGB-Farbe, frei wählbar im Farbwähler (Farbfeld, Farbton, Deckkraft, Hex) – optional mit Effekt:
 * Regenbogen (läuft durch alle Farbtöne), Verlauf (wandert zwischen zwei Farben) oder Pulsieren
 * (blendet zur zweiten Farbe und zurück), jeweils mit Tempo. Das ist die gemeinsame Farbquelle aller
 * Module: {@link #argb()} liefert die Farbe von jetzt, {@link #argbAt(float)} dieselbe um einen Anteil
 * des Umlaufs versetzt (für Wellen über Kanten, Tasten oder Buchstaben).
 *
 * <p>Gespeichert als {@code "#AARRGGBB"}, mit Effekt als
 * {@code {"color": "#AARRGGBB", "chroma": true, "mode": "rainbow", "speed": 4.0, "saturation": 80, "color2": "#…"}}.
 * {@code chroma} steht weiter dabei (und wird allein auch gelesen), damit ältere Versionen und alte
 * Dateien zusammenpassen.
 */
public final class ColorSetting extends Setting<Integer> {
	/** Schnellauswahl im Farbwähler – Salami-Töne zuerst. */
	public static final int[] PALETTE = {
		0xFFB23A3A, // Salami-Rot
		0xFFF3E3D3, // Fett-Weiß
		0xFF7A4A35, // Pelle-Braun
		0xFF2B1D1A, // Pfeffer-Schwarz
		0xFFFFFFFF,
		0xFFFF5555,
		0xFFFFAA00,
		0xFFFFFF55,
		0xFF55FF55,
		0xFF55FFFF,
		0xFF5555FF,
		0xFFFF55FF,
	};

	/** Was die Farbe über die Zeit tut. Neue Werte nur hinten anfügen (gespeichert wird der Name). */
	public enum Effect {
		/** Feste Farbe. */
		SOLID,
		/** Läuft durch alle Farbtöne. */
		RAINBOW,
		/** Wandert zwischen Farbe und zweiter Farbe hin und her. */
		GRADIENT,
		/** Blendet kurz zur zweiten Farbe und zurück (Herzschlag). */
		PULSE
	}

	public static final double DEFAULT_SPEED = 4.0;
	public static final double MIN_SPEED = 0.5;
	public static final double MAX_SPEED = 20.0;
	public static final int DEFAULT_SATURATION = 80;
	public static final int MIN_SATURATION = 20;
	public static final int DEFAULT_COLOR2 = 0xFFFFFFFF;

	private Effect effect = Effect.SOLID;
	/** Sekunden für einen ganzen Umlauf. */
	private double speed = DEFAULT_SPEED;
	/** Sättigung des Regenbogens in Prozent. */
	private int saturation = DEFAULT_SATURATION;
	private int color2 = DEFAULT_COLOR2;
	private boolean chromaAllowed = true;
	private boolean alphaAllowed = true;

	public ColorSetting(String id, int defaultArgb) {
		super(id, defaultArgb);
	}

	/** Kein Regenbogen (z. B. wenn jede Farbänderung eine Textur neu berechnet). */
	public ColorSetting noChroma() {
		chromaAllowed = false;
		effect = Effect.SOLID;
		return this;
	}

	/** Deckkraft wird nicht genutzt – Regler im Farbwähler ausblenden. */
	public ColorSetting noAlpha() {
		alphaAllowed = false;
		return this;
	}

	public boolean chromaAllowed() {
		return chromaAllowed;
	}

	public boolean alphaAllowed() {
		return alphaAllowed;
	}

	/** Regenbogen an? (Name aus der Zeit, als es nur diesen Effekt gab.) */
	public boolean isChroma() {
		return effect == Effect.RAINBOW;
	}

	public void setChroma(boolean on) {
		if (on) {
			setEffect(Effect.RAINBOW);
		} else if (effect == Effect.RAINBOW) {
			setEffect(Effect.SOLID);
		}
	}

	public Effect effect() {
		return effect;
	}

	/** Ändert sich die Farbe über die Zeit? */
	public boolean isAnimated() {
		return effect != Effect.SOLID;
	}

	public void setEffect(Effect next) {
		Effect value = next == null || !chromaAllowed ? Effect.SOLID : next;
		if (value != effect) {
			effect = value;
			notifyChanged();
		}
	}

	public void cycleEffect(int direction) {
		Effect[] all = Effect.values();
		setEffect(all[Math.floorMod(effect.ordinal() + (direction < 0 ? -1 : 1), all.length)]);
	}

	/** Sekunden je Umlauf. */
	public double speed() {
		return speed;
	}

	public void setSpeed(double seconds) {
		double value = Double.isNaN(seconds) ? DEFAULT_SPEED : Math.round(Math.clamp(seconds, MIN_SPEED, MAX_SPEED) * 2) / 2.0;
		if (value != speed) {
			speed = value;
			notifyChanged();
		}
	}

	/** Sättigung des Regenbogens in Prozent (20–100). */
	public int saturation() {
		return saturation;
	}

	public void setSaturation(int percent) {
		int value = Math.clamp(percent, MIN_SATURATION, 100);
		if (value != saturation) {
			saturation = value;
			notifyChanged();
		}
	}

	/** Zweite Farbe für Verlauf und Pulsieren. */
	public int color2() {
		return color2;
	}

	public void setColor2(int argb) {
		if (argb != color2) {
			color2 = argb;
			notifyChanged();
		}
	}

	/** Aktuelle Farbe – mit Effekt die von jetzt. */
	public int argb() {
		return argbAt(0F);
	}

	/**
	 * Farbe von jetzt, um {@code offset} Umläufe versetzt (0..1): Nachbarn mit steigendem Versatz ergeben
	 * eine Welle. Ohne Effekt immer die feste Farbe.
	 */
	public int argbAt(float offset) {
		if (effect == Effect.SOLID) {
			return get();
		}
		return compute(get(), color2, effect, speed, saturation, System.currentTimeMillis(), offset);
	}

	/**
	 * Die Effekt-Farbe zu einem Zeitpunkt (ohne Zustand, damit sie sich prüfen lässt).
	 *
	 * @param base       Grundfarbe (ihre Deckkraft bleibt; beim Regenbogen auch ihre Helligkeit, mindestens 60 %)
	 * @param second     zweite Farbe (Verlauf, Pulsieren)
	 * @param seconds    Sekunden je Umlauf
	 * @param saturation Sättigung des Regenbogens in Prozent
	 * @param offset     Versatz in Umläufen
	 */
	public static int compute(int base, int second, Effect effect, double seconds, int saturation, long timeMillis, float offset) {
		if (effect == null || effect == Effect.SOLID) {
			return base;
		}
		long period = Math.max(1, Math.round(Math.clamp(seconds, MIN_SPEED, MAX_SPEED) * 1000));
		float phase = (float) (Math.floorMod(timeMillis, period) / (double) period) + offset;
		phase -= (float) Math.floor(phase);
		return switch (effect) {
			case RAINBOW -> {
				float[] hsv = toHsv(base);
				yield fromHsv(phase, saturation / 100F, Math.max(0.6F, hsv[2]), base >>> 24);
			}
			// Dreieck: 0 → 1 → 0, weich an den Enden
			case GRADIENT -> mix(base, second, smooth(1F - Math.abs(2F * phase - 1F)));
			// kurzer Ausschlag im ersten Drittel, dann Ruhe
			case PULSE -> mix(base, second, phase < 0.35F ? (float) Math.sin(Math.PI * phase / 0.35F) : 0F);
			case SOLID -> base;
		};
	}

	private static float smooth(float t) {
		return t * t * (3F - 2F * t);
	}

	/** Mischt zwei ARGB-Farben ({@code t} = 0: {@code a}, 1: {@code b}), auch die Deckkraft. */
	public static int mix(int a, int b, float t) {
		float f = Math.clamp(t, 0F, 1F);
		int alpha = Math.round((a >>> 24) + ((b >>> 24) - (a >>> 24)) * f);
		int red = Math.round(((a >> 16) & 0xFF) + (((b >> 16) & 0xFF) - ((a >> 16) & 0xFF)) * f);
		int green = Math.round(((a >> 8) & 0xFF) + (((b >> 8) & 0xFF) - ((a >> 8) & 0xFF)) * f);
		int blue = Math.round((a & 0xFF) + ((b & 0xFF) - (a & 0xFF)) * f);
		return alpha << 24 | red << 16 | green << 8 | blue;
	}

	/** Früher: per Klick durch die Palette schalten (bleibt für Tastatur-/Rechtsklick-Bedienung). */
	public void cyclePalette(int direction) {
		int current = 0;
		for (int i = 0; i < PALETTE.length; i++) {
			if (PALETTE[i] == get()) {
				current = i;
				break;
			}
		}
		set(PALETTE[Math.floorMod(current + direction, PALETTE.length)]);
	}

	@Override
	public boolean isChanged() {
		return super.isChanged() || effect != Effect.SOLID;
	}

	@Override
	public void resetAll() {
		reset();
		setEffect(Effect.SOLID);
		setSpeed(DEFAULT_SPEED);
		setSaturation(DEFAULT_SATURATION);
		setColor2(DEFAULT_COLOR2);
	}

	// ------------------------------------------------------------------ HSV

	/** {Farbton, Sättigung, Helligkeit}, jeweils 0..1. */
	public static float[] toHsv(int argb) {
		int r = (argb >> 16) & 0xFF;
		int g = (argb >> 8) & 0xFF;
		int b = argb & 0xFF;
		int max = Math.max(r, Math.max(g, b));
		int min = Math.min(r, Math.min(g, b));
		float delta = max - min;
		float hue;
		if (delta == 0) {
			hue = 0;
		} else if (max == r) {
			hue = (g - b) / delta;
			if (hue < 0) {
				hue += 6;
			}
		} else if (max == g) {
			hue = (b - r) / delta + 2;
		} else {
			hue = (r - g) / delta + 4;
		}
		return new float[] {hue / 6F, max == 0 ? 0 : delta / max, max / 255F};
	}

	public static int fromHsv(float hue, float saturation, float value, int alpha) {
		float h = hue - (float) Math.floor(hue);
		return Mth.hsvToArgb(h, Math.clamp(saturation, 0, 1), Math.clamp(value, 0, 1), Math.clamp(alpha, 0, 255));
	}

	/** {@code #RRGGBB} bei voller Deckkraft, sonst {@code #AARRGGBB}. */
	public static String toHex(int argb) {
		return (argb >>> 24) == 0xFF ? String.format("#%06X", argb & 0xFFFFFF) : String.format("#%08X", argb);
	}

	/** Liest {@code RRGGBB}/{@code AARRGGBB} (mit oder ohne {@code #}); {@code null} bei ungültiger Eingabe. */
	public static Integer parseHex(String raw) {
		String hex = raw.trim();
		if (hex.startsWith("#")) {
			hex = hex.substring(1);
		}
		if (hex.length() != 6 && hex.length() != 8) {
			return null;
		}
		try {
			long parsed = Long.parseLong(hex, 16);
			return hex.length() == 6 ? (int) (0xFF000000L | parsed) : (int) parsed;
		} catch (NumberFormatException e) {
			return null;
		}
	}

	// ------------------------------------------------------------------ JSON

	@Override
	public JsonElement toJson() {
		JsonPrimitive color = new JsonPrimitive(String.format("#%08X", get()));
		if (effect == Effect.SOLID) {
			return color;
		}
		JsonObject json = new JsonObject();
		json.add("color", color);
		// ältere Versionen kennen nur diesen Schalter
		json.addProperty("chroma", effect == Effect.RAINBOW);
		json.addProperty("mode", effect.name().toLowerCase(java.util.Locale.ROOT));
		json.addProperty("speed", speed);
		json.addProperty("saturation", saturation);
		json.addProperty("color2", String.format("#%08X", color2));
		return json;
	}

	@Override
	public void fromJson(JsonElement json) {
		if (json == null) {
			return;
		}
		JsonElement color = json;
		Effect loaded = Effect.SOLID;
		double loadedSpeed = DEFAULT_SPEED;
		Integer loadedSaturation = null;
		int loadedColor2 = DEFAULT_COLOR2;
		if (json.isJsonObject()) {
			JsonObject obj = json.getAsJsonObject();
			color = obj.get("color");
			JsonElement flag = obj.get("chroma");
			if (flag != null && flag.isJsonPrimitive() && flag.getAsJsonPrimitive().isBoolean() && flag.getAsBoolean()) {
				loaded = Effect.RAINBOW;
			}
			JsonElement mode = obj.get("mode");
			if (mode != null && mode.isJsonPrimitive()) {
				for (Effect value : Effect.values()) {
					if (value.name().equalsIgnoreCase(mode.getAsString())) {
						loaded = value;
					}
				}
			}
			JsonElement speedJson = obj.get("speed");
			if (speedJson != null && speedJson.isJsonPrimitive() && speedJson.getAsJsonPrimitive().isNumber()) {
				loadedSpeed = speedJson.getAsDouble();
			}
			JsonElement saturationJson = obj.get("saturation");
			if (saturationJson != null && saturationJson.isJsonPrimitive() && saturationJson.getAsJsonPrimitive().isNumber()) {
				loadedSaturation = saturationJson.getAsInt();
			}
			JsonElement second = obj.get("color2");
			if (second != null && second.isJsonPrimitive()) {
				Integer parsed = parseHex(second.getAsString());
				if (parsed != null) {
					loadedColor2 = parsed;
				}
			}
		}
		if (color == null || !color.isJsonPrimitive()) {
			return;
		}
		String raw = color.getAsString().trim();
		if (raw.startsWith("#")) {
			raw = raw.substring(1);
		}
		try {
			long parsed = Long.parseLong(raw, 16);
			// #RRGGBB ohne Alpha -> voll deckend
			set(raw.length() <= 6 ? (int) (0xFF000000L | parsed) : (int) parsed);
		} catch (NumberFormatException ignored) {
			// ungültig -> Standardwert bleibt
		}
		if (loadedSaturation == null) {
			// Datei von früher (nur „chroma“): der Regenbogen nahm die Sättigung der Farbe, mindestens 60 %
			loadedSaturation = loaded == Effect.RAINBOW ? Math.max(60, Math.round(toHsv(get())[1] * 100)) : DEFAULT_SATURATION;
		}
		setEffect(loaded);
		setSpeed(loadedSpeed);
		setSaturation(loadedSaturation);
		setColor2(loadedColor2);
	}
}
