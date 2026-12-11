/**
 * Opus per WebAssembly – Rückfall, wenn das Webview kein WebCodecs für Ton hat (WebKit).
 *
 * Die WASM-Datei ist libopus aus dem npm-Paket `@evan/opus` (MIT; libopus: BSD-3-Clause), lokal
 * mitgebündelt. Das Paket bringt nur einen Lader für Node mit, deshalb steht die (kleine) Anbindung hier:
 * dieselben Aufrufe wie in `@evan/opus/wasm/index.js`.
 */
import { FRAME_SAMPLES, SAMPLE_RATE, floatToInt16, int16ToFloat } from "./call-dsp.ts";

const OPUS_APPLICATION_VOIP = 2048;
const OPUS_SET_BITRATE = 4002;
const OPUS_SET_INBAND_FEC = 4012;
const OPUS_SET_PACKET_LOSS_PERC = 4014;
const OPUS_SET_SIGNAL = 4024;
const OPUS_SIGNAL_VOICE = 3001;

/** Platz für ein Paket bzw. für PCM (120 ms, wie im Original). */
const PACKET_BYTES = 2 ** 13;
const PCM_BYTES = 2 ** 15;
const MAX_DECODE_SAMPLES = 5760;

interface OpusExports {
  memory: WebAssembly.Memory;
  malloc(size: number): number;
  free(ptr: number): void;
  opus_encoder_get_size(channels: number): number;
  opus_encoder_init(ptr: number, rate: number, channels: number, application: number): number;
  opus_encoder_ctl_set(ptr: number, request: number, value: number): number;
  opus_encode(ptr: number, pcm: number, frameSize: number, out: number, max: number): number;
  opus_decoder_get_size(channels: number): number;
  opus_decoder_init(ptr: number, rate: number, channels: number): number;
  opus_decode(ptr: number, data: number, length: number, pcm: number, frameSize: number, fec: number): number;
}

export interface OpusWasm {
  /** Ein 20-ms-Rahmen (960 Samples, −1…1) → ein Opus-Paket. */
  encode(frame: Float32Array): Uint8Array;
  /** Ein Opus-Paket → PCM (−1…1). `null` = verlorenes Paket, der Decoder überbrückt 20 ms. */
  decode(packet: Uint8Array | null): Float32Array;
  close(): void;
}

function check(code: number, what: string): number {
  if (code < 0) throw new Error(`Opus: ${what} fehlgeschlagen (${code})`);
  return code;
}

/** Baut Encoder und Decoder (48 kHz, mono, Sprache) aus den Bytes der WASM-Datei. */
export async function instantiateOpus(bytes: BufferSource, bitrate = 24_000): Promise<OpusWasm> {
  let wasm!: OpusExports;
  const { instance } = await WebAssembly.instantiate(bytes, {
    wasi_snapshot_preview1: { fd_seek() {}, fd_write() {}, fd_close() {}, proc_exit() {} },
    // Die Sichten unten werden bei jedem Aufruf frisch angelegt – beim Wachsen des Speichers ist nichts zu tun.
    env: { emscripten_notify_memory_growth() {} },
  });
  wasm = instance.exports as unknown as OpusExports;

  const packetPtr = wasm.malloc(PACKET_BYTES);
  const pcmPtr = wasm.malloc(PCM_BYTES);
  const encoder = wasm.malloc(wasm.opus_encoder_get_size(1));
  const decoder = wasm.malloc(wasm.opus_decoder_get_size(1));
  check(wasm.opus_encoder_init(encoder, SAMPLE_RATE, 1, OPUS_APPLICATION_VOIP), "Encoder anlegen");
  check(wasm.opus_decoder_init(decoder, SAMPLE_RATE, 1), "Decoder anlegen");
  check(wasm.opus_encoder_ctl_set(encoder, OPUS_SET_BITRATE, bitrate), "Bitrate setzen");
  // Sprache, mit etwas Vorsorge gegen einzelne verlorene Pakete
  wasm.opus_encoder_ctl_set(encoder, OPUS_SET_SIGNAL, OPUS_SIGNAL_VOICE);
  wasm.opus_encoder_ctl_set(encoder, OPUS_SET_INBAND_FEC, 1);
  wasm.opus_encoder_ctl_set(encoder, OPUS_SET_PACKET_LOSS_PERC, 5);

  let open = true;
  const alive = () => {
    if (!open) throw new Error("Opus: schon geschlossen");
  };

  return {
    encode(frame) {
      alive();
      if (frame.length !== FRAME_SAMPLES) throw new Error(`Opus: Rahmen mit ${frame.length} statt ${FRAME_SAMPLES} Samples`);
      new Int16Array(wasm.memory.buffer, pcmPtr, FRAME_SAMPLES).set(floatToInt16(frame));
      const length = check(wasm.opus_encode(encoder, pcmPtr, FRAME_SAMPLES, packetPtr, PACKET_BYTES), "Kodieren");
      return new Uint8Array(wasm.memory.buffer, packetPtr, length).slice();
    },
    decode(packet) {
      alive();
      let samples: number;
      if (packet === null) {
        samples = check(wasm.opus_decode(decoder, 0, 0, pcmPtr, FRAME_SAMPLES, 0), "Überbrücken");
      } else {
        if (packet.length === 0 || packet.length > PACKET_BYTES) throw new Error("Opus: Paketgröße unbrauchbar");
        new Uint8Array(wasm.memory.buffer, packetPtr, packet.length).set(packet);
        samples = check(wasm.opus_decode(decoder, packetPtr, packet.length, pcmPtr, MAX_DECODE_SAMPLES, 0), "Dekodieren");
      }
      return int16ToFloat(new Int16Array(wasm.memory.buffer, pcmPtr, samples));
    },
    close() {
      if (!open) return;
      open = false;
      wasm.free(encoder);
      wasm.free(decoder);
      wasm.free(packetPtr);
      wasm.free(pcmPtr);
    },
  };
}
