package dev.salamiclient.gametest;

import com.mojang.blaze3d.platform.InputConstants;
import dev.salamiclient.SalamiClient;
import dev.salamiclient.gui.MusicScreen;
import dev.salamiclient.module.ModuleManager;
import dev.salamiclient.modules.hud.MusicModule;
import dev.salamiclient.music.MprisParser;
import dev.salamiclient.music.Music;
import dev.salamiclient.music.MusicLinks;
import dev.salamiclient.music.NowPlaying;
import dev.salamiclient.music.Playlist;
import dev.salamiclient.music.PlaylistSource;
import dev.salamiclient.music.SystemMedia;
import dev.salamiclient.music.Track;
import dev.salamiclient.music.audio.PcmSource;
import net.fabricmc.fabric.api.client.gametest.v1.FabricClientGameTest;
import net.fabricmc.fabric.api.client.gametest.v1.context.ClientGameTestContext;
import net.fabricmc.fabric.api.client.gametest.v1.context.TestSingleplayerContext;
import net.minecraft.client.gui.screens.ChatScreen;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * Modul „Musik“: Link-Erkennung, Deezer- und Spotify-Antworten, MPRIS-Ausgabe, die Decoder (mp3, ogg, wav),
 * Klick auf das HUD-Element bei offenem Chat und Bilder von HUD-Element und Player. Ohne Netz und ohne Ton –
 * die Antworten der Dienste sind hier nachgebaut.
 */
public final class SalamiMusicGameTest implements FabricClientGameTest {
	private static final String DEEZER_PLAYLIST = """
		{"id":908622995,"title":"Zocken §mit Musik","nb_tracks":3,"tracks":{"data":[
		{"id":3135556,"title":"Harder, Better, Faster, Stronger","duration":224,"link":"https://www.deezer.com/track/3135556",
		 "preview":"https://cdnt-preview.dzcdn.net/x.mp3","artist":{"name":"Daft Punk"}},
		{"id":"kaputt","title":"ohne Kennung","artist":{"name":"X"}},
		{"id":916424,"title":"Without Me","duration":"290","artist":{"name":"Eminem"}},
		{"id":1109731,"title":"","artist":{"name":"leer"}},
		{"id":2,"title":"Nur Titel"}]}}""";
	private static final String SPOTIFY_EMBED = """
		<html><body><script id="__NEXT_DATA__" type="application/json">{"props":{"pageProps":{"state":{"data":{"entity":
		{"name":"Lernen","trackList":[{"uri":"spotify:track:3zOYmiNOuyDL0ClxJcEJ0T","title":"Stop The Wedding!","subtitle":"Ashe,\\u00a0FINNEAS",
		"duration":198840,"audioPreview":{"url":"https://p.scdn.co/mp3-preview/x"}},{"uri":"quatsch","title":"Nein"}]}}}}}}</script></body></html>""";
	private static final String MPRIS_REPLY = """
		method return time=1797635767.366856 sender=:1.1 -> destination=:1.4 serial=3 reply_serial=2
		   array [
		      dict entry(
		         string "PlaybackStatus"
		         variant             string "Paused"
		      )
		      dict entry(
		         string "Position"
		         variant             int64 12345000
		      )
		      dict entry(
		         string "Metadata"
		         variant             array [
		               dict entry(
		                  string "mpris:length"
		                  variant                      int64 215000000
		               )
		               dict entry(
		                  string "xesam:title"
		                  variant                      string "Größe "Test" – Lied"
		               )
		               dict entry(
		                  string "xesam:artist"
		                  variant                      array [
		                        string "Erste Band"
		                        string "Zweite"
		                     ]
		               )
		            ]
		      )
		   ]
		""";

	@Override
	public void runTest(ClientGameTestContext context) {
		if (!GametestCompat.selected(this)) {
			return;
		}
		testLinks();
		testImportParsing();
		testSystemParsing();
		testDecoders(context);
		testHudAndScreen(context);
	}

	// ------------------------------------------------------------------ reine Logik

