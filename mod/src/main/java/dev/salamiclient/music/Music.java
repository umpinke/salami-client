package dev.salamiclient.music;

import dev.salamiclient.SalamiClient;
import dev.salamiclient.music.audio.Mp3Source;
import dev.salamiclient.music.audio.OggSource;
import dev.salamiclient.music.audio.PcmSource;
import dev.salamiclient.music.audio.WavSource;
import net.minecraft.client.Minecraft;
import org.jetbrains.annotations.Nullable;

import java.io.ByteArrayInputStream;
import java.io.BufferedInputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.Consumer;

/**
 * Der Musik-Player der Mod (Modul „Musik“): hält die drei Quellen zusammen.
 *
 * <ul>
 * <li>„Läuft auf dem PC“ ({@link SystemMedia}): Titel und Steuerung der Medien-App des Spielers.</li>
 * <li>Importierte Playlists ({@link MusicLibrary}, {@link PlaylistSource}): Titellisten; bei Deezer lässt sich
 *     die offizielle 30-Sekunden-Vorschau abspielen.</li>
 * <li>Eigene Dateien aus {@code config/salami/music/}.</li>
 * </ul>
 *
 * <p>Pause/Nächster/Zurück gehen an den eigenen Player ({@link MusicPlayer}), solange er einen Titel geladen
 * hat – sonst an die Medien-App. Ganze Titel der Dienste lädt oder streamt die Mod nie.
 */
public final class Music {
	/** Vorschauen sind rund 500 KB groß. */
	private static final int MAX_PREVIEW_BYTES = 3 * 1024 * 1024;
	private static final long PREVIEW_MS = 30_000;

	private static Music instance;

	private final MusicLibrary library;
	private final MusicHttp http = new MusicHttp();
	private final SystemMedia system;
	private final MusicPlayer player = new MusicPlayer();
	private final ExecutorService worker = Executors.newSingleThreadExecutor(r -> {
		Thread thread = new Thread(r, "Salami Music Import");
		thread.setDaemon(true);
		return thread;
	});
	private boolean importing;
	/** Nur für Tests: fester Stand statt der echten Quellen. */
	private @Nullable NowPlaying testNow;

	private Music(Path directory) {
		library = new MusicLibrary(directory);
		system = new SystemMedia(directory);
	}

	/** Beim Start der Mod. */
	public static void init(Path configDirectory) {
		instance = new Music(configDirectory.resolve("music"));
		instance.library.load();
	}

	public static Music get() {
		return instance;
	}

	public void shutdown() {
		player.shutdown();
		system.shutdown();
		worker.shutdownNow();
	}

	public MusicLibrary library() {
		return library;
	}

	public MusicPlayer player() {
		return player;
	}

	public SystemMedia system() {
		return system;
	}

	// ------------------------------------------------------------------ Stand und Steuerung

	/** Spielt der eigene Player (Vorschau, Datei)? Sonst gilt die Medien-App. */
	public boolean internal() {
		return player.active();
	}

	/** Was gerade läuft; fragt die Medien-App nur ab, solange das hier jemand aufruft. */
	public @Nullable NowPlaying now() {
		if (testNow != null) {
			return testNow;
		}
		if (player.active()) {
			return player.now();
		}
		system.keepAlive();
		return system.now();
	}

	public void toggle() {
		if (testNow != null) {
			NowPlaying t = testNow;
			testNow = new NowPlaying(t.title(), t.artist(), !t.playing(), t.positionNow(), t.lengthMs(), t.app(), System.currentTimeMillis());
		} else if (player.active()) {
			player.toggle();
		} else {
			system.send(SystemMedia.Command.TOGGLE);
		}
	}

	public void next() {
		if (player.active()) {
			player.next();
		} else {
			system.send(SystemMedia.Command.NEXT);
		}
	}

	public void previous() {
		if (player.active()) {
			player.previous();
		} else {
			system.send(SystemMedia.Command.PREVIOUS);
		}
	}

	/** Für Tests (Screenshots ohne laufende Medien-App): fester Stand, {@code null} schaltet wieder auf die echten Quellen. */
	public void showForTest(@Nullable NowPlaying state) {
		testNow = state;
	}

	/** Eigenen Player anhalten – danach gilt wieder die Medien-App. */
	public void stop() {
		player.stop();
	}

	// ------------------------------------------------------------------ Import

	/** Ergebnis eines Imports: die Playlist oder der Übersetzungsschlüssel der Fehlermeldung. */
	public record ImportResult(@Nullable Playlist playlist, @Nullable String errorKey) {}

	public boolean importing() {
		return importing;
	}

