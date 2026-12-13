package dev.salamiclient.friends;

import dev.salamiclient.SalamiClient;
import org.jetbrains.annotations.Nullable;

import javax.sound.sampled.AudioFormat;
import javax.sound.sampled.DataLine;
import javax.sound.sampled.SourceDataLine;
import javax.sound.sampled.TargetDataLine;
import java.util.function.Consumer;

/**
 * Ton eines laufenden Gesprächs: Mikrofon → Opus → {@code onFrame} und Netz → Puffer → Opus →
 * Lautsprecher, je in einem eigenen Thread. Geräte über {@code javax.sound.sampled}: steckt im
 * Java, das Minecraft mitbringt, und ist unabhängig von Minecrafts eigener Tonausgabe (die sich
 * zwischen den Versionen ändert).
 *
 * <p>Das Mikrofon wird erst in {@link #start} geöffnet (also erst im angenommenen Gespräch) und in
 * {@link #stop} geschlossen. Nichts wird gespeichert: Abtastwerte leben nur in den Puffern dieser
 * Klasse. Fehlt ein Gerät, läuft der Rest weiter (nur zuhören bzw. nur sprechen).
 */
public final class CallAudio {
	private static final int FRAME = CallProtocol.FRAME_SAMPLES;
	private static final int FRAME_BYTES = FRAME * 2;

	private final Consumer<byte[]> onFrame;
	private final CallJitterBuffer jitter = new CallJitterBuffer(3, 12);
	private volatile boolean running;
	private volatile boolean muted;
	private volatile float micGain = 1f;
	private volatile float speakerGain = 1f;
	/** Gewählte Geräte ({@link AudioDevices}); leer = Standardgerät. */
	private volatile String micDevice = "";
	private volatile String speakerDevice = "";
	/** Weckt Aufnahme und Wiedergabe, wenn ein anderes Gerät gewählt wurde. */
	private final Object deviceChange = new Object();
	/** Läuft beim Gerätewechsel weiter, damit die Gegenseite keine alten Pakete vermutet. Nur Aufnahme-Thread. */
	private int sequence;
	private volatile float ownLevel;
	private volatile float peerLevel;
	/** {@code null} = wird noch geöffnet. */
	private volatile @Nullable Boolean microphone;
	private volatile @Nullable Boolean speaker;
	private @Nullable Thread captureThread;
	private @Nullable Thread playbackThread;
	private volatile @Nullable TargetDataLine captureLine;
	private volatile @Nullable SourceDataLine playbackLine;

	/** @param onFrame bekommt jeden fertigen Ton-Frame (siehe {@link CallProtocol#audioFrame}) aus dem Aufnahme-Thread */
	public CallAudio(Consumer<byte[]> onFrame) {
		this.onFrame = onFrame;
	}

	public synchronized void start() {
		if (running) {
			return;
		}
		running = true;
		captureThread = thread("Salami Call Mic", this::capture);
		playbackThread = thread("Salami Call Speaker", this::playback);
	}

	/** Beendet beide Threads und schließt Mikrofon und Lautsprecher. */
	public synchronized void stop() {
		if (!running) {
			return;
		}
		running = false;
		// read() blockiert sonst bis zum nächsten Block
		close(captureLine);
		close(playbackLine);
		interrupt(captureThread);
		interrupt(playbackThread);
		captureThread = null;
		playbackThread = null;
		ownLevel = 0;
		peerLevel = 0;
	}

	/** Anderes Mikrofon bzw. anderer Lautsprecher, auch mitten im Gespräch (leer = Standardgerät). */
	public void setDevices(String mic, String speakers) {
		boolean micChanged = !mic.equals(micDevice);
		boolean speakerChanged = !speakers.equals(speakerDevice);
		if (!micChanged && !speakerChanged) {
			return;
		}
		// vor dem Wechsel merken, sonst träfe das Schließen unten schon die neue Leitung
		DataLine oldMic = captureLine;
		DataLine oldSpeaker = playbackLine;
		synchronized (deviceChange) {
			micDevice = mic;
			speakerDevice = speakers;
			deviceChange.notifyAll();
		}
		// Die alte Leitung schließen: read()/write() kehren zurück, der Thread öffnet die neue
		if (micChanged) {
			close(oldMic);
		}
		if (speakerChanged) {
			close(oldSpeaker);
		}
	}

	private static void close(@Nullable DataLine line) {
		if (line != null) {
			try {
				line.stop();
				line.close();
			} catch (RuntimeException ignored) {
				// schon zu
			}
		}
	}

	private static Thread thread(String name, Runnable body) {
		Thread thread = new Thread(body, name);
		thread.setDaemon(true);
		thread.setPriority(Thread.NORM_PRIORITY + 1);
		thread.start();
		return thread;
	}

