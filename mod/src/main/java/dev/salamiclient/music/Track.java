package dev.salamiclient.music;

/**
 * Ein Titel einer importierten Playlist oder eine eigene Datei.
 *
 * @param id       Kennung beim Dienst (Deezer: Titel-ID für die Vorschau) oder Dateiname; nie leer
 * @param title    Titel
 * @param artist   Interpret oder leer
 * @param seconds  Länge des ganzen Titels in Sekunden, 0 = unbekannt
 * @param link     Seite des Titels beim Dienst oder leer
 */
public record Track(String id, String title, String artist, int seconds, String link) {
	public Track {
		id = id == null ? "" : id;
		title = clean(title, 200);
		artist = clean(artist, 200);
		seconds = Math.max(0, seconds);
		link = link == null ? "" : link;
	}

	/** Steuerzeichen und „§“ (Minecraft-Formatierung) raus, Länge begrenzen – die Texte kommen aus dem Netz. */
	public static String clean(String raw, int max) {
		if (raw == null) {
			return "";
		}
		StringBuilder out = new StringBuilder();
		raw.codePoints().filter(c -> c >= 0x20 && c != 0x7F && c != 0xA7).forEach(out::appendCodePoint);
		String text = out.toString().strip();
		return text.length() > max ? text.substring(0, text.offsetByCodePoints(0, Math.min(max, text.codePointCount(0, text.length())))) : text;
	}
}