	private static String ref(String link) {
		PlaylistSource.Ref ref = MusicLinks.parse(link);
		return ref == null ? null : ref.source().id() + ":" + ref.kind() + ":" + ref.id();
	}

	private static void testLinks() {
		equal(ref("https://www.deezer.com/de/playlist/3155776842"), "deezer:playlist:3155776842", "Deezer link with language");
		equal(ref(" https://www.deezer.com/playlist/3155776842?utm_source=x "), "deezer:playlist:3155776842", "Deezer link with query");
		equal(ref("deezer.com/us/album/6155526"), "deezer:album:6155526", "Deezer link without scheme");
		equal(ref("https://www.deezer.com/de/track/62710442"), null, "Deezer track link is not a playlist");
		equal(ref("https://link.deezer.com/s/30abc"), null, "Deezer short link needs resolving");
		check(MusicLinks.knownHost("link.deezer.com"), "Deezer short link host unknown");
		check(!MusicLinks.knownHost("evildeezer.com") && !MusicLinks.knownHost("deezer.com.evil.org"), "foreign host accepted");
		equal(ref("https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M?si=abc"), "spotify:playlist:37i9dQZF1DXcBWIGoYBM5M", "Spotify link");
		equal(ref("https://open.spotify.com/intl-de/album/4aawyAB9vmqN3uQ7FjRGTy"), "spotify:album:4aawyAB9vmqN3uQ7FjRGTy", "Spotify intl link");
		equal(ref("spotify:playlist:37i9dQZF1DXcBWIGoYBM5M"), "spotify:playlist:37i9dQZF1DXcBWIGoYBM5M", "Spotify app link");
		equal(ref("https://link.tryliner.fun/playlist?id=72781f46-6b6a-4ffc-87bc-b4e7aa7b05b5"), "liner:playlist:72781f466b6a4ffc87bcb4e7aa7b05b5", "Liner link");
		equal(ref("https://link.tryliner.fun/playlist"), null, "Liner link without id");
		for (String bad : List.of("", "hallo", "file:///etc/passwd", "javascript:alert(1)", "https://music.apple.com/de/playlist/x/pl.1",
			"https://www.deezer.com/playlist/12 34", "https://www.deezer.com/playlist/../../x")) {
			equal(ref(bad), null, "link should be unknown: " + bad);
		}
	}

	private static Playlist fetch(String link, String answer) throws IOException {
		PlaylistSource.Ref ref = Objects.requireNonNull(MusicLinks.parse(link));
		return ref.source().fetch(ref, (url, max) -> answer);
	}

	private static String errorOf(String link, String answer) {
		try {
			fetch(link, answer);
			return "no error";
		} catch (PlaylistSource.ImportException e) {
			return e.translationKey();
		} catch (IOException e) {
			return e.toString();
		}
	}