	private static void interrupt(@Nullable Thread thread) {
		if (thread != null) {
			thread.interrupt();
		}
	}

	/** Ton-Paket vom Netz (beliebiger Thread). */
	public void receive(CallProtocol.Audio audio) {
		if (running) {
			jitter.push(audio.sequence(), audio.opus());
		}
	}

	public void setMuted(boolean value) {
		muted = value;
	}

	/** Lautstärken als Faktor (1 = 100 %). */
	public void setGains(float mic, float speakers) {
		micGain = Math.max(0f, Math.min(2f, mic));
		speakerGain = Math.max(0f, Math.min(2f, speakers));
	}

	/** Eigene Sprechlautstärke 0…1 (auch stumm gemessen wird nichts gesendet). */
	public float ownLevel() {
		return muted ? 0f : ownLevel;
	}

	public float peerLevel() {
		return peerLevel;
	}

	/** {@code FALSE}: kein Mikrofon gefunden oder kein Zugriff. */
	public @Nullable Boolean microphoneWorks() {
		return microphone;
	}

	public @Nullable Boolean speakerWorks() {
		return speaker;
	}

	// ------------------------------------------------------------------ Aufnahme

	private void capture() {
		while (running) {
			String device = micDevice;
			boolean opened = captureFrom(device, device);
			if (!opened && !device.isEmpty() && running && device.equals(micDevice)) {
				SalamiClient.LOG.info("Anruf: gewähltes Mikrofon nicht verfügbar – nehme das Standardgerät");
				opened = captureFrom("", device);
			}
			if (!opened && running && device.equals(micDevice)) {
				microphone = Boolean.FALSE;
				SalamiClient.LOG.info("Anruf: kein Mikrofon verfügbar – nur zuhören");
			}
			synchronized (deviceChange) {
				while (running && device.equals(micDevice)) {
					try {
						deviceChange.wait();
					} catch (InterruptedException e) {
						return; // Gespräch zu Ende
					}
				}
			}
		}
	}

	/** Nimmt auf, bis das Gespräch endet oder ein anderes Mikrofon gewählt wird. @return {@code false}, wenn es sich nicht öffnen ließ */
	private boolean captureFrom(String device, String chosen) {
		TargetDataLine line = null;
		int channels = 1;
		for (int tryChannels = 1; tryChannels <= 2 && line == null && running; tryChannels++) {
			AudioFormat format = format(tryChannels);
			try {
				TargetDataLine candidate = AudioDevices.line(device, TargetDataLine.class, format);
				if (candidate == null) {
					continue;
				}
				candidate.open(format, FRAME_BYTES * tryChannels * 4);
				candidate.start();
				line = candidate;
				channels = tryChannels;
			} catch (Exception | LinkageError e) {
				SalamiClient.LOG.debug("Anruf: Mikrofon ({} Kanal) nicht geöffnet: {}", tryChannels, e.toString());
			}
		}
		if (line == null) {
			return false;
		}
		captureLine = line;
		microphone = Boolean.TRUE;
		CallCodec codec = null;
		byte[] raw = new byte[FRAME_BYTES * channels];
		short[] pcm = new short[FRAME];
		try {
			codec = new CallCodec();
			while (running && chosen.equals(micDevice)) {
				int read = 0;
				while (read < raw.length && running) {
					int n = line.read(raw, read, raw.length - read);
					if (n <= 0) {
						break;
					}
					read += n;
				}
				if (read < raw.length) {
					break; // Leitung geschlossen
				}
				toSamples(raw, channels, pcm);
				CallCodec.gain(pcm, FRAME, micGain);
				float level = CallCodec.level(pcm, FRAME);
				ownLevel = Math.max(level, ownLevel * 0.8f);
				if (muted) {
					continue; // stumm = nichts senden (und nichts kodieren)
				}
				byte[] opus = codec.encode(pcm);
				byte[] frame = opus == null ? null : CallProtocol.audioFrame(sequence, opus, opus.length);
				sequence = (sequence + 1) & 0xFFFF;
				if (frame != null) {
					onFrame.accept(frame);
				}
			}
		} catch (RuntimeException | LinkageError e) {
			SalamiClient.LOG.warn("Anruf: Aufnahme abgebrochen: {}", e.toString());
			microphone = Boolean.FALSE;
		} finally {
			captureLine = null;
			java.util.Arrays.fill(raw, (byte) 0);
			java.util.Arrays.fill(pcm, (short) 0);
			try {
				line.stop();
				line.close();
			} catch (RuntimeException ignored) {
				// schon zu
			}
			ownLevel = 0;
		}
		return true;
	}

	/** 16 Bit Little Endian → Abtastwerte; Stereo wird gemittelt. */
	static void toSamples(byte[] raw, int channels, short[] pcm) {
		for (int i = 0; i < pcm.length; i++) {
			int base = i * 2 * channels;
			int sum = 0;
			for (int c = 0; c < channels; c++) {
				sum += (short) ((raw[base + c * 2] & 0xFF) | (raw[base + c * 2 + 1] << 8));
			}
			pcm[i] = (short) (sum / channels);
		}
	}

