package dev.salamiclient.music;

import dev.salamiclient.SalamiClient;
import org.jetbrains.annotations.Nullable;

import java.io.BufferedReader;
import java.io.BufferedWriter;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStreamWriter;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;

/**
 * Quelle „Läuft auf dem PC“: liest, was die Medien-App des Spielers (Spotify, Deezer, Browser …) gerade spielt,
 * und schickt ihr Pause/Weiter/Nächster/Zurück – über die Mediensteuerung des Betriebssystems, ohne Konto und
 * ohne Netz. Die Musik selbst läuft weiter in der App.
 *
 * <ul>
 * <li>Linux: MPRIS am Sitzungsbus über {@code dbus-send}.</li>
 * <li>Windows: ein kleiner PowerShell-Helfer, der die Mediensitzung von Windows liest
 *     (GlobalSystemMediaTransportControls); geht das nicht, sendet er nur Medientasten (dann ohne Titel).</li>
 * <li>macOS: {@code osascript} für Spotify und Musik.</li>
 * </ul>
 *
 * <p>Alles läuft in einem eigenen Thread; der Spiel-Thread liest nur den zuletzt gemerkten Stand. Abgefragt wird
 * nur, solange jemand hinsieht ({@link #keepAlive()}).
 */
public final class SystemMedia {
	/** Was die Quelle auf diesem Rechner kann. */
	public enum Support {
		/** Noch nicht geprüft. */
		UNKNOWN,
		/** Titel lesen und steuern. */
		FULL,
		/** Nur Medientasten – Titel bleiben unbekannt. */
		KEYS_ONLY,
		/** Auf diesem System gibt es keine Mediensteuerung. */
		NONE
	}

	public enum Command {
		TOGGLE, NEXT, PREVIOUS
	}

	private static final long POLL_MS = 1500;
	private static final long IDLE_MS = 4000;

	private final Path helperDir;
	private final BlockingQueue<Command> commands = new LinkedBlockingQueue<>();
	private volatile @Nullable NowPlaying now;
	private volatile Support support = Support.UNKNOWN;
	private volatile long wantedUntil;
	private volatile boolean stopped;
	private @Nullable Thread thread;

	/** @param helperDir Ordner für die Hilfsdatei unter Windows */
	public SystemMedia(Path helperDir) {
		this.helperDir = helperDir;
	}

	/** Zuletzt gelesener Stand oder {@code null} (nichts läuft, nichts gefunden). */
	public @Nullable NowPlaying now() {
		return now;
	}

	public Support support() {
		return support;
	}

	/** Jemand sieht hin (HUD an, Player offen): weiter abfragen. Startet den Thread bei Bedarf. */
	public synchronized void keepAlive() {
		wantedUntil = System.currentTimeMillis() + IDLE_MS;
		if (thread == null && !stopped) {
			thread = new Thread(this::run, "Salami Music Control");
			thread.setDaemon(true);
			thread.setPriority(Thread.MIN_PRIORITY);
			thread.start();
		}
	}

	public void send(Command command) {
		if (commands.size() < 8) {
			commands.add(command);
		}
		keepAlive();
	}

	/** Beim Beenden des Spiels: Thread und Hilfsprozess stoppen. */
	public synchronized void shutdown() {
		stopped = true;
		if (thread != null) {
			thread.interrupt();
		}
	}

	private void run() {
		Backend backend = null;
		try {
			backend = createBackend();
			long nextPoll = 0;
			while (!stopped) {
				Command command = commands.poll(250, TimeUnit.MILLISECONDS);
				long time = System.currentTimeMillis();
				if (command != null) {
					try {
						backend.command(command);
					} catch (IOException | RuntimeException e) {
						SalamiClient.LOG.debug("Musik: Befehl {} fehlgeschlagen: {}", command, e.toString());
					}
					// die App braucht einen Moment, bis sie den neuen Stand meldet
					nextPoll = time + 300;
					continue;
				}
				if (time > wantedUntil) {
					// niemand sieht hin: Helfer schlafen legen
					if (time > wantedUntil + 60_000) {
						backend.idle();
					}
					continue;
				}
				if (time >= nextPoll) {
					nextPoll = time + POLL_MS;
					try {
						now = backend.poll();
						support = backend.support();
					} catch (IOException | RuntimeException e) {
						now = null;
						support = backend.support();
						SalamiClient.LOG.debug("Musik: Abfrage fehlgeschlagen: {}", e.toString());
						// nicht jede Sekunde einen Prozess starten, der doch scheitert
						nextPoll = time + 10_000;
					}
				}
			}
		} catch (InterruptedException e) {
			// Spiel wird beendet
		} catch (Throwable t) {
			SalamiClient.LOG.warn("Musik: Mediensteuerung beendet: {}", t.toString());
			support = Support.NONE;
			now = null;
		} finally {
			if (backend != null) {
				backend.close();
			}
		}
	}

