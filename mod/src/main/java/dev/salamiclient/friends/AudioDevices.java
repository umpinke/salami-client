package dev.salamiclient.friends;

import dev.salamiclient.SalamiClient;
import org.jetbrains.annotations.Nullable;

import javax.sound.sampled.AudioFormat;
import javax.sound.sampled.AudioSystem;
import javax.sound.sampled.DataLine;
import javax.sound.sampled.Mixer;
import javax.sound.sampled.SourceDataLine;
import javax.sound.sampled.TargetDataLine;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Mikrofone und Lautsprecher für Anrufe. Die Liste wird im Hintergrund geholt (das Betriebssystem
 * braucht dafür je nach Treiber spürbar lange) und beim Anzeigen alle paar Sekunden erneuert.
 * Auflisten öffnet kein Mikrofon.
 */
public final class AudioDevices {
	private static final long REFRESH_MS = 5_000L;
	private static final AtomicBoolean refreshing = new AtomicBoolean();
	private static volatile List<String> microphones = List.of();
	private static volatile List<String> speakers = List.of();
	private static volatile long refreshedAt;

	private AudioDevices() {}

	public static List<String> microphones() {
		refresh();
		return microphones;
	}

	public static List<String> speakers() {
		refresh();
		return speakers;
	}

	private static void refresh() {
		if (refreshedAt != 0 && System.currentTimeMillis() - refreshedAt < REFRESH_MS || !refreshing.compareAndSet(false, true)) {
			return;
		}
		Thread thread = new Thread(() -> {
			try {
				microphones = list(TargetDataLine.class);
				speakers = list(SourceDataLine.class);
			} catch (RuntimeException | LinkageError e) {
				SalamiClient.LOG.debug("Anruf: Tongeräte nicht lesbar: {}", e.toString());
			} finally {
				refreshedAt = System.currentTimeMillis();
				refreshing.set(false);
			}
		}, "Salami Audio Devices");
		thread.setDaemon(true);
		thread.start();
	}

	private static List<String> list(Class<? extends DataLine> type) {
		List<String> names = new ArrayList<>();
		for (Mixer.Info info : AudioSystem.getMixerInfo()) {
			String name = name(info);
			if (!name.isEmpty() && !names.contains(name) && supports(info, type)) {
				names.add(name);
			}
		}
		return List.copyOf(names);
	}

	private static boolean supports(Mixer.Info info, Class<? extends DataLine> type) {
		try {
			Mixer mixer = AudioSystem.getMixer(info);
			return mixer.isLineSupported(new DataLine.Info(type, CallAudio.format(1)))
				|| mixer.isLineSupported(new DataLine.Info(type, CallAudio.format(2)));
		} catch (RuntimeException e) {
			return false; // gerade abgezogen
		}
	}

	/**
	 * Leitung des gewählten Geräts; ohne Wahl – oder wenn es gerade fehlt – die des Standardgeräts.
	 * {@code null}, wenn es dieses Format nicht gibt.
	 */
	static <L extends DataLine> @Nullable L line(String device, Class<L> type, AudioFormat format) throws Exception {
		DataLine.Info info = new DataLine.Info(type, format);
		if (device.isEmpty()) {
			return AudioSystem.isLineSupported(info) ? type.cast(AudioSystem.getLine(info)) : null;
		}
		for (Mixer.Info mixerInfo : AudioSystem.getMixerInfo()) {
			if (name(mixerInfo).equals(device)) {
				Mixer mixer = AudioSystem.getMixer(mixerInfo);
				if (mixer.isLineSupported(info)) {
					return type.cast(mixer.getLine(info));
				}
			}
		}
		return null;
	}

	private static String name(Mixer.Info info) {
		return repair(info.getName() == null ? "" : info.getName().strip());
	}

	/** Java liest Gerätenamen unter Windows teils falsch („PrimÃ¤rer“): wenn es eindeutig so ist, zurückdrehen. */
	public static String repair(String name) {
		Charset windows = Charset.forName("windows-1252");
		if (name.chars().allMatch(c -> c < 0x80) || !windows.newEncoder().canEncode(name)) {
			return name;
		}
		try {
			return StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(name.getBytes(windows))).toString();
		} catch (CharacterCodingException e) {
			return name; // war schon richtig
		}
	}
}
