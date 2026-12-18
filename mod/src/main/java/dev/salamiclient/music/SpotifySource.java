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
 * Spotify hat ohne Entwicklerzugang keine offene API. Die öffentliche Einbettungsseite
 * ({@code open.spotify.com/embed/playlist/<id>}, das Kästchen für fremde Webseiten) enthält die Titelliste aber
 * als JSON – daraus werden nur Titel, Interpret und Länge übernommen, nie Ton. Abgespielt wird in der
 * Spotify-App („In App öffnen“), gesteuert über „Läuft auf dem PC“. Ändert Spotify die Seite, meldet der
 * Import ehrlich, dass es nicht geht.
 */
public final class SpotifySource implements PlaylistSource {
	/** /playlist/<id>, /intl-de/album/<id>, /embed/playlist/<id> */
	private static final Pattern PATH = Pattern.compile("^/(?:intl-[a-z]{2}/)?(?:embed/)?(playlist|album)/([A-Za-z0-9]{10,40})/?$");
	private static final Pattern URI_FORM = Pattern.compile("^spotify:(playlist|album):([A-Za-z0-9]{10,40})$");
	private static final String DATA_START = "<script id=\"__NEXT_DATA__\" type=\"application/json\">";
	private static final int MAX_BYTES = 4 * 1024 * 1024;

	@Override
	public String id() {
		return "spotify";
	}

	@Override
	public String displayName() {
		return "Spotify";
	}

	@Override
	public boolean ownsHost(String host) {
		return host.equals("open.spotify.com") || host.equals("spotify.link") || host.equals("spotify.app.link");
	}

	@Override
	public @Nullable Ref match(@Nullable URI uri, String raw) {
		Matcher app = URI_FORM.matcher(raw);
		if (app.matches()) {
			return new Ref(this, app.group(1), app.group(2));
		}
		if (uri == null || uri.getHost() == null || uri.getPath() == null || !uri.getHost().equalsIgnoreCase("open.spotify.com")) {
			return null;
		}
		Matcher matcher = PATH.matcher(uri.getPath());
		return matcher.matches() ? new Ref(this, matcher.group(1), matcher.group(2)) : null;
	}

	@Override
	public Playlist fetch(Ref ref, Fetcher http) throws IOException {
		return parseEmbed(ref, http.get("https://open.spotify.com/embed/" + ref.kind() + "/" + ref.id(), MAX_BYTES));
	}

	// ------------------------------------------------------------------ reine Logik (Tests)

	/** Liest die Titelliste aus der Einbettungsseite; {@code ImportException("spotify")}, wenn sie dort nicht (mehr) steht. */
	static Playlist parseEmbed(Ref ref, String html) throws ImportException {
		int start = html.indexOf(DATA_START);
		int end = start < 0 ? -1 : html.indexOf("</script>", start);
		if (end < 0) {
			throw new ImportException("spotify");
		}
		JsonObject entity;
		try {
			JsonElement root = JsonParser.parseString(html.substring(start + DATA_START.length(), end));
			JsonObject data = Json.object(Json.object(Json.object(Json.object(root.getAsJsonObject(), "props"), "pageProps"), "state"), "data");
			entity = Json.object(data, "entity");
		} catch (RuntimeException e) {
			throw new ImportException("spotify");
		}
		JsonElement list = entity == null ? null : entity.get("trackList");
		if (list == null || !list.isJsonArray()) {
			// z. B. private Playlist: die Seite kommt, aber ohne Inhalt
			throw new ImportException("spotify");
		}
		List<Track> tracks = new ArrayList<>();
		for (JsonElement element : list.getAsJsonArray()) {
			if (!element.isJsonObject()) {
				continue;
			}
			JsonObject t = element.getAsJsonObject();
			Matcher uri = Pattern.compile("^spotify:track:([A-Za-z0-9]{10,40})$").matcher(Json.string(t, "uri"));
			String title = Json.string(t, "title");
			if (!uri.matches() || title.isBlank()) {
				continue;
			}
			// mehrere Interpreten trennt Spotify mit geschützten Leerzeichen
			String artist = Json.string(t, "subtitle").replace(' ', ' ');
			tracks.add(new Track(uri.group(1), title, artist, Json.integer(t, "duration") / 1000, "https://open.spotify.com/track/" + uri.group(1)));
		}
		if (tracks.isEmpty()) {
			throw new ImportException("empty");
		}
		String title = Json.string(entity, "name");
		if (title.isBlank()) {
			title = Json.string(entity, "title");
		}
		return new Playlist("spotify", ref.id(), ref.kind(), title.isBlank() ? "Spotify " + ref.id() : title,
			"https://open.spotify.com/" + ref.kind() + "/" + ref.id(), false, tracks);
	}
}
