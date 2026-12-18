package dev.salamiclient.music;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import dev.salamiclient.SalamiClient;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.stream.Stream;

/**
 * Was der Player auf der Platte hat: importierte Playlists ({@code config/salami/music/playlists.json}, nur
 * Titellisten) und die eigenen Musikdateien des Spielers im selben Ordner.
 *
 * <p>Die Listen werden nur auf dem Client-Thread geändert; gelesen werden unveränderliche Kopien.
 */
public final class MusicLibrary {
	private static final Gson GSON = new GsonBuilder().setPrettyPrinting().disableHtmlEscaping().create();
	private static final long MAX_FILE_BYTES = 8L * 1024 * 1024;
	/** Mehr Playlists merkt sich der Player nicht. */
	public static final int MAX_PLAYLISTS = 50;
	/** Dateitypen, die der Player selbst abspielen kann. */
	public static final List<String> EXTENSIONS = List.of("ogg", "mp3", "wav");
	private static final int MAX_FILES = 500;

	private final Path directory;
	private List<Playlist> playlists = List.of();
	private List<Track> files = List.of();

	public MusicLibrary(Path directory) {
		this.directory = directory;
	}

	/** Ordner für eigene Musik (wird bei Bedarf angelegt). */
	public Path directory() {
		try {
			Files.createDirectories(directory);
		} catch (IOException e) {
			SalamiClient.LOG.warn("Musik-Ordner nicht anlegbar: {}", e.toString());
		}
		return directory;
	}

	private Path file() {
		return directory.resolve("playlists.json");
	}

	public List<Playlist> playlists() {
		return playlists;
	}

	public void load() {
		List<Playlist> list = new ArrayList<>();
		Path file = file();
		try {
			if (Files.isRegularFile(file) && Files.size(file) <= MAX_FILE_BYTES) {
				JsonElement root = JsonParser.parseString(Files.readString(file, StandardCharsets.UTF_8));
				JsonElement saved = root.isJsonObject() ? root.getAsJsonObject().get("playlists") : null;
				if (saved != null && saved.isJsonArray()) {
					for (JsonElement element : saved.getAsJsonArray()) {
						try {
							Playlist playlist = Playlist.fromJson(element.getAsJsonObject());
							if (list.size() < MAX_PLAYLISTS && !playlist.tracks().isEmpty()) {
								list.add(playlist);
							}
						} catch (RuntimeException e) {
							SalamiClient.LOG.info("Musik: gespeicherte Playlist übersprungen ({})", e.getMessage());
						}
					}
				}
			}
		} catch (IOException | RuntimeException e) {
			SalamiClient.LOG.warn("Musik: playlists.json nicht lesbar: {}", e.toString());
		}
		playlists = List.copyOf(list);
		scanFiles();
	}

	private void save() {
		JsonObject root = new JsonObject();
		JsonArray list = new JsonArray();
		playlists.forEach(p -> list.add(p.toJson()));
		root.add("playlists", list);
		try {
			Path target = file();
			Files.createDirectories(directory);
			Path temp = target.resolveSibling("playlists.json.tmp");
			Files.writeString(temp, GSON.toJson(root), StandardCharsets.UTF_8);
			Files.move(temp, target, StandardCopyOption.REPLACE_EXISTING);
		} catch (IOException e) {
			SalamiClient.LOG.warn("Musik: playlists.json nicht gespeichert: {}", e.toString());
		}
	}

	/** Nimmt eine importierte Playlist auf (ersetzt eine frühere Fassung derselben) und speichert. */
	public void put(Playlist playlist) {
		List<Playlist> list = new ArrayList<>(playlists);
		int existing = -1;
		for (int i = 0; i < list.size(); i++) {
			if (list.get(i).key().equals(playlist.key())) {
				existing = i;
			}
		}
		if (existing >= 0) {
			list.set(existing, playlist);
		} else {
			list.add(0, playlist);
			while (list.size() > MAX_PLAYLISTS) {
				list.remove(list.size() - 1);
			}
		}
		playlists = List.copyOf(list);
		save();
	}

	public void remove(String key) {
		List<Playlist> list = new ArrayList<>(playlists);
		if (list.removeIf(p -> p.key().equals(key))) {
			playlists = List.copyOf(list);
			save();
		}
	}

	// ------------------------------------------------------------------ eigene Dateien

	/** Eigene Musikdateien (Titel = Dateiname ohne Endung, {@link Track#id()} = Dateiname). */
	public List<Track> files() {
		return files;
	}

	/** Pfad zu einer eigenen Datei – nur direkt im Musik-Ordner, nie darüber hinaus. */
	public Path filePath(Track track) {
		Path path = directory.resolve(track.id()).normalize();
		return path.getParent() != null && path.getParent().equals(directory.normalize()) ? path : null;
	}

	/** Liest den Ordner neu ein. */
	public void scanFiles() {
		List<Track> list = new ArrayList<>();
		Path dir = directory();
		try (Stream<Path> entries = Files.list(dir)) {
			entries.filter(Files::isRegularFile)
				.map(p -> p.getFileName().toString())
				.filter(name -> EXTENSIONS.contains(extension(name)))
				.sorted(Comparator.comparing(name -> name.toLowerCase(Locale.ROOT)))
				.limit(MAX_FILES)
				.forEach(name -> list.add(fileTrack(name)));
		} catch (IOException | RuntimeException e) {
			SalamiClient.LOG.debug("Musik-Ordner nicht lesbar: {}", e.toString());
		}
		files = List.copyOf(list);
	}

	public static String extension(String name) {
		int dot = name.lastIndexOf('.');
		return dot < 0 ? "" : name.substring(dot + 1).toLowerCase(Locale.ROOT);
	}

	/** „Interpret - Titel.mp3“ wird getrennt, sonst ist der Dateiname der Titel. */
	static Track fileTrack(String name) {
		int dot = name.lastIndexOf('.');
		String base = (dot > 0 ? name.substring(0, dot) : name).replace('_', ' ').strip();
		int dash = base.indexOf(" - ");
		String artist = dash > 0 ? base.substring(0, dash).strip() : "";
		String title = dash > 0 ? base.substring(dash + 3).strip() : base;
		return new Track(name, title.isEmpty() ? name : title, artist, 0, "");
	}
}
