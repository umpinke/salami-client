package dev.salamiclient.music.audio;

import java.io.IOException;

/** Dekodierter Ton als 16-Bit-Samples, Kanäle verschachtelt (L R L R …). Nur vom Abspiel-Thread benutzt. */
public interface PcmSource extends AutoCloseable {
	int sampleRate();

	/** 1 oder 2. */
	int channels();

	/** Länge in Millisekunden oder 0, wenn unbekannt. */
	long lengthMs();

	/**
	 * Füllt {@code buffer} (mindestens {@link #MIN_BUFFER} lang) mit den nächsten Samples.
	 *
	 * @return Anzahl geschriebener Werte (alle Kanäle zusammen), 0 am Ende
	 */
	int read(short[] buffer) throws IOException;

	int MIN_BUFFER = 4608;

	@Override
	void close();
}