	private Backend createBackend() {
		String os = System.getProperty("os.name", "").toLowerCase(Locale.ROOT);
		if (os.contains("win")) {
			return new Windows(helperDir);
		}
		if (os.contains("mac") || os.contains("darwin")) {
			return new Mac();
		}
		if (os.contains("linux") || os.contains("bsd")) {
			return new Mpris();
		}
		return new None();
	}

	// ------------------------------------------------------------------ Prozesse

	/**
	 * Startet ein Programm, wartet höchstens {@code timeoutMs} und liefert seine Ausgabe. {@code null}, wenn es
	 * mit einem Fehler endet; zu lange laufende Prozesse werden beendet.
	 */
	static @Nullable String run(long timeoutMs, String... command) throws IOException {
		ProcessBuilder builder = new ProcessBuilder(command);
		builder.redirectError(ProcessBuilder.Redirect.DISCARD);
		builder.redirectInput(ProcessBuilder.Redirect.from(nullDevice()));
		Process process = builder.start();
		try {
			// die Ausgaben hier sind klein (wenige KB) und passen in den Puffer der Pipe
			if (!process.waitFor(timeoutMs, TimeUnit.MILLISECONDS)) {
				throw new IOException(command[0] + ": Zeitüberschreitung");
			}
			try (InputStream in = process.getInputStream()) {
				String output = new String(in.readNBytes(256 * 1024), StandardCharsets.UTF_8);
				return process.exitValue() == 0 ? output : null;
			}
		} catch (InterruptedException e) {
			Thread.currentThread().interrupt();
			throw new IOException("abgebrochen");
		} finally {
			process.destroyForcibly();
		}
	}

	private static java.io.File nullDevice() {
		return new java.io.File(System.getProperty("os.name", "").toLowerCase(Locale.ROOT).contains("win") ? "NUL" : "/dev/null");
	}

	private interface Backend {
		@Nullable NowPlaying poll() throws IOException;

		void command(Command command) throws IOException;

		Support support();

		/** Lange nicht gebraucht: Hilfsprozesse beenden (sie starten bei der nächsten Abfrage neu). */
		default void idle() {}

		default void close() {}
	}

	private static final class None implements Backend {
		@Override
		public @Nullable NowPlaying poll() {
			return null;
		}

		@Override
		public void command(Command command) {}

		@Override
		public Support support() {
			return Support.NONE;
		}
	}

	// ------------------------------------------------------------------ Linux

	private static final class Mpris implements Backend {
		private static final long TIMEOUT_MS = 1500;
		private Support support = Support.UNKNOWN;
		private @Nullable String player;

		private static String[] call(String destination, String path, String method, String... args) {
			List<String> command = new ArrayList<>(List.of("dbus-send", "--session", "--print-reply", "--reply-timeout=1000",
				"--dest=" + destination, path, method));
			command.addAll(List.of(args));
			return command.toArray(String[]::new);
		}

		@Override
		public @Nullable NowPlaying poll() throws IOException {
			String names;
			try {
				names = run(TIMEOUT_MS, call("org.freedesktop.DBus", "/org/freedesktop/DBus", "org.freedesktop.DBus.ListNames"));
			} catch (IOException e) {
				// dbus-send fehlt oder kein Sitzungsbus
				support = Support.NONE;
				throw e;
			}
			if (names == null) {
				support = Support.NONE;
				throw new IOException("kein Sitzungsbus");
			}
			support = Support.FULL;
			NowPlaying best = null;
			String bestName = null;
			List<String> players = MprisParser.players(names);
			for (String name : players.subList(0, Math.min(6, players.size()))) {
				String reply = run(TIMEOUT_MS, call(name, "/org/mpris/MediaPlayer2", "org.freedesktop.DBus.Properties.GetAll",
					"string:org.mpris.MediaPlayer2.Player"));
				if (reply == null) {
					continue;
				}
				Map<String, String> properties = MprisParser.properties(reply);
				NowPlaying state = MprisParser.nowPlaying(properties, name, System.currentTimeMillis());
				if (state == null) {
					continue;
				}
				// wer spielt, gewinnt; sonst der zuletzt gesteuerte; sonst der erste
				boolean better = best == null || (state.playing() && !best.playing())
					|| (state.playing() == best.playing() && name.equals(player));
				if (better) {
					best = state;
					bestName = name;
				}
			}
			player = bestName;
			return best;
		}

		@Override
		public void command(Command command) throws IOException {
			String target = player;
			if (target == null) {
				poll();
				target = player;
			}
			if (target == null) {
				return;
			}
			String method = switch (command) {
				case TOGGLE -> "PlayPause";
				case NEXT -> "Next";
				case PREVIOUS -> "Previous";
			};
			run(TIMEOUT_MS, call(target, "/org/mpris/MediaPlayer2", "org.mpris.MediaPlayer2.Player." + method));
		}

