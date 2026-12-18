package dev.salamiclient.music;

import dev.salamiclient.SalamiClient;
import dev.salamiclient.music.audio.PcmSource;
import org.jetbrains.annotations.Nullable;

import javax.sound.sampled.AudioFormat;
import javax.sound.sampled.AudioSystem;
import javax.sound.sampled.DataLine;
import javax.sound.sampled.SourceDataLine;
import java.io.IOException;
import java.util.List;

/**
 * Spielt Vorschauen und eigene Dateien selbst ab: ein Thread dekodiert ({@link PcmSource}) und schreibt auf das
 * Standard-Ausgabegerät ({@code javax.sound}, wie die Anrufe). Unabhängig von Minecrafts Ton – mit eigener
 * Lautstärke. Befehle kommen vom Spiel-Thread und ändern nur den gewünschten Zustand.
 */
public final class MusicPlayer {
	/** Ein abspielbarer Eintrag der Warteschlange. */
	public record Item(Track track, String label, Opener opener) {}

	/** Öffnet den Ton eines Eintrags. Läuft im Abspiel-Thread und darf blockieren (Netz, Platte). */
	@FunctionalInterface
	public interface Opener {
		PcmSource open() throws IOException;
	}

	private final Object lock = new Object();
	private List<Item> queue = List.of();
	private int index = -1;
	private boolean paused;
	/** Zählt bei jedem Titelwechsel hoch – der Abspiel-Thread bricht den alten Titel dann ab. */
	private int generation;
	private boolean stopped;
	private @Nullable Thread thread;

	private volatile float volume = 0.6f;
	private volatile @Nullable NowPlaying now;
	private volatile boolean loading;
	private volatile @Nullable String error;

	// ------------------------------------------------------------------ Spiel-Thread

	/** Spielt {@code items} ab Eintrag {@code start}. */
	public void play(List<Item> items, int start) {
		synchronized (lock) {
			if (items.isEmpty() || stopped) {
				return;
			}
			queue = List.copyOf(items);
			index = Math.max(0, Math.min(items.size() - 1, start));
			paused = false;
			error = null;
			changed();
		}
	}

	private void changed() {
		generation++;
		Item item = current();
		// sofort etwas zeigen, auch wenn der Ton erst noch geladen wird
		now = item == null ? null : new NowPlaying(item.track().title(), item.track().artist(), false, 0, 0, item.label(), System.currentTimeMillis());
		loading = item != null;
		if (thread == null && item != null) {
			thread = new Thread(this::run, "Salami Music Player");
			thread.setDaemon(true);
			thread.start();
		}
		lock.notifyAll();
	}

	private @Nullable Item current() {
		return index >= 0 && index < queue.size() ? queue.get(index) : null;
	}

	/** Ist ein Titel geladen (läuft oder pausiert)? */
	public boolean active() {
		synchronized (lock) {
			return current() != null;
		}
	}

	public void toggle() {
		synchronized (lock) {
			if (current() != null) {
				paused = !paused;
				lock.notifyAll();
			}
		}
	}

	public boolean paused() {
		synchronized (lock) {
			return paused;
		}
	}

	public void next() {
		step(1);
	}

	public void previous() {
		step(-1);
	}

	private void step(int direction) {
		synchronized (lock) {
			if (current() == null) {
				return;
			}
			index = Math.floorMod(index + direction, queue.size());
			paused = false;
			error = null;
			changed();
		}
	}

	/** Hört auf und leert die Warteschlange. */
	public void stop() {
		synchronized (lock) {
			queue = List.of();
			index = -1;
			paused = false;
			changed();
		}
	}

	/** Beim Beenden des Spiels. */
	public void shutdown() {
		synchronized (lock) {
			stopped = true;
			queue = List.of();
			index = -1;
			generation++;
			lock.notifyAll();
		}
	}

	/** Lautstärke 0..1. */
	public void setVolume(float value) {
		volume = Math.max(0f, Math.min(1f, value));
	}

	/** Der laufende Titel oder {@code null}. */
	public @Nullable NowPlaying now() {
		return now;
	}

	/** Titel wird gerade geladen (Vorschau aus dem Netz). */
	public boolean loading() {
		return loading;
	}

	/** Übersetzungsschlüssel des letzten Fehlers oder {@code null}. */
	public @Nullable String error() {
		return error;
	}

	/** Position des laufenden Eintrags in der Warteschlange oder -1. */
	public int index() {
		synchronized (lock) {
			return current() == null ? -1 : index;
		}
	}

