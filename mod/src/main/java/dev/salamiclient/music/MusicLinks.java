package dev.salamiclient.music;

import org.jetbrains.annotations.Nullable;

import java.net.URI;
import java.util.List;
import java.util.Locale;

/** Erkennt aus einem eingefügten Link den Dienst und die Playlist. Reine Logik ohne Netz. */
public final class MusicLinks {
	/** Alle Dienste, deren Links der Import versteht. */
	public static final List<PlaylistSource> SOURCES = List.of(new DeezerSource(), new SpotifySource(), new LinerSource());

	private MusicLinks() {}

	/** Dienst zu einer gespeicherten Kennung oder {@code null}. */
	public static @Nullable PlaylistSource source(String id) {
		for (PlaylistSource source : SOURCES) {
			if (source.id().equals(id)) {
				return source;
			}
		}
		return null;
	}

	/** Eingefügten Text als Adresse lesen: Leerzeichen weg, fehlendes „https://“ ergänzen. {@code null} = keine Web-Adresse. */
	public static @Nullable URI uri(String raw) {
		String text = raw == null ? "" : raw.strip();
		if (text.isEmpty() || text.length() > 500 || text.chars().anyMatch(c -> c <= 0x20 || c == 0x7F)) {
			return null;
		}
		String lower = text.toLowerCase(Locale.ROOT);
		if (lower.startsWith("http://")) {
			text = "https://" + text.substring(7);
		} else if (!lower.startsWith("https://")) {
			if (text.contains(":") && !text.matches("^[^/:]+\\.[^/:]+(:\\d+)?(/.*)?$")) {
				return null; // anderes Schema (spotify:…, file:…)
			}
			text = "https://" + text;
		}
		try {
			URI uri = new URI(text);
			return uri.getHost() == null ? null : uri;
		} catch (Exception e) {
			return null;
		}
	}

	/** Erkennt Dienst, Art und Kennung; {@code null}, wenn kein Dienst den Link kennt (oder es ein Kurzlink ist). */
	public static PlaylistSource.@Nullable Ref parse(String raw) {
		String text = raw == null ? "" : raw.strip();
		URI uri = uri(text);
		for (PlaylistSource source : SOURCES) {
			PlaylistSource.Ref ref = source.match(uri, text);
			if (ref != null) {
				return ref;
			}
		}
		return null;
	}

	/** Gehört der Rechner zu einem der Dienste (Kurzlinks, Weiterleitungen)? */
	public static boolean knownHost(@Nullable String host) {
		if (host == null) {
			return false;
		}
		String lower = host.toLowerCase(Locale.ROOT);
		for (PlaylistSource source : SOURCES) {
			if (source.ownsHost(lower)) {
				return true;
			}
		}
		return false;
	}

	/** {@code host} ist {@code domain} oder eine Unterdomain davon. */
	static boolean hostIs(String host, String domain) {
		return host.equals(domain) || host.endsWith("." + domain);
	}
}
