/**
 * Opus für Anrufe (48 kHz, mono, 20-ms-Pakete, etwa 24 kbit/s): WebCodecs, wenn das Webview es kann
 * (WebView2/Chromium), sonst libopus als WebAssembly (`opus-wasm.ts`). Beide erzeugen und lesen
 * Standard-Opus-Pakete, wie `docs/CALLS.md` es verlangt.
 */
import wasmUrl from "@evan/opus/wasm/opus.wasm?url";
import { FRAME_SAMPLES, SAMPLE_RATE } from "./call-dsp";
import { instantiateOpus, type OpusWasm } from "./opus-wasm";

export const OPUS_BITRATE = 24_000;
const FRAME_MICROS = 20_000;

export interface OpusCodec {
  readonly kind: "webcodecs" | "wasm";
  /** Ein 20-ms-Rahmen hinein; fertige Pakete kommen über `onPacket`. */
  encode(frame: Float32Array): void;
  /** Ein Paket hinein (`lost` = so viele Pakete fehlen davor); PCM kommt über `onPcm`. */
  decode(packet: Uint8Array, lost: number): void;
  close(): void;
}

export interface OpusSinks {
  onPacket(packet: Uint8Array): void;
  onPcm(pcm: Float32Array): void;
}

// WebCodecs steht nicht in der DOM-Bibliothek dieser TypeScript-Version – nur das Nötige, lose getypt.
/* eslint-disable @typescript-eslint/no-explicit-any */
const globals = globalThis as any;

async function webCodecsSupported(): Promise<boolean> {
  try {
    if (!globals.AudioEncoder || !globals.AudioDecoder || !globals.AudioData || !globals.EncodedAudioChunk) return false;
    const [encoder, decoder] = await Promise.all([
      globals.AudioEncoder.isConfigSupported({ codec: "opus", sampleRate: SAMPLE_RATE, numberOfChannels: 1, bitrate: OPUS_BITRATE }),
      globals.AudioDecoder.isConfigSupported({ codec: "opus", sampleRate: SAMPLE_RATE, numberOfChannels: 1 }),
    ]);
    return encoder?.supported === true && decoder?.supported === true;
  } catch {
    return false;
  }
}

function createWebCodecs(sinks: OpusSinks, onError: (error: unknown) => void): OpusCodec {
  let closed = false;
  let timestamp = 0;
  let decodeTimestamp = 0;
  const fail = (error: unknown) => {
    if (!closed) onError(error);
  };

  const encoder = new globals.AudioEncoder({
    output(chunk: any) {
      if (closed) return;
      const packet = new Uint8Array(chunk.byteLength);
      chunk.copyTo(packet);
      sinks.onPacket(packet);
    },
    error: fail,
  });
  encoder.configure({
    codec: "opus",
    sampleRate: SAMPLE_RATE,
    numberOfChannels: 1,
    bitrate: OPUS_BITRATE,
    opus: { format: "opus", frameDuration: FRAME_MICROS, application: "voip", signal: "voice" },
  });

  const decoder = new globals.AudioDecoder({
    output(data: any) {
      try {
        if (closed) return;
        const pcm = new Float32Array(data.numberOfFrames);
        data.copyTo(pcm, { planeIndex: 0, format: "f32-planar" });
        sinks.onPcm(pcm);
      } catch (error) {
        fail(error);
      } finally {
        data.close();
      }
    },
    error: fail,
  });
  decoder.configure({ codec: "opus", sampleRate: SAMPLE_RATE, numberOfChannels: 1 });

  return {
    kind: "webcodecs",
    encode(frame) {
      if (closed || frame.length !== FRAME_SAMPLES) return;
      // Staut sich der Encoder (Rechner überlastet), lieber einen Rahmen auslassen als die Verzögerung wachsen lassen.
      if (encoder.encodeQueueSize > 5) return;
      const data = new globals.AudioData({
        format: "f32",
        sampleRate: SAMPLE_RATE,
        numberOfFrames: FRAME_SAMPLES,
        numberOfChannels: 1,
        timestamp,
        data: frame,
      });
      timestamp += FRAME_MICROS;
      try {
        encoder.encode(data);
      } catch (error) {
        fail(error);
      } finally {
        data.close();
      }
    },
    decode(packet, lost) {
      if (closed) return;
      if (decoder.decodeQueueSize > 10) return;
      decodeTimestamp += FRAME_MICROS * (1 + Math.min(lost, 50));
      try {
        decoder.decode(new globals.EncodedAudioChunk({ type: "key", timestamp: decodeTimestamp, duration: FRAME_MICROS, data: packet }));
      } catch (error) {
        fail(error);
      }
    },
    close() {
      if (closed) return;
      closed = true;
      for (const codec of [encoder, decoder]) {
        try {
          if (codec.state !== "closed") codec.close();
        } catch {
          /* schon zu */
        }
      }
    },
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

let wasmBytes: Promise<ArrayBuffer> | null = null;

function loadWasmBytes(): Promise<ArrayBuffer> {
  wasmBytes ??= fetch(wasmUrl)
    .then((response) => {
      if (!response.ok) throw new Error(`Opus-Modul nicht ladbar (${response.status})`);
      return response.arrayBuffer();
    })
    .catch((error) => {
      wasmBytes = null;
      throw error;
    });
  return wasmBytes;
}

async function createWasm(sinks: OpusSinks): Promise<OpusCodec> {
  const opus: OpusWasm = await instantiateOpus(await loadWasmBytes(), OPUS_BITRATE);
  let closed = false;
  return {
    kind: "wasm",
    encode(frame) {
      if (closed || frame.length !== FRAME_SAMPLES) return;
      try {
        sinks.onPacket(opus.encode(frame));
      } catch (error) {
        console.warn("[Calls] Opus-Kodierung:", error);
      }
    },
    decode(packet, lost) {
      if (closed) return;
      try {
        // bis zu drei verlorene Pakete überbrückt der Decoder hörbar besser als Stille
        for (let i = 0; i < Math.min(lost, 3); i++) sinks.onPcm(opus.decode(null));
        sinks.onPcm(opus.decode(packet));
      } catch {
        /* kaputtes Paket vom Netz: auslassen */
      }
    },
    close() {
      if (closed) return;
      closed = true;
      opus.close();
    },
  };
}

/**
 * Legt den Codec an. Fällt WebCodecs mitten im Anruf aus (Fehler-Callback), übernimmt die WASM-Fassung.
 */
export async function createOpusCodec(sinks: OpusSinks): Promise<OpusCodec> {
  if (!(await webCodecsSupported())) return createWasm(sinks);

  let closed = false;
  let current: OpusCodec;
  let switching = false;
  const fallBack = (error: unknown) => {
    if (closed || switching) return;
    switching = true;
    console.warn("[Calls] WebCodecs fällt aus, weiter mit WebAssembly:", error);
    current.close();
    void createWasm(sinks)
      .then((codec) => {
        if (closed) codec.close();
        else current = codec;
      })
      .catch((e) => console.error("[Calls] Opus (WebAssembly) nicht verfügbar:", e));
  };
  try {
    current = createWebCodecs(sinks, fallBack);
  } catch (error) {
    console.warn("[Calls] WebCodecs nicht nutzbar:", error);
    return createWasm(sinks);
  }
  return {
    get kind() {
      return current.kind;
    },
    encode: (frame) => current.encode(frame),
    decode: (packet, lost) => current.decode(packet, lost),
    close() {
      closed = true;
      current.close();
    },
  };
}