		@Override
		public Support support() {
			return support;
		}
	}

	// ------------------------------------------------------------------ Windows

	/**
	 * Antwortzeile des Windows-Helfers: {@code S<TAB>status<TAB>titel<TAB>interpret<TAB>stelle<TAB>länge<TAB>alter<TAB>app}
	 * (Texte Base64/UTF-8, Zeiten in ms, status wie {@code GlobalSystemMediaTransportControlsSessionPlaybackStatus}:
	 * 4 = läuft, 5 = Pause), {@code N} = keine Mediensitzung, {@code X} = nur Medientasten, {@code E} = Fehler.
	 */
	public static @Nullable NowPlaying parseWindowsLine(String line, long time) {
		String[] parts = line.split("\t", -1);
		if (parts.length < 8 || !parts[0].equals("S")) {
			return null;
		}
		try {
			int status = Integer.parseInt(parts[1]);
			if (status != 4 && status != 5) {
				return null;
			}
			long position = Long.parseLong(parts[4]);
			long length = Long.parseLong(parts[5]);
			long age = Math.max(0, Long.parseLong(parts[6]));
			boolean playing = status == 4;
			// Windows meldet die Stelle nur gelegentlich: seitdem vergangene Zeit dazurechnen (höchstens eine Titellänge)
			if (playing && length > 0) {
				position += Math.min(age, length);
			}
			return new NowPlaying(decode(parts[2]), decode(parts[3]), playing, length > 0 ? position : -1, length, windowsApp(decode(parts[7])), time);
		} catch (IllegalArgumentException e) {
			return null;
		}
	}

	private static String decode(String base64) {
		return new String(Base64.getDecoder().decode(base64), StandardCharsets.UTF_8);
	}

	/** „Spotify.exe“ → „Spotify“, „SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify“ → „Spotify“. */
	static String windowsApp(String id) {
		String name = id;
		int bang = name.lastIndexOf('!');
		if (bang >= 0 && bang < name.length() - 1) {
			name = name.substring(bang + 1);
		}
		if (name.toLowerCase(Locale.ROOT).endsWith(".exe")) {
			name = name.substring(0, name.length() - 4);
		}
		int slash = Math.max(name.lastIndexOf('\\'), name.lastIndexOf('/'));
		name = name.substring(slash + 1);
		return name.isEmpty() || name.length() > 30 ? "" : Character.toUpperCase(name.charAt(0)) + name.substring(1);
	}

	private static final class Windows implements Backend {
		private final Path directory;
		private @Nullable Process process;
		private @Nullable BufferedWriter input;
		private final BlockingQueue<String> lines = new LinkedBlockingQueue<>();
		private Support support = Support.UNKNOWN;
		private int failures;

		Windows(Path directory) {
			this.directory = directory;
		}

		private void start() throws IOException {
			if (process != null && process.isAlive()) {
				return;
			}
			close();
			if (failures >= 3) {
				throw new IOException("Helfer startet nicht");
			}
			Files.createDirectories(directory);
			Path script = directory.resolve("media-helper.ps1");
			try (InputStream in = SystemMedia.class.getResourceAsStream("/assets/salami/music/media-helper.ps1")) {
				if (in == null) {
					throw new IOException("media-helper.ps1 fehlt");
				}
				Files.write(script, in.readAllBytes());
			}
			ProcessBuilder builder = new ProcessBuilder("powershell.exe", "-NoLogo", "-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden",
				"-ExecutionPolicy", "Bypass", "-File", script.toString());
			builder.redirectError(ProcessBuilder.Redirect.DISCARD);
			Process started;
			try {
				started = builder.start();
			} catch (IOException e) {
				failures = 3;
				support = Support.NONE;
				throw e;
			}
			process = started;
			input = new BufferedWriter(new OutputStreamWriter(started.getOutputStream(), StandardCharsets.US_ASCII));
			lines.clear();
			BlockingQueue<String> target = lines;
			Thread reader = new Thread(() -> {
				try (BufferedReader out = new BufferedReader(new InputStreamReader(started.getInputStream(), StandardCharsets.US_ASCII))) {
					String line;
					while ((line = out.readLine()) != null) {
						if (line.length() <= 4096 && target.size() < 16) {
							target.add(line.strip());
						}
					}
				} catch (IOException e) {
					// Prozess beendet
				}
			}, "Salami Music Helper");
			reader.setDaemon(true);
			reader.start();
			// PowerShell braucht beim ersten Start einige Sekunden
			String ready = await(20_000);
			if (!"READY".equals(ready)) {
				failures++;
				close();
				throw new IOException("Helfer meldet sich nicht");
			}
		}

