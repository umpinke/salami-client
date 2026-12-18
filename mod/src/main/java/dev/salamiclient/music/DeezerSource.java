package dev.salamiclient.music;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import org.jetbrains.annotations.Nullable;

import java.io.IOException;
import java.net.URI;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Deezer über die öffentliche API ohne Schlüssel ({@code https://api.deezer.com/playlist/<id>}). Sie liefert zu
 * jedem Titel auch die offizielle 30-Sekunden-Vorschau – deren Adresse läuft nach einigen Minuten ab und wird
 * deshalb erst direkt vor dem Abspielen frisch geholt ({@link #previewUrl}).
 */
public final class DeezerSource implements PlaylistSource {
	private static final String API = "https://api.deezer.com/";
	/** /playlist/123, /de/playlist/123, /us/album/123 */
	private static final Pattern PATH = Pattern.compile("^/(?:[a-z]{2}(?:-[a-z]{2})?/)?(playlist|album)/(\\d{1,18})/?$");
	private static final int MAX_BYTES = 4 * 1024 * 1024;
	private static final int MAX_PAGES = 20;

	@Override
	public String id() {
		return "deezer";
	}

	@Override
	public String displayName() {
		return "Deezer";
	}

	@Override
	public boolean ownsHost(String host) {
		return MusicLinks.hostIs(host, "deezer.com") || host.equals("deezer.page.link") || host.equals("dzr.page.link");
	}

	@Override
	public @Nullable Ref match(@Nullable URI uri, String raw) {
		if (uri == null || uri.getHost() == null || uri.getPath() == null) {
			return null;
		}
		String host = uri.getHost().toLowerCase(java.util.Locale.ROOT);
		if (!host.equals("deezer.com") && !host.equals("www.deezer.com")) {
			return null;
		}
		Matcher matcher = PATH.matcher(uri.getPath());
		return matcher.matches() ? new Ref(this, matcher.group(1), matcher.group(2)) : null;
	}

	@Override
	public Playlist fetch(Ref ref, Fetcher http) throws IOException {
		JsonObject root = json(http.get(API + ref.kind() + "/" + ref.id(), MAX_BYTES));
		checkError(root);
		List<Track> tracks = new ArrayList<>(tracks(root));
		// lange Playlists: der Rest kommt seitenweise
		int total = Json.integer(root, "nb_tracks");
		for (int page = 0; "playlist".equals(ref.kind()) && tracks.size() < Math.min(total, Playlist.MAX_TRACKS) && page < MAX_PAGES; page++) {
			JsonObject more = json(http.get(API + "playlist/" + ref.id() + "/tracks?limit=100&index=" + tracks.size(), MAX_BYTES));
			List<Track> next = trackList(more.get("data"), "");
			if (next.isEmpty()) {
				break;
			}
			tracks.addAll(next);
		}
		return playlist(ref, root, tracks);
	}

	@Override
	public @Nullable String previewUrl(Track track, Fetcher http) throws IOException {
		if (!track.id().matches("\\d{1,18}")) {
			return null;
		}
		JsonObject root = json(http.get(API + "track/" + track.id(), 256 * 1024));
		String preview = Json.string(root, "preview");
		URI uri = MusicLinks.uri(preview);
		// nur Vorschauen von Deezers eigenem Vorschau-Speicher
		return uri != null && preview.startsWith("https://") && MusicLinks.hostIs(uri.getHost().toLowerCase(java.util.Locale.ROOT), "dzcdn.net")
			? preview : null;
	}

	// ------------------------------------------------------------------ reine Logik (Tests)

	static JsonObject json(String body) throws IOException {
		try {
			JsonElement element = JsonParser.parseString(body);
			if (element.isJsonObject()) {
				return element.getAsJsonObject();
			}
		} catch (RuntimeException e) {
			// unten
		}
		throw new ImportException("bad_answer");
	}

	/** Deezer meldet Fehler als {@code {"error":{"type":…,"code":…}}} mit Status 200. */
	static void checkError(JsonObject root) throws ImportException {
		JsonObject error = Json.object(root, "error");
		if (error != null) {
			int code = Json.integer(error, "code");
			// 800 = gibt es nicht; 200/300 = braucht Anmeldung (private Playlist)
			throw new ImportException(code == 800 ? "not_found" : code == 200 || code == 300 ? "private" : "bad_answer");
		}
	}

	/** Titel aus der Antwort von {@code /playlist/<id>} oder {@code /album/<id>}. */
	static List<Track> tracks(JsonObject root) {
		JsonObject tracks = Json.object(root, "tracks");
		// Alben nennen den Interpreten nur einmal oben
		String albumArtist = Json.string(Json.object(root, "artist"), "name");
		return tracks == null ? List.of() : trackList(tracks.get("data"), albumArtist);
	}

	static List<Track> trackList(@Nullable JsonElement data, String fallbackArtist) {
		List<Track> list = new ArrayList<>();
		if (data == null || !data.isJsonArray()) {
			return list;
		}
		for (JsonElement element : data.getAsJsonArray()) {
			if (!element.isJsonObject()) {
				continue;
			}
			JsonObject t = element.getAsJsonObject();
			String id = Json.string(t, "id");
			String title = Json.string(t, "title");
			if (!id.matches("\\d{1,18}") || title.isBlank()) {
				continue;
			}
			String artist = Json.string(Json.object(t, "artist"), "name");
			String link = Json.string(t, "link");
			list.add(new Track(id, title, artist.isEmpty() ? fallbackArtist : artist, Json.integer(t, "duration"),
				link.startsWith("https://www.deezer.com/") ? link : "https://www.deezer.com/track/" + id));
		}
		return list;
	}

	static Playlist playlist(Ref ref, JsonObject root, List<Track> tracks) throws ImportException {
		if (tracks.isEmpty()) {
			throw new ImportException("empty");
		}
		String title = Json.string(root, "title");
		return new Playlist("deezer", ref.id(), ref.kind(), title.isBlank() ? "Deezer " + ref.id() : title,
			"https://www.deezer.com/" + ref.kind() + "/" + ref.id(), true, tracks);
	}
}