	static void toBytes(short[] pcm, int channels, byte[] raw) {
		for (int i = 0; i < pcm.length; i++) {
			for (int c = 0; c < channels; c++) {
				int base = (i * channels + c) * 2;
				raw[base] = (byte) pcm[i];
				raw[base + 1] = (byte) (pcm[i] >> 8);
			}
		}
	}

	static AudioFormat format(int channels) {
		return new AudioFormat(AudioFormat.Encoding.PCM_SIGNED, CallProtocol.SAMPLE_RATE, 16, channels, 2 * channels, CallProtocol.SAMPLE_RATE, false);
	}

	// ------------------------------------------------------------------ Wiedergabe

	private void playback() {
		boolean ok = true;
		while (running && ok) {
			ok = playbackTo(speakerDevice);
		}
	}

	/** Gibt aus, bis das Gespräch endet oder ein anderer Lautsprecher gewählt wird. @return {@code false} nach einem Fehler */
	private boolean playbackTo(String chosen) {
		SourceDataLine line = null;
		int channels = 1;
		// erst das gewählte Gerät (mono, stereo), dann das Standardgerät
		for (int attempt = chosen.isEmpty() ? 2 : 0; attempt < 4 && line == null && running; attempt++) {
			int tryChannels = attempt % 2 + 1;
			String device = attempt < 2 ? chosen : "";
			AudioFormat format = format(tryChannels);
			try {
				SourceDataLine candidate = AudioDevices.line(device, SourceDataLine.class, format);
				if (candidate == null) {
					continue;
				}
				// drei Blöcke Vorrat: write() bremst die Schleife auf Echtzeit
				candidate.open(format, FRAME_BYTES * tryChannels * 3);
				candidate.start();
				line = candidate;
				channels = tryChannels;
			} catch (Exception | LinkageError e) {
				SalamiClient.LOG.debug("Anruf: Lautsprecher ({} Kanal) nicht geöffnet: {}", tryChannels, e.toString());
			}
		}
		playbackLine = line;
		speaker = line != null;
		if (line == null) {
			SalamiClient.LOG.info("Anruf: keine Tonausgabe verfügbar");
		}
		short[] pcm = new short[FRAME];
		byte[] raw = new byte[FRAME_BYTES * channels];
		long nextAt = System.nanoTime();
		try {
			CallCodec codec = new CallCodec();
			boolean hadSound = false;
			while (running && chosen.equals(speakerDevice)) {
				CallJitterBuffer.Result result = jitter.pop();
				switch (result.kind()) {
					case PACKET -> {
						codec.decode(result.opus(), pcm);
						hadSound = true;
					}
					case LOST -> codec.decode(null, pcm);
					default -> {
						if (hadSound) {
							// einmal ausklingen lassen, danach Stille
							codec.decode(null, pcm);
							hadSound = false;
						} else {
							java.util.Arrays.fill(pcm, (short) 0);
						}
					}
				}
				float level = result.kind() == CallJitterBuffer.Kind.EMPTY ? 0f : CallCodec.level(pcm, FRAME);
				peerLevel = Math.max(level, peerLevel * 0.8f);
				if (line != null) {
					CallCodec.gain(pcm, FRAME, speakerGain);
					toBytes(pcm, channels, raw);
					int written = 0;
					while (written < raw.length && running) {
						int n = line.write(raw, written, raw.length - written);
						if (n <= 0) {
							break;
						}
						written += n;
					}
					if (written < raw.length && running) {
						Thread.sleep(20); // Leitung zu (Gerät abgezogen): nicht leerlaufen
					}
				} else {
					// ohne Gerät: im Takt bleiben, damit der Puffer geleert wird (Anzeige der Sprechlautstärke)
					nextAt += 20_000_000L;
					long wait = nextAt - System.nanoTime();
					if (wait > 0) {
						Thread.sleep(wait / 1_000_000L, (int) (wait % 1_000_000L));
					} else if (wait < -200_000_000L) {
						nextAt = System.nanoTime();
					}
				}
			}
		} catch (InterruptedException e) {
			Thread.currentThread().interrupt();
		} catch (RuntimeException | LinkageError e) {
			SalamiClient.LOG.warn("Anruf: Wiedergabe abgebrochen: {}", e.toString());
			speaker = Boolean.FALSE;
			return false;
		} finally {
			playbackLine = null;
			jitter.reset();
			if (line != null) {
				try {
					line.stop();
					line.close();
				} catch (RuntimeException ignored) {
					// schon zu
				}
			}
			peerLevel = 0;
		}
		return true;
	}
}