		private @Nullable String await(long timeoutMs) throws IOException {
			try {
				return lines.poll(timeoutMs, TimeUnit.MILLISECONDS);
			} catch (InterruptedException e) {
				Thread.currentThread().interrupt();
				throw new IOException("abgebrochen");
			}
		}

		private String ask(String word) throws IOException {
			start();
			BufferedWriter writer = input;
			if (writer == null) {
				throw new IOException("Helfer läuft nicht");
			}
			lines.clear();
			writer.write(word);
			writer.write("\n");
			writer.flush();
			String answer = await(5000);
			if (answer == null) {
				failures++;
				close();
				throw new IOException("Helfer antwortet nicht");
			}
			failures = 0;
			return answer;
		}

		private @Nullable NowPlaying read(String answer) {
			support = answer.startsWith("X") ? Support.KEYS_ONLY : Support.FULL;
			return parseWindowsLine(answer, System.currentTimeMillis());
		}

		@Override
		public @Nullable NowPlaying poll() throws IOException {
			return read(ask("poll"));
		}

		@Override
		public void command(Command command) throws IOException {
			read(ask(switch (command) {
				case TOGGLE -> "toggle";
				case NEXT -> "next";
				case PREVIOUS -> "prev";
			}));
		}

		@Override
		public Support support() {
			return support;
		}

		@Override
		public void idle() {
			close();
		}

		@Override
		public void close() {
			BufferedWriter writer = input;
			input = null;
			if (writer != null) {
				try {
					writer.write("quit\n");
					writer.close();
				} catch (IOException e) {
					// schon beendet
				}
			}
			Process running = process;
			process = null;
			if (running != null) {
				try {
					if (!running.waitFor(500, TimeUnit.MILLISECONDS)) {
						running.destroyForcibly();
					}
				} catch (InterruptedException e) {
					running.destroyForcibly();
					Thread.currentThread().interrupt();
				}
			}
		}
	}

	// ------------------------------------------------------------------ macOS

	/** Antwort des AppleScripts: {@code app<TAB>zustand<TAB>titel<TAB>interpret<TAB>länge<TAB>stelle}; Spotify nennt die Länge in ms, Musik in s. */
	public static @Nullable NowPlaying parseMacLine(String line, long time) {
		String[] parts = line.strip().split("\t", -1);
		if (parts.length < 6) {
			return null;
		}
		boolean playing = parts[1].equals("playing");
		if (!playing && !parts[1].equals("paused")) {
			return null;
		}
		try {
			double length = Double.parseDouble(parts[4].replace(',', '.'));
			double position = Double.parseDouble(parts[5].replace(',', '.'));
			long lengthMs = Math.round(parts[0].equals("Spotify") ? length : length * 1000);
			return new NowPlaying(parts[2], parts[3], playing, Math.round(position * 1000), lengthMs, parts[0], time);
		} catch (NumberFormatException e) {
			return null;
		}
	}

	private static final class Mac implements Backend {
		private static final String[] APPS = {"Spotify", "Music"};
		private Support support = Support.UNKNOWN;
		private @Nullable String app;

		/** Läuft die App? ({@code pgrep} fragt niemanden um Erlaubnis; AppleScript nur an laufende Apps – sonst startet es sie.) */
		private static boolean running(String name) throws IOException {
			return run(1500, "pgrep", "-x", name) != null;
		}

		private static String script(String name) {
			return "tell application \"" + name + "\"\n"
				+ "set st to (player state as string)\n"
				+ "if st is \"stopped\" then return \"" + name + "\" & tab & st\n"
				+ "return \"" + name + "\" & tab & st & tab & (name of current track) & tab & (artist of current track) & tab & "
				+ "((duration of current track) as string) & tab & ((player position) as string)\n"
				+ "end tell";
		}

		@Override
		public @Nullable NowPlaying poll() throws IOException {
			NowPlaying best = null;
			String bestApp = null;
			for (String name : APPS) {
				if (!running(name)) {
					continue;
				}
				String reply = run(3000, "osascript", "-e", script(name));
				NowPlaying state = reply == null ? null : parseMacLine(reply, System.currentTimeMillis());
				if (state != null && (best == null || (state.playing() && !best.playing()))) {
					best = state;
					bestApp = name;
				}
			}
			support = Support.FULL;
			app = bestApp;
			return best;
		}

		@Override
		public void command(Command command) throws IOException {
			String target = app;
			if (target == null) {
				for (String name : APPS) {
					if (target == null && running(name)) {
						target = name;
					}
				}
			}
			if (target == null) {
				return;
			}
			String verb = switch (command) {
				case TOGGLE -> "playpause";
				case NEXT -> "next track";
				case PREVIOUS -> "previous track";
			};
			run(3000, "osascript", "-e", "tell application \"" + target + "\" to " + verb);
		}

		@Override
		public Support support() {
			return support;
		}
	}
}