	private static void testImportParsing() {
		try {
			Playlist deezer = fetch("https://www.deezer.com/playlist/908622995", DEEZER_PLAYLIST);
			equal(deezer.title(), "Zocken mit Musik", "Deezer: title (formatting code removed)");
			equal(deezer.tracks().size(), 3, "Deezer: broken tracks skipped");
			equal(deezer.tracks().get(0), new Track("3135556", "Harder, Better, Faster, Stronger", "Daft Punk", 224, "https://www.deezer.com/track/3135556"),
				"Deezer: first track");
			equal(deezer.tracks().get(1).seconds(), 290, "Deezer: duration as text");
			equal(deezer.tracks().get(2).link(), "https://www.deezer.com/track/2", "Deezer: link built from id");
			check(deezer.previews(), "Deezer: previews expected");
			equal(Playlist.fromJson(deezer.toJson()), deezer, "Playlist: save and load");

			Playlist spotify = fetch("https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M", SPOTIFY_EMBED);
			equal(spotify.title(), "Lernen", "Spotify: title");
			equal(spotify.tracks(), List.of(new Track("3zOYmiNOuyDL0ClxJcEJ0T", "Stop The Wedding!", "Ashe, FINNEAS", 198,
				"https://open.spotify.com/track/3zOYmiNOuyDL0ClxJcEJ0T")), "Spotify: tracks");
			check(!spotify.previews(), "Spotify: must not offer audio");
		} catch (IOException e) {
			throw new AssertionError("Import parsing failed", e);
		}
		equal(errorOf("https://www.deezer.com/playlist/1", "{\"error\":{\"type\":\"DataException\",\"code\":800}}"), "salami.music.error.not_found", "Deezer: unknown playlist");
		equal(errorOf("https://www.deezer.com/playlist/1", "{\"error\":{\"type\":\"OAuthException\",\"code\":200}}"), "salami.music.error.private", "Deezer: private playlist");
		equal(errorOf("https://www.deezer.com/playlist/1", "<html>"), "salami.music.error.bad_answer", "Deezer: no JSON");
		equal(errorOf("https://www.deezer.com/playlist/1", "{\"title\":\"leer\",\"tracks\":{\"data\":[]}}"), "salami.music.error.empty", "Deezer: empty playlist");
		equal(errorOf("https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M", "<html>Anmelden</html>"), "salami.music.error.spotify", "Spotify: page without data");
		try {
			Playlist liner = fetch("https://link.tryliner.fun/playlist?id=72781f46-6b6a-4ffc-87bc-b4e7aa7b05b5",
				"<title>Gaming &amp; Chill</title><ol><li><a class=\"row\" href=\"liner://track?id=ody7TekJjL4\"><span class=\"n\">1</span><img class=\"thumb\" src=\"x\">"
					+ "<span><span class=\"name\"><span class=\"e\" title=\"Explicit\">E</span>Espresso</span><span class=\"by\">Crystal Rock &amp; Co</span></span><span class=\"dur\">2:09</span></a></li></ol>");
			equal(liner.title(), "Gaming & Chill", "Liner: title");
			equal(liner.tracks(), List.of(new Track("ody7TekJjL4", "Espresso", "Crystal Rock & Co", 129, "")), "Liner: tracks");
			equal(liner.link(), "https://link.tryliner.fun/playlist?id=72781f46-6b6a-4ffc-87bc-b4e7aa7b05b5", "Liner: link");
			check(!liner.previews(), "Liner: must not offer audio");
		} catch (java.io.IOException e) {
			throw new AssertionError("Liner import failed", e);
		}
		equal(errorOf("https://link.tryliner.fun/playlist?id=72781f46-6b6a-4ffc-87bc-b4e7aa7b05b5", "<html>leer</html>"), "salami.music.error.liner", "Liner: page without list");
	}