	/**
	 * Importiert die Playlist hinter einem Link im Hintergrund, speichert sie und meldet das Ergebnis auf dem
	 * Spiel-Thread.
	 */
	public void importLink(String link, Consumer<ImportResult> done) {
		if (importing) {
			return;
		}
		importing = true;
		String raw = link == null ? "" : link.strip();
		worker.execute(() -> {
			ImportResult result;
			try {
				result = new ImportResult(fetch(raw), null);
			} catch (PlaylistSource.ImportException e) {
				result = new ImportResult(null, e.translationKey());
			} catch (IOException | RuntimeException e) {
				SalamiClient.LOG.info("Musik: Import fehlgeschlagen: {}", MusicHttp.describe(e));
				result = new ImportResult(null, "salami.music.error.network");
			}
			ImportResult finished = result;
			Minecraft.getInstance().execute(() -> {
				importing = false;
				if (finished.playlist() != null) {
					library.put(finished.playlist());
				}
				done.accept(finished);
			});
		});
	}

	private Playlist fetch(String raw) throws IOException {
		PlaylistSource.Ref ref = MusicLinks.parse(raw);
		if (ref == null) {
			// Kurzlink (link.deezer.com/s/…): erst den Weiterleitungen folgen
			java.net.URI uri = MusicLinks.uri(raw);
			if (uri == null || !MusicLinks.knownHost(uri.getHost())) {
				throw new PlaylistSource.ImportException("unknown_link");
			}
			ref = MusicLinks.parse(http.resolve(uri.toString()));
			if (ref == null) {
				throw new PlaylistSource.ImportException("unknown_link");
			}
		}
		return ref.source().fetch(ref, http);
	}

	// ------------------------------------------------------------------ Abspielen

	/** Spielt die Vorschauen einer Playlist ab Titel {@code start}; {@code false}, wenn der Dienst keine hat. */
	public boolean playPreviews(Playlist playlist, int start, String label) {
		PlaylistSource source = MusicLinks.source(playlist.service());
		if (source == null || !playlist.previews()) {
			return false;
		}
		List<MusicPlayer.Item> items = new ArrayList<>();
		for (Track track : playlist.tracks()) {
			items.add(new MusicPlayer.Item(track, label, () -> preview(source, track)));
		}
		player.play(items, start);
		return true;
	}

	private PcmSource preview(PlaylistSource source, Track track) throws IOException {
		String url = source.previewUrl(track, http);
		if (url == null) {
			throw new PlaylistSource.ImportException("no_preview");
		}
		return new Mp3Source(new ByteArrayInputStream(http.bytes(url, MAX_PREVIEW_BYTES)), PREVIEW_MS);
	}

	/** Spielt die eigenen Dateien ab Datei {@code start}. */
	public void playFiles(int start, String label) {
		List<MusicPlayer.Item> items = new ArrayList<>();
		for (Track track : library.files()) {
			items.add(new MusicPlayer.Item(track, label, () -> open(library.filePath(track))));
		}
		player.play(items, start);
	}

	/** Öffnet eine Musikdatei nach ihrer Endung. */
	public static PcmSource open(@Nullable Path file) throws IOException {
		if (file == null || !Files.isRegularFile(file)) {
			throw new IOException("Datei fehlt");
		}
		return switch (MusicLibrary.extension(file.getFileName().toString())) {
			case "ogg" -> new OggSource(file);
			case "wav" -> new WavSource(file);
			case "mp3" -> new Mp3Source(new BufferedInputStream(Files.newInputStream(file), 64 * 1024), 0);
			default -> throw new IOException("unbekanntes Format");
		};
	}

	// ------------------------------------------------------------------ Betriebssystem

	/** Öffnet einen Link im Browser bzw. in der App des Dienstes, oder einen Ordner im Dateimanager. */
	public static void openExternally(String target) {
		String os = System.getProperty("os.name", "").toLowerCase(Locale.ROOT);
		String[] command;
		if (os.contains("win")) {
			command = new String[] {"rundll32", "url.dll,FileProtocolHandler", target};
		} else if (os.contains("mac") || os.contains("darwin")) {
			command = new String[] {"open", target};
		} else {
			command = new String[] {"xdg-open", target};
		}
		try {
			ProcessBuilder builder = new ProcessBuilder(command);
			builder.redirectOutput(ProcessBuilder.Redirect.DISCARD);
			builder.redirectError(ProcessBuilder.Redirect.DISCARD);
			builder.start();
		} catch (IOException | RuntimeException e) {
			SalamiClient.LOG.info("Musik: konnte nichts öffnen: {}", e.toString());
		}
	}

	/** Öffnet die Seite einer Playlist – nur https-Adressen der bekannten Dienste. */
	public static boolean openLink(String link) {
		java.net.URI uri = MusicLinks.uri(link);
		if (uri == null || !link.startsWith("https://") || !MusicLinks.knownHost(uri.getHost())) {
			return false;
		}
		openExternally(uri.toString());
		return true;
	}
}
