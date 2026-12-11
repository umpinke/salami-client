import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { FRAME_SAMPLES, FrameAssembler, PlayoutClock, SequenceGate, floatToInt16, int16ToFloat, speechLevel } from "./call-dsp.ts";
import { instantiateOpus } from "./opus-wasm.ts";

test("FrameAssembler: beliebige Blöcke ergeben volle 20-ms-Rahmen", () => {
  const frames: Float32Array[] = [];
  const assembler = new FrameAssembler((f) => frames.push(f));
  for (let i = 0; i < 30; i++) assembler.push(new Float32Array(128).fill(i / 100));
  assert.equal(frames.length, Math.floor((30 * 128) / FRAME_SAMPLES));
  assert.ok(frames.every((f) => f.length === FRAME_SAMPLES));
});

test("FrameAssembler: 44,1 kHz wird auf 48 kHz umgerechnet", () => {
  const frames: Float32Array[] = [];
  const assembler = new FrameAssembler((f) => frames.push(f));
  // 1 s bei 44,1 kHz → etwa 50 Rahmen bei 48 kHz
  for (let i = 0; i < 441; i++) assembler.push(new Float32Array(100).fill(0.25), 44_100);
  assert.ok(frames.length >= 49 && frames.length <= 50, `Rahmen: ${frames.length}`);
  assert.ok(Math.abs(frames[10][500] - 0.25) < 1e-6);
});

test("speechLevel: Stille 0, lautes Signal 1, NaN sicher", () => {
  assert.equal(speechLevel(new Float32Array(960)), 0);
  assert.equal(speechLevel(new Float32Array(960).fill(0.9)), 1);
  assert.equal(speechLevel(new Float32Array(0)), 0);
  assert.equal(speechLevel(new Float32Array(960).fill(NaN)), 0);
});

test("PCM-Umwandlung begrenzt", () => {
  assert.deepEqual([...floatToInt16(Float32Array.of(2, -2, 0))], [32767, -32768, 0]);
  assert.ok(Math.abs(int16ToFloat(Int16Array.of(16384))[0] - 0.5) < 1e-6);
});

test("SequenceGate: Reihenfolge, Lücken, Doppelte, Überlauf, Neustart", () => {
  const gate = new SequenceGate();
  assert.equal(gate.accept(65534), 0);
  assert.equal(gate.accept(65535), 0);
  assert.equal(gate.accept(1), 1); // 0 fehlt
  assert.equal(gate.accept(1), null); // doppelt
  assert.equal(gate.accept(0), null); // verspätet
  assert.equal(gate.accept(30000), 0 + 30000 - 2); // großer Sprung nach vorn = Lücke
  assert.equal(gate.accept(5), 0); // großer Sprung zurück = Neustart des Senders
});

test("PlayoutClock: lückenlos, Vorlauf nach Leerlauf, Stau wird verworfen", () => {
  const clock = new PlayoutClock(0.06, 0.2);
  assert.equal(clock.schedule(1, 0.02), 1.06);
  assert.ok(Math.abs(clock.schedule(1, 0.02)! - 1.08) < 1e-9);
  // Zeit läuft weiter, Vorrat leer → neu mit Vorlauf
  assert.equal(clock.schedule(5, 0.02), 5.06);
  let dropped = 0;
  for (let i = 0; i < 20; i++) if (clock.schedule(5, 0.02) === null) dropped++;
  assert.ok(dropped > 0);
});

test("Opus (WASM): Rahmen kodieren und wieder dekodieren", async () => {
  const path = fileURLToPath(new URL("../../../node_modules/@evan/opus/wasm/opus.wasm", import.meta.url));
  const opus = await instantiateOpus(await readFile(path), 24_000);
  try {
    let lastPcm = new Float32Array(0);
    let total = 0;
    for (let n = 0; n < 25; n++) {
      const frame = new Float32Array(FRAME_SAMPLES);
      for (let i = 0; i < FRAME_SAMPLES; i++) frame[i] = 0.4 * Math.sin((2 * Math.PI * 440 * (n * FRAME_SAMPLES + i)) / 48_000);
      const packet = opus.encode(frame);
      assert.ok(packet.length > 0 && packet.length < 400, `Paketgröße ${packet.length}`);
      total += packet.length;
      lastPcm = opus.decode(packet);
      assert.equal(lastPcm.length, FRAME_SAMPLES);
    }
    // etwa 24 kbit/s → ~60 Byte pro 20 ms (großzügige Grenze wegen Anlauf)
    assert.ok(total / 25 < 150, `Durchschnitt ${total / 25} Byte`);
    assert.ok(speechLevel(lastPcm) > 0.5, "dekodierter Ton ist hörbar");
    // verlorenes Paket: der Decoder überbrückt 20 ms
    assert.equal(opus.decode(null).length, FRAME_SAMPLES);
    assert.throws(() => opus.encode(new Float32Array(10)));
    // kaputtes Paket wirft, stürzt aber nicht ab
    try {
      opus.decode(Uint8Array.of(0xff, 0xff, 0xff));
    } catch {
      /* erwartet möglich */
    }
  } finally {
    opus.close();
  }
  assert.throws(() => opus.encode(new Float32Array(FRAME_SAMPLES)));
});