	private static void testSystemParsing() {
		String names = "   array [\n      string \"org.freedesktop.DBus\"\n      string \":1.7\"\n      string \"org.mpris.MediaPlayer2.spotify\"\n"
			+ "      string \"org.mpris.MediaPlayer2.firefox.instance_1_23\"\n      string \"org.mpris.MediaPlayer2.bad name;rm\"\n   ]\n";
		equal(MprisParser.players(names), List.of("org.mpris.MediaPlayer2.spotify", "org.mpris.MediaPlayer2.firefox.instance_1_23"), "MPRIS: player names");
		Map<String, String> properties = MprisParser.properties(MPRIS_REPLY.replace("\t", ""));
		NowPlaying mpris = MprisParser.nowPlaying(properties, "org.mpris.MediaPlayer2.firefox.instance_1_23", 0);
		check(mpris != null, "MPRIS: paused player not recognised: " + properties);
		equal(mpris.title(), "Größe \"Test\" – Lied", "MPRIS: title");
		equal(mpris.artist(), "Erste Band, Zweite", "MPRIS: artists");
		equal(mpris.lengthMs(), 215_000L, "MPRIS: length");
		equal(mpris.positionMs(), 12_345L, "MPRIS: position");
		equal(mpris.app(), "Firefox", "MPRIS: app name");
		check(!mpris.playing(), "MPRIS: paused");
		check(MprisParser.nowPlaying(Map.of("PlaybackStatus", "Stopped"), "x", 0) == null, "MPRIS: stopped player counts as nothing");

		// Windows-Helfer: Texte als Base64, Zeiten in ms; „Bohemian Rhapsody“ / „Queen“
		NowPlaying windows = SystemMedia.parseWindowsLine("S\t4\tQm9oZW1pYW4gUmhhcHNvZHk=\tUXVlZW4=\t1000\t354000\t500\tU3BvdGlmeS5leGU=", 0);
		check(windows != null && windows.playing(), "Windows: playing line");
		equal(windows.title() + "|" + windows.artist() + "|" + windows.app(), "Bohemian Rhapsody|Queen|Spotify", "Windows: texts");
		equal(windows.positionMs(), 1500L, "Windows: position plus age");
		for (String none : List.of("N", "X", "E", "", "S\t4\t!!\t\t0\t0\t0\t", "S\t3\t\t\t0\t0\t0\t", "S\tx\t\t\t0\t0\t0\t")) {
			check(SystemMedia.parseWindowsLine(none, 0) == null, "Windows: line should be nothing: " + none);
		}
		NowPlaying mac = SystemMedia.parseMacLine("Music\tpaused\tLied\tBand\t215,5\t12,25\n", 0);
		check(mac != null && !mac.playing() && mac.lengthMs() == 215_500 && mac.positionMs() == 12_250, "macOS: Music line");
		NowPlaying macSpotify = SystemMedia.parseMacLine("Spotify\tplaying\tLied\tBand\t215000\t12.5", 0);
		check(macSpotify != null && macSpotify.lengthMs() == 215_000, "macOS: Spotify line (length in ms)");
		check(SystemMedia.parseMacLine("Music\tstopped", 0) == null, "macOS: stopped");
		equal(NowPlaying.time(65_000), "1:05", "time");
		equal(NowPlaying.time(3_723_000), "1:02:03", "time with hours");
	}

	// ------------------------------------------------------------------ Decoder

	/** Dekodiert eine Sekunde 440-Hz-Ton in jedem Format ganz – ohne Tonausgabe. */
	private static void testDecoders(ClientGameTestContext context) {
		Path directory = context.computeOnClient(c -> Music.get().library().directory());
		try {
			for (String name : List.of("music-test.mp3", "music-test.ogg")) {
				try (InputStream in = SalamiMusicGameTest.class.getResourceAsStream("/salami-gametest/" + name)) {
					Files.write(directory.resolve("Salami Test - " + name), Objects.requireNonNull(in, name).readAllBytes());
				}
			}
			Files.write(directory.resolve("Salami Test - music-test.wav"), wav());
			Files.writeString(directory.resolve("notiz.txt"), "keine Musik");
			context.runOnClient(c -> Music.get().library().scanFiles());
			List<Track> files = context.computeOnClient(c -> Music.get().library().files());
			equal(files.size(), 3, "Files: only music files are listed: " + files);
			equal(files.get(0).artist() + "|" + files.get(0).title(), "Salami Test|music-test", "Files: artist and title from file name");
			for (Track file : files) {
				try (PcmSource source = Music.open(Music.get().library().filePath(file))) {
					short[] buffer = new short[PcmSource.MIN_BUFFER];
					long samples = 0;
					int peak = 0;
					for (int count; (count = source.read(buffer)) > 0; ) {
						samples += count;
						for (int i = 0; i < count; i++) {
							peak = Math.max(peak, Math.abs(buffer[i]));
						}
					}
					double seconds = samples / (double) source.channels() / source.sampleRate();
					SalamiClient.LOG.info("[Gametest] Musik {}: {} Hz, {} Kanäle, {} s, Spitze {}", file.id(), source.sampleRate(), source.channels(),
						String.format(java.util.Locale.ROOT, "%.2f", seconds), peak);
					check(source.sampleRate() == 44_100 && seconds > 0.9 && seconds < 1.15, "Decoder " + file.id() + ": " + seconds + " s at " + source.sampleRate() + " Hz");
					check(peak > 2000, "Decoder " + file.id() + ": silence (peak " + peak + ")");
				}
			}
			check(Music.get().library().filePath(new Track("../config.json", "x", "", 0, "")) == null, "Files: path outside the music folder accepted");
		} catch (IOException e) {
			throw new AssertionError("Decoder test failed", e);
		}
	}

