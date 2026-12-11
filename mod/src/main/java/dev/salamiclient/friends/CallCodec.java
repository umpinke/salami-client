package dev.salamiclient.friends;

import io.github.jaredmdobson.concentus.OpusApplication;
import io.github.jaredmdobson.concentus.OpusDecoder;
import io.github.jaredmdobson.concentus.OpusEncoder;
import io.github.jaredmdobson.concentus.OpusException;
import io.github.jaredmdobson.concentus.OpusSignal;
import org.jetbrains.annotations.Nullable;

/**
 * Opus für Anrufe (48 kHz, mono, 20 ms, etwa 24 kbit/s) über Concentus – reines Java, keine nativen
 * Dateien. Ein Objekt je Anruf; Encoder und Decoder gehören jeweils einem Thread.
 */
public final class CallCodec {
	private static final int MAX_PACKET = CallProtocol.MAX_FRAME_BYTES - CallProtocol.AUDIO_HEADER_BYTES;

	private final OpusEncoder encoder;
	private final OpusDecoder decoder;
	private final byte[] packet = new byte[MAX_PACKET];

	public CallCodec() {
		try {
			encoder = new OpusEncoder(CallProtocol.SAMPLE_RATE, 1, OpusApplication.OPUS_APPLICATION_VOIP);
			encoder.setBitrate(CallProtocol.BITRATE);
			encoder.setSignalType(OpusSignal.OPUS_SIGNAL_VOICE);
			encoder.setUseInbandFEC(true);
			encoder.setPacketLossPercent(8);
			// Concentus ist langsamer als die C-Bibliothek: mittlere Stufe reicht für Sprache
			encoder.setComplexity(5);
			decoder = new OpusDecoder(CallProtocol.SAMPLE_RATE, 1);
		} catch (OpusException e) {
			throw new IllegalStateException("Opus nicht verfügbar", e);
		}
	}

	/**
	 * Kodiert genau {@link CallProtocol#FRAME_SAMPLES} Abtastwerte zu einem Opus-Paket.
	 * Der zurückgegebene Puffer wird beim nächsten Aufruf überschrieben; {@code null} bei einem Fehler.
	 */
	public byte @Nullable [] encode(short[] pcm) {
		try {
			int length = encoder.encode(pcm, 0, CallProtocol.FRAME_SAMPLES, packet, 0, packet.length);
			if (length <= 0) {
				return null;
			}
			byte[] result = new byte[length];
			System.arraycopy(packet, 0, result, 0, length);
			return result;
		} catch (OpusException | RuntimeException e) {
			return null;
		}
	}

	/**
	 * Dekodiert ein Paket nach {@code out} (mindestens {@link CallProtocol#FRAME_SAMPLES} lang);
	 * {@code opus == null} überbrückt ein verlorenes Paket. Kaputte Pakete ergeben Stille.
	 *
	 * @return Zahl der Abtastwerte (immer {@link CallProtocol#FRAME_SAMPLES})
	 */
	public int decode(byte @Nullable [] opus, short[] out) {
		int samples = 0;
		try {
			samples = opus == null
				? decoder.decode(null, 0, 0, out, 0, CallProtocol.FRAME_SAMPLES, false)
				: decoder.decode(opus, 0, opus.length, out, 0, CallProtocol.FRAME_SAMPLES, false);
		} catch (OpusException | RuntimeException e) {
			samples = 0; // z. B. Paket mit anderer Länge als 20 ms
		}
		if (samples < 0) {
			samples = 0;
		}
		for (int i = Math.min(samples, CallProtocol.FRAME_SAMPLES); i < CallProtocol.FRAME_SAMPLES; i++) {
			out[i] = 0;
		}
		return CallProtocol.FRAME_SAMPLES;
	}

	/** Lautstärke eines Blocks als 0…1 (Effektivwert, für Sprache gespreizt). */
	public static float level(short[] pcm, int length) {
		if (length <= 0) {
			return 0f;
		}
		double sum = 0;
		for (int i = 0; i < length; i++) {
			double s = pcm[i] / 32768.0;
			sum += s * s;
		}
		double rms = Math.sqrt(sum / length);
		// −50 dB … −10 dB auf 0 … 1
		double db = 20 * Math.log10(Math.max(rms, 1e-6));
		return (float) Math.max(0, Math.min(1, (db + 50) / 40));
	}

	/** Lautstärke anwenden (1 = unverändert), ohne Überlauf. */
	public static void gain(short[] pcm, int length, float factor) {
		if (factor == 1f) {
			return;
		}
		for (int i = 0; i < length; i++) {
			int v = Math.round(pcm[i] * factor);
			pcm[i] = (short) Math.max(Short.MIN_VALUE, Math.min(Short.MAX_VALUE, v));
		}
	}
}
