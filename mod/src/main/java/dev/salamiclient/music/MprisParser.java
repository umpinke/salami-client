package dev.salamiclient.music;

import org.jetbrains.annotations.Nullable;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Liest die Textausgabe von {@code dbus-send --print-reply} (Linux, MPRIS – die Mediensteuerung, die Spotify,
 * Browser, VLC usw. am Sitzungsbus anbieten). Reine Logik ohne Prozesse.
 */
public final class MprisParser {
	public static final String PREFIX = "org.mpris.MediaPlayer2.";

	private MprisParser() {}

	/** Namen aller Mediaplayer aus der Antwort von {@code org.freedesktop.DBus.ListNames}. */
	public static List<String> players(String listNamesReply) {
		List<String> names = new ArrayList<>();
		for (String raw : listNamesReply.split("\n")) {
			String value = quoted(raw.strip(), "string");
			// nur gültige Busnamen – der Name wird später als Argument an dbus-send gegeben
			if (value != null && value.startsWith(PREFIX) && value.length() <= 200 && value.matches("[A-Za-z0-9_.\\-]+") && !names.contains(value)) {
				names.add(value);
			}
		}
		return names;
	}

	/**
	 * Eigenschaften aus der Antwort von {@code Properties.GetAll("org.mpris.MediaPlayer2.Player")} als flache
	 * Tabelle: {@code PlaybackStatus}, {@code Position}, {@code xesam:title}, {@code xesam:artist} (mehrere mit
	 * „, “ verbunden), {@code mpris:length} …
	 */
	public static Map<String, String> properties(String getAllReply) {
		Map<String, String> map = new LinkedHashMap<>();
		String[] lines = getAllReply.split("\n");
		for (int i = 0; i < lines.length; i++) {
			if (!lines[i].strip().equals("dict entry(") || i + 2 >= lines.length) {
				continue;
			}
			String key = quoted(lines[i + 1].strip(), "string");
			String variant = lines[i + 2].strip();
			if (key == null || !variant.startsWith("variant")) {
				continue;
			}
			String value = variant.substring("variant".length()).strip();
			if (value.startsWith("array [")) {
				// Liste von Texten (Interpreten); bei einer Liste von Einträgen (Metadata) bleibt sie leer
				List<String> items = new ArrayList<>();
				for (int k = i + 3; k < lines.length; k++) {
					String item = lines[k].strip();
					String text = quoted(item, "string");
					if (text == null) {
						break;
					}
					items.add(text);
				}
				if (!items.isEmpty()) {
					map.putIfAbsent(key, String.join(", ", items));
				}
				continue;
			}
			String text = quoted(value, "string");
			if (text == null) {
				text = quoted(value, "object path");
			}
			if (text == null) {
				// Zahl oder Wahrheitswert: „int64 215000000“, „boolean true“, „double 1“
				int space = value.lastIndexOf(' ');
				text = space < 0 ? value : value.substring(space + 1);
			}
			map.putIfAbsent(key, text);
		}
		return map;
	}

	/** Zustand eines Players aus seinen Eigenschaften; {@code null}, wenn er gestoppt ist oder nichts geladen hat. */
	public static @Nullable NowPlaying nowPlaying(Map<String, String> properties, String busName, long now) {
		String status = properties.getOrDefault("PlaybackStatus", "");
		boolean playing = status.equals("Playing");
		if (!playing && !status.equals("Paused")) {
			return null;
		}
		String title = properties.getOrDefault("xesam:title", "");
		String artist = properties.getOrDefault("xesam:artist", "");
		long length = number(properties.get("mpris:length")) / 1000;
		long position = properties.containsKey("Position") ? number(properties.get("Position")) / 1000 : -1;
		return new NowPlaying(title, artist, playing, position, length, appName(busName), now);
	}

	/** „org.mpris.MediaPlayer2.spotify“ → „Spotify“, „….firefox.instance_1_23“ → „Firefox“. */
	public static String appName(String busName) {
		String name = busName.startsWith(PREFIX) ? busName.substring(PREFIX.length()) : busName;
		int dot = name.indexOf('.');
		if (dot > 0) {
			name = name.substring(0, dot);
		}
		return name.isEmpty() ? "" : Character.toUpperCase(name.charAt(0)) + name.substring(1);
	}

	private static long number(@Nullable String text) {
		if (text == null) {
			return 0;
		}
		try {
			return Math.max(0, (long) Double.parseDouble(text));
		} catch (NumberFormatException e) {
			return 0;
		}
	}

	/** Inhalt von {@code <type> "…"} (bis zum letzten Anführungszeichen der Zeile) oder {@code null}. */
	private static @Nullable String quoted(String line, String type) {
		if (!line.startsWith(type + " \"") || !line.endsWith("\"") || line.length() < type.length() + 3) {
			return null;
		}
		return line.substring(type.length() + 2, line.length() - 1);
	}
}