	/** Eine Sekunde 440 Hz, 16 Bit Mono, als WAV. */
	private static byte[] wav() {
		int rate = 44_100;
		java.nio.ByteBuffer out = java.nio.ByteBuffer.allocate(44 + rate * 2).order(java.nio.ByteOrder.LITTLE_ENDIAN);
		out.put("RIFF".getBytes()).putInt(36 + rate * 2).put("WAVEfmt ".getBytes()).putInt(16).putShort((short) 1).putShort((short) 1)
			.putInt(rate).putInt(rate * 2).putShort((short) 2).putShort((short) 16).put("data".getBytes()).putInt(rate * 2);
		for (int i = 0; i < rate; i++) {
			out.putShort((short) (Math.sin(i * 2 * Math.PI * 440 / rate) * 12_000));
		}
		return out.array();
	}

	// ------------------------------------------------------------------ HUD und Player

	private static void testHudAndScreen(ClientGameTestContext context) {
		ModuleManager modules = SalamiClient.get().modules();
		MusicModule module = modules.get(MusicModule.class);
		Music music = Music.get();
		try (TestSingleplayerContext world = context.worldBuilder().create()) {
			GametestCompat.waitForChunksRender(world);
			context.runOnClient(c -> {
				modules.setEnabled(module, true);
				music.showForTest(new NowPlaying("All I Want for Christmas Is You", "Mariah Carey", true, 83_000, 241_000, "Spotify", System.currentTimeMillis()));
			});
			context.waitTicks(10);
			context.takeScreenshot("salami-95-music-hud");

			// bei offenem Chat: Klick auf Pause
			context.getInput().pressKey(options -> options.keyChat);
			context.waitTicks(3);
			check(context.computeOnClient(c -> c.screen instanceof ChatScreen), "Music: chat did not open");
			double scale = context.computeOnClient(c -> (double) c.getWindow().getGuiScale());
			double[] pause = context.computeOnClient(c -> module.buttonCenter(1));
			context.getInput().setCursorPos(pause[0] * scale, pause[1] * scale);
			context.waitTicks(2);
			context.takeScreenshot("salami-96-music-hud-chat-hover");
			context.getInput().pressMouse(InputConstants.MOUSE_BUTTON_LEFT);
			context.waitTicks(3);
			check(context.computeOnClient(c -> music.now() != null && !music.now().playing()), "Music: click on the HUD pause button did nothing");
			check(context.computeOnClient(c -> c.screen instanceof ChatScreen), "Music: click on the HUD closed the chat");
			// daneben: der Klick gehört dem Chat
			check(!context.computeOnClient(c -> module.click(pause[0] + 200, pause[1])), "Music: click beside the buttons was taken");
			context.setScreen(() -> null);
			context.runOnClient(c -> music.showForTest(null));
			context.waitTicks(3);
			check(context.computeOnClient(c -> module.isEnabled()), "Music module crashed and was disabled");
			context.takeScreenshot("salami-97-music-hud-empty");

			// Player mit Playlists
			List<Playlist> saved = context.computeOnClient(c -> music.library().playlists());
			Playlist deezer = new Playlist("deezer", "908622995", "playlist", "Zocken mit Musik", "https://www.deezer.com/playlist/908622995", true, tracks());
			Playlist spotify = new Playlist("spotify", "37i9dQZF1DXcBWIGoYBM5M", "playlist", "Today's Top Hits", "https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M",
				false, tracks().subList(0, 5));
			context.runOnClient(c -> {
				music.library().put(spotify);
				music.library().put(deezer);
				music.showForTest(new NowPlaying("Harder, Better, Faster, Stronger", "Daft Punk", true, 12_000, 30_000, "Vorschau", System.currentTimeMillis()));
				c.setScreen(new MusicScreen(null));
				((MusicScreen) c.screen).showForTest(MusicModule.Tab.PLAYLISTS, deezer.key());
				((MusicScreen) c.screen).setLinkForTest("https://www.deezer.com/de/playlist/908622995");
			});
			context.waitTicks(5);
			context.takeScreenshot("salami-98-music-player-playlists");
			// Pause-Knopf in der Fußzeile
			double[] control = context.computeOnClient(c -> ((MusicScreen) c.screen).controlCenterForTest(1));
			context.getInput().setCursorPos(control[0] * scale, control[1] * scale);
			context.getInput().pressMouse(InputConstants.MOUSE_BUTTON_LEFT);
			context.waitTicks(2);
			check(context.computeOnClient(c -> music.now() != null && !music.now().playing()), "Music: pause button of the player did nothing");
			context.getInput().setCursorPos(0, 0);
			context.runOnClient(c -> ((MusicScreen) c.screen).showForTest(MusicModule.Tab.PLAYLISTS, spotify.key()));
			context.waitTicks(3);
			context.takeScreenshot("salami-98-music-player-spotify");
			context.runOnClient(c -> {
				music.showForTest(null);
				((MusicScreen) c.screen).showForTest(MusicModule.Tab.FILES, null);
			});
			context.waitTicks(3);
			context.takeScreenshot("salami-99-music-player-files");
			context.runOnClient(c -> ((MusicScreen) c.screen).showForTest(MusicModule.Tab.SYSTEM, null));
			context.waitTicks(3);
			context.takeScreenshot("salami-99-music-player-system");
			check(context.computeOnClient(c -> c.screen instanceof MusicScreen), "Music player closed unexpectedly");
			context.setScreen(() -> null);

			// aufräumen: Playlists, Testdateien, Modul
			context.runOnClient(c -> {
				music.library().remove(deezer.key());
				music.library().remove(spotify.key());
				saved.forEach(music.library()::put);
				for (Track file : music.library().files()) {
					if (file.id().startsWith("Salami Test - ")) {
						try {
							Files.deleteIfExists(music.library().filePath(file));
						} catch (IOException e) {
							// bleibt liegen, stört nicht
						}
					}
				}
				music.library().scanFiles();
				module.tabSetting().reset();
				modules.setEnabled(module, false);
			});
		}
	}