	/** Kennung des laufenden Titels oder {@code null} (für die Markierung in Listen). */
	public @Nullable Track track() {
		synchronized (lock) {
			Item item = current();
			return item == null ? null : item.track();
		}
	}

	// ------------------------------------------------------------------ Abspiel-Thread

	private void run() {
		int failures = 0;
		while (true) {
			Item item;
			int mine;
			synchronized (lock) {
				while (!stopped && current() == null) {
					now = null;
					loading = false;
					try {
						lock.wait();
					} catch (InterruptedException e) {
						return;
					}
				}
				if (stopped) {
					now = null;
					return;
				}
				item = current();
				mine = generation;
			}
			boolean ok = playOne(item, mine);
			failures = ok ? 0 : failures + 1;
			synchronized (lock) {
				if (generation != mine) {
					continue; // der Spieler hat schon etwas anderes gewählt
				}
				// zu Ende: weiter mit dem nächsten; am Ende der Liste oder nach drei Fehlern in Folge ist Schluss
				if (index + 1 < queue.size() && failures < 3) {
					index++;
					generation++;
					Item next = current();
					now = new NowPlaying(next.track().title(), next.track().artist(), false, 0, 0, next.label(), System.currentTimeMillis());
					loading = true;
				} else {
					queue = List.of();
					index = -1;
					paused = false;
					generation++;
					now = null;
					loading = false;
				}
			}
		}
	}

	private boolean same(int mine) {
		synchronized (lock) {
			return generation == mine && !stopped;
		}
	}

	/** @return {@code false}, wenn der Titel nicht abgespielt werden konnte */
	private boolean playOne(Item item, int mine) {
		SourceDataLine line = null;
		try (PcmSource source = item.opener().open()) {
			if (!same(mine)) {
				return true;
			}
			AudioFormat format = new AudioFormat(source.sampleRate(), 16, source.channels(), true, false);
			DataLine.Info info = new DataLine.Info(SourceDataLine.class, format);
			if (!AudioSystem.isLineSupported(info)) {
				error = "salami.music.error.no_audio";
				return false;
			}
			line = (SourceDataLine) AudioSystem.getLine(info);
			int frameBytes = source.channels() * 2;
			// etwa eine Viertelsekunde Vorrat: write() bremst die Schleife auf Echtzeit, Pause und Wechsel greifen schnell
			line.open(format, Math.max(4096, source.sampleRate() / 4 * frameBytes));
			line.start();
			loading = false;
			short[] pcm = new short[PcmSource.MIN_BUFFER];
			byte[] raw = new byte[pcm.length * 2];
			long length = source.lengthMs();
			boolean wasPaused = false;
			while (same(mine)) {
				boolean pause;
				synchronized (lock) {
					pause = paused;
				}
				long position = line.getMicrosecondPosition() / 1000;
				now = new NowPlaying(item.track().title(), item.track().artist(), !pause, position, length, item.label(), System.currentTimeMillis());
				if (pause) {
					if (!wasPaused) {
						line.stop();
						wasPaused = true;
					}
					synchronized (lock) {
						if (paused && generation == mine && !stopped) {
							try {
								lock.wait(500);
							} catch (InterruptedException e) {
								return true;
							}
						}
					}
					continue;
				}
				if (wasPaused) {
					line.start();
					wasPaused = false;
				}
				int count = source.read(pcm);
				if (count <= 0) {
					line.drain();
					return true;
				}
				float gain = volume;
				gain *= gain; // leise Stufen feiner
				for (int i = 0; i < count; i++) {
					int sample = Math.round(pcm[i] * gain);
					raw[2 * i] = (byte) sample;
					raw[2 * i + 1] = (byte) (sample >> 8);
				}
				line.write(raw, 0, count * 2);
			}
			return true;
		} catch (PlaylistSource.ImportException e) {
			error = e.translationKey();
			return false;
		} catch (IOException | RuntimeException | LinkageError e) {
			SalamiClient.LOG.info("Musik: „{}“ nicht abspielbar: {}", item.track().title(), MusicHttp.describe(e));
			error = "salami.music.error.playback";
			return false;
		} catch (Exception e) {
			// LineUnavailableException: kein Ausgabegerät
			SalamiClient.LOG.info("Musik: keine Tonausgabe: {}", e.toString());
			error = "salami.music.error.no_audio";
			return false;
		} finally {
			if (line != null) {
				try {
					line.stop();
					line.flush();
					line.close();
				} catch (RuntimeException e) {
					// Gerät weg
				}
			}
		}
	}
}
