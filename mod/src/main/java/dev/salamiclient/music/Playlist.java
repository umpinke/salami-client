package dev.salamiclient.music;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;

import java.util.ArrayList;
import java.util.List;

/**
 * Importierte Playlist: nur die Titelliste (Titel, Interpret, Länge), nie Musik.
 *
 * @param service  Kennung des Dienstes ({@link PlaylistSource#id()}), z. B. „deezer“
 * @param id       Kennung beim Dienst
 * @param kind     „playlist“ oder „album“
 * @param title    Name
 * @param link     Seite beim Dienst („In App öffnen“)
 * @param previews ob der Dienst offizielle 30-Sekunden-Vorschauen anbietet (Deezer)
 */
public record Playlist(String service, String id, String kind, String title, String link, boolean previews, List<Track> tracks) {
	/** Mehr Titel übernimmt ein Import nicht. */
	public static final int MAX_TRACKS = 2000;

	public Playlist {
		title = Track.clean(title, 120);
		tracks = List.copyOf(tracks.size() > MAX_TRACKS ? tracks.subList(0, MAX_TRACKS) : tracks);
	}

	/** Eindeutig über alle Dienste, z. B. „deezer:playlist:3155776842“. */
	public String key() {
		return service + ":" + kind + ":" + id;
	}

	public JsonObject toJson() {
		JsonObject json = new JsonObject();
		json.addProperty("service", service);
		json.addProperty("id", id);
		json.addProperty("kind", kind);
		json.addProperty("title", title);
		json.addProperty("link", link);
		json.addProperty("previews", previews);
		JsonArray list = new JsonArray();
		for (Track track : tracks) {
			JsonObject t = new JsonObject();
			t.addProperty("id", track.id());
			t.addProperty("title", track.title());
			t.addProperty("artist", track.artist());
			t.addProperty("seconds", track.seconds());
			t.addProperty("link", track.link());
			list.add(t);
		}
		json.add("tracks", list);
		return json;
	}

	/** Liest eine gespeicherte Playlist; wirft {@link RuntimeException} bei kaputten Daten. */
	public static Playlist fromJson(JsonObject json) {
		List<Track> tracks = new ArrayList<>();
		JsonElement list = json.get("tracks");
		if (list != null && list.isJsonArray()) {
			for (JsonElement element : list.getAsJsonArray()) {
				if (!element.isJsonObject()) {
					continue;
				}
				JsonObject t = element.getAsJsonObject();
				String id = Json.string(t, "id");
				String title = Json.string(t, "title");
				if (!id.isEmpty() && !title.isEmpty()) {
					tracks.add(new Track(id, title, Json.string(t, "artist"), Json.integer(t, "seconds"), Json.string(t, "link")));
				}
			}
		}
		String service = Json.string(json, "service");
		String id = Json.string(json, "id");
		if (!service.matches("[a-z]{2,20}") || !id.matches("[A-Za-z0-9]{1,40}")) {
			throw new IllegalArgumentException("Playlist ohne Dienst oder Kennung");
		}
		String kind = "album".equals(Json.string(json, "kind")) ? "album" : "playlist";
		return new Playlist(service, id, kind, Json.string(json, "title"), Json.string(json, "link"),
			json.has("previews") && json.get("previews").isJsonPrimitive() && json.get("previews").getAsBoolean(), tracks);
	}
}