	private static List<Track> tracks() {
		String[][] raw = {
			{"Harder, Better, Faster, Stronger", "Daft Punk", "224"}, {"Without Me", "Eminem", "290"}, {"Blinding Lights", "The Weeknd", "200"},
			{"Levitating", "Dua Lipa", "203"}, {"Believer", "Imagine Dragons", "204"}, {"Counting Stars", "OneRepublic", "257"},
			{"Shape of You", "Ed Sheeran", "233"}, {"Bad Guy", "Billie Eilish", "194"}, {"Take On Me", "a-ha", "225"},
			{"Viva la Vida", "Coldplay", "242"}, {"Uptown Funk", "Mark Ronson, Bruno Mars", "270"}, {"Happy", "Pharrell Williams", "233"},
			{"Ein sehr langer Titel, der ganz sicher nicht in eine Zeile der Titelliste passt (Remastered 2011, Live)", "Die Band mit dem langen Namen", "3725"},
			{"Stressed Out", "Twenty One Pilots", "202"}, {"Radioactive", "Imagine Dragons", "186"}, {"Dance Monkey", "Tones and I", "209"},
			{"Sunflower", "Post Malone, Swae Lee", "158"}, {"Thunder", "Imagine Dragons", "187"}, {"Havana", "Camila Cabello", "217"},
			{"Stay", "The Kid LAROI, Justin Bieber", "141"}};
		List<Track> list = new ArrayList<>();
		for (int i = 0; i < raw.length; i++) {
			list.add(new Track(String.valueOf(1000 + i), raw[i][0], raw[i][1], Integer.parseInt(raw[i][2]), ""));
		}
		return list;
	}

	private static void equal(Object actual, Object expected, String what) {
		if (!Objects.equals(actual, expected)) {
			throw new AssertionError(what + ": expected <" + expected + "> but was <" + actual + ">");
		}
	}

	private static void check(boolean condition, String message) {
		if (!condition) {
			throw new AssertionError(message);
		}
	}
}
