package dev.salamiclient.music;

/**
 * Was gerade läuft – für das HUD-Element und den Player.
 *
 * @param title      Titel (leer = unbekannt)
 * @param artist     Interpret oder leer
 * @param playing    läuft (sonst pausiert)
 * @param positionMs Stelle im Titel in Millisekunden zum Zeitpunkt {@code at}; -1 = unbekannt
 * @param lengthMs   Länge in Millisekunden; 0 = unbekannt
 * @param app        woher („Spotify“, „Vorschau“ …) oder leer
 * @param at         {@link System#currentTimeMillis()}, zu dem die Stelle galt
 */
public record NowPlaying(String title, String artist, boolean playing, long positionMs, long lengthMs, String app, long at) {
	public NowPlaying {
		title = Track.clean(title, 200);
		artist = Track.clean(artist, 200);
		app = Track.clean(app, 40);
		lengthMs = Math.max(0, lengthMs);
		positionMs = lengthMs > 0 ? Math.min(positionMs, lengthMs) : positionMs;
	}

	/** Stelle jetzt: läuft der Titel, zählt die Zeit seit der letzten Abfrage mit. */
	public long positionNow() {
		if (positionMs < 0) {
			return -1;
		}
		long now = playing ? positionMs + Math.max(0, System.currentTimeMillis() - at) : positionMs;
		return lengthMs > 0 ? Math.min(now, lengthMs) : now;
	}

	/** Anteil 0..1 oder -1, wenn Stelle oder Länge fehlen. */
	public float progress() {
		long position = positionNow();
		return position < 0 || lengthMs <= 0 ? -1f : Math.min(1f, position / (float) lengthMs);
	}

	/** „1:05“ oder „1:02:03“. */
	public static String time(long ms) {
		long seconds = Math.max(0, ms) / 1000;
		long hours = seconds / 3600;
		return hours > 0
			? String.format(java.util.Locale.ROOT, "%d:%02d:%02d", hours, seconds / 60 % 60, seconds % 60)
			: String.format(java.util.Locale.ROOT, "%d:%02d", seconds / 60, seconds % 60);
	}
}
