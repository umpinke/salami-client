package dev.salamiclient.music.audio;

import java.io.IOException;
import java.io.InputStream;

/** MP3 über den eigenen Decoder ({@link Mp3Decoder}). */
public final class Mp3Source implements PcmSource {
	private final InputStream in;
	private final Mp3Decoder decoder;
	private final long lengthMs;
	private final short[] first = new short[Mp3Decoder.MAX_SAMPLES_PER_FRAME];
	private int firstCount;
	private final int sampleRate;
	private final int channels;

	/** @param lengthMs bekannte Länge oder 0 */
	public Mp3Source(InputStream in, long lengthMs) throws IOException {
		this.in = in;
		this.decoder = new Mp3Decoder(in);
		this.lengthMs = lengthMs;
		// Abtastrate und Kanäle stehen erst nach dem ersten Frame fest
		int samples = 0;
		for (int tries = 0; tries < 64 && samples == 0; tries++) {
			samples = decoder.read(first);
			if (samples == 0 && decoder.sampleRate() == 0) {
				break;
			}
		}
		if (decoder.sampleRate() <= 0 || decoder.channels() <= 0) {
			close();
			throw new IOException("keine MP3-Daten");
		}
		sampleRate = decoder.sampleRate();
		channels = decoder.channels();
		firstCount = samples * channels;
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
		if (firstCount > 0) {
			int count = firstCount;
			System.arraycopy(first, 0, buffer, 0, count);
			firstCount = 0;
			return count;
		}
		int samples = decoder.read(buffer);
		// wechselt mitten in der Datei das Format, ist Schluss (kommt praktisch nicht vor)
		if (samples > 0 && (decoder.sampleRate() != sampleRate || decoder.channels() != channels)) {
			return 0;
		}
		return samples * channels;
	}

	@Override
	public void close() {
		try {
			in.close();
		} catch (IOException e) {
			// egal
		}
	}
}
