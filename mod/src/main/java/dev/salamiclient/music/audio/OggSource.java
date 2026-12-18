package dev.salamiclient.music.audio;

import org.lwjgl.stb.STBVorbis;
import org.lwjgl.stb.STBVorbisInfo;
import org.lwjgl.system.MemoryStack;
import org.lwjgl.system.MemoryUtil;

import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.IntBuffer;
import java.nio.ShortBuffer;
import java.nio.file.Files;
import java.nio.file.Path;

/** Ogg Vorbis über STB Vorbis, das Minecraft (LWJGL) ohnehin mitbringt. Mehr als zwei Kanäle werden auf Stereo gemischt. */
public final class OggSource implements PcmSource {
	/** Größere Dateien spielt der Player nicht (sie liegen beim Abspielen ganz im Speicher). */
	public static final long MAX_BYTES = 96L * 1024 * 1024;

	private ByteBuffer data;
	private ShortBuffer samples;
	private long handle;
	private final int sampleRate;
	private final int channels;
	private final long lengthMs;

	public OggSource(Path file) throws IOException {
		byte[] bytes = readLimited(file);
		data = MemoryUtil.memAlloc(bytes.length);
		data.put(bytes).flip();
		try (MemoryStack stack = MemoryStack.stackPush()) {
			IntBuffer error = stack.mallocInt(1);
			handle = STBVorbis.stb_vorbis_open_memory(data, error, null);
			if (handle == 0L) {
				throw new IOException("keine Ogg-Vorbis-Datei (Fehler " + error.get(0) + ")");
			}
			STBVorbisInfo info = STBVorbisInfo.malloc(stack);
			STBVorbis.stb_vorbis_get_info(handle, info);
			sampleRate = info.sample_rate();
			channels = Math.min(2, info.channels());
			if (sampleRate < 4000 || sampleRate > 192_000 || channels < 1) {
				throw new IOException("Ogg-Format nicht abspielbar");
			}
			long total = STBVorbis.stb_vorbis_stream_length_in_samples(handle) & 0xFFFFFFFFL;
			lengthMs = total * 1000L / sampleRate;
			samples = MemoryUtil.memAllocShort(MIN_BUFFER);
		} catch (IOException | RuntimeException e) {
			close();
			throw e;
		}
	}

	static byte[] readLimited(Path file) throws IOException {
		long size = Files.size(file);
		if (size > MAX_BYTES) {
			throw new IOException("Datei zu groß");
		}
		return Files.readAllBytes(file);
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
	public int read(short[] buffer) {
		if (handle == 0L) {
			return 0;
		}
		samples.clear();
		samples.limit(Math.min(samples.capacity(), buffer.length) / channels * channels);
		int frames = STBVorbis.stb_vorbis_get_samples_short_interleaved(handle, channels, samples);
		int count = Math.max(0, frames) * channels;
		samples.position(0);
		samples.get(buffer, 0, count);
		return count;
	}

	@Override
	public void close() {
		if (handle != 0L) {
			STBVorbis.stb_vorbis_close(handle);
			handle = 0L;
		}
		if (samples != null) {
			MemoryUtil.memFree(samples);
			samples = null;
		}
		if (data != null) {
			MemoryUtil.memFree(data);
			data = null;
		}
	}
}
