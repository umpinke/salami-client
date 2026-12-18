package dev.salamiclient.music.audio;

import javax.sound.sampled.AudioFormat;
import javax.sound.sampled.AudioInputStream;
import javax.sound.sampled.AudioSystem;
import javax.sound.sampled.UnsupportedAudioFileException;
import java.io.BufferedInputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;

/** WAV (und was {@code javax.sound} sonst unkomprimiert liest) als 16 Bit, Mono oder Stereo. */
public final class WavSource implements PcmSource {
	private final AudioInputStream stream;
	private final int sampleRate;
	private final int channels;
	private final long lengthMs;
	private final byte[] bytes = new byte[MIN_BUFFER * 2];

	public WavSource(Path file) throws IOException {
		AudioInputStream opened = null;
		try {
			opened = AudioSystem.getAudioInputStream(new BufferedInputStream(Files.newInputStream(file)));
			AudioFormat source = opened.getFormat();
			int sourceChannels = source.getChannels();
			float rate = source.getSampleRate();
			if (sourceChannels < 1 || sourceChannels > 2 || rate < 4000 || rate > 192_000) {
				throw new IOException("WAV-Format nicht abspielbar (" + sourceChannels + " Kanäle)");
			}
			AudioFormat target = new AudioFormat(AudioFormat.Encoding.PCM_SIGNED, rate, 16, sourceChannels, sourceChannels * 2, rate, false);
			stream = source.matches(target) ? opened : AudioSystem.getAudioInputStream(target, opened);
			sampleRate = Math.round(rate);
			channels = sourceChannels;
			long frames = opened.getFrameLength();
			lengthMs = frames > 0 ? frames * 1000L / sampleRate : 0;
		} catch (UnsupportedAudioFileException | IllegalArgumentException e) {
			if (opened != null) {
				opened.close();
			}
			throw new IOException("WAV-Format nicht abspielbar");
		} catch (IOException e) {
			if (opened != null) {
				opened.close();
			}
			throw e;
		}
	}

	@Override
	public int sampleRate() {
		return sampleRate;
	}

	@Override
	public int channels() {
		return channels;
	}

	@Override
	public long lengthMs() {
		return lengthMs;
	}

	@Override
	public int read(short[] buffer) throws IOException {
		int frameBytes = channels * 2;
		int want = Math.min(bytes.length, buffer.length * 2) / frameBytes * frameBytes;
		int have = 0;
		while (have < want) {
			int read = stream.read(bytes, have, want - have);
			if (read <= 0) {
				break;
			}
			have += read;
		}
		int count = have / frameBytes * channels;
		for (int i = 0; i < count; i++) {
			buffer[i] = (short) ((bytes[2 * i] & 0xFF) | (bytes[2 * i + 1] << 8));
		}
		return count;
	}

	@Override
	public void close() {
		try {
			stream.close();
		} catch (IOException e) {
			// egal
		}
	}
}
