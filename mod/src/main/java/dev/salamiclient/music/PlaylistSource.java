package dev.salamiclient.music;

import org.jetbrains.annotations.Nullable;

import java.io.IOException;
import java.net.URI;

/**
 * Ein Musikdienst, dessen Playlist-Links sich als Titelliste importieren lassen. Neuer Dienst: diese
 * Schnittstelle umsetzen und in {@link MusicLinks#SOURCES} eintragen – Bildschirm, Speicher und HUD kennen nur sie.
 *
 * <p>Importiert wird ausschließlich, was der Dienst öffentlich und ohne Schlüssel oder Anmeldung herausgibt;
 * Musik selbst wird nie geladen (Ausnahme: offizielle Vorschauen, siehe {@link #previewUrl}).
 */
public interface PlaylistSource {
	/** Kennung in gespeicherten Playlists, nur Kleinbuchstaben („deezer“). */
	String id();

	/** Name für die Oberfläche („Deezer“). */
	String displayName();

	/** Rechner, deren Links zu diesem Dienst gehören (auch Kurzlinks) – nur dorthin folgt der Import Weiterleitungen. */
	boolean ownsHost(String host);

	/** Erkennt einen Link dieses Dienstes ({@code uri} ist {@code null}, wenn {@code raw} keine Web-Adresse ist). */
	@Nullable Ref match(@Nullable URI uri, String raw);

	/** Lädt die Titelliste. Blockiert – nur im Hintergrund aufrufen. */
	Playlist fetch(Ref ref, Fetcher http) throws IOException;

	/**
	 * Frische Adresse der offiziellen Vorschau eines Titels oder {@code null}, wenn der Dienst keine anbietet.
	 * Blockiert – nur im Hintergrund aufrufen.
	 */
	default @Nullable String previewUrl(Track track, Fetcher http) throws IOException {
		return null;
	}

	/** Erkannter Link: Dienst, Art („playlist“, „album“) und Kennung. */
	record Ref(PlaylistSource source, String kind, String id) {}

	/** Netzzugriff für die Dienste (im Spiel {@link MusicHttp}, in Tests eine Attrappe). */
	interface Fetcher {
		/** Holt eine Seite als Text; wirft bei Fehlern, anderen Antworten als 200 und mehr als {@code maxBytes}. */
		String get(String url, int maxBytes) throws IOException;
	}

	/** Fehler mit übersetzbarer Meldung für den Spieler ({@code salami.music.error.<key>}). */
	final class ImportException extends IOException {
		private final String key;

		public ImportException(String key) {
			super(key);
			this.key = key;
		}

		public String translationKey() {
			return "salami.music.error." + key;
		}
	}
}
