/**
 * Kleine Ton-Bausteine der Anrufe, ohne Browser-Abhängigkeit (Tests: call-dsp.test.ts):
 * 20-ms-Rahmen aus beliebigen Blöcken bauen, Pegel messen, Reihenfolge prüfen, Wiedergabe planen.
 */
import { seqDelta } from "./call-protocol.ts";

export const SAMPLE_RATE = 48_000;
/** 20 ms bei 48 kHz. */
export const FRAME_SAMPLES = 960;

/**
 * Sammelt Mikrofon-Blöcke beliebiger Länge und Abtastrate und gibt volle 20-ms-Rahmen (48 kHz, mono) aus.
 * Andere Abtastraten werden linear umgerechnet – für Sprache genügt das.
 */
export class FrameAssembler {
  private readonly frame = new Float32Array(FRAME_SAMPLES);
  private filled = 0;
  /** Position im Eingang (in Eingangs-Samples) des nächsten Ausgangs-Samples, relativ zum Blockanfang. */
  private position = 0;
  private last = 0;
  private readonly onFrame: (frame: Float32Array) => void;

  constructor(onFrame: (frame: Float32Array) => void) {
    this.onFrame = onFrame;
  }

  push(block: Float32Array, inputRate: number = SAMPLE_RATE): void {
    if (block.length === 0 || !(inputRate > 0)) return;
    if (inputRate === SAMPLE_RATE) {
      for (let i = 0; i < block.length; i++) this.put(block[i]);
      return;
    }
    const step = inputRate / SAMPLE_RATE;
    let position = this.position;
    while (position < block.length) {
      const index = Math.floor(position);
      const fraction = position - index;
      const a = index === 0 ? this.last : block[index - 1];
      const b = block[index];
      this.put(a + (b - a) * fraction);
      position += step;
    }
    this.position = position - block.length;
    this.last = block[block.length - 1];
  }

  reset(): void {
    this.filled = 0;
    this.position = 0;
    this.last = 0;
  }

  private put(sample: number): void {
    this.frame[this.filled++] = sample;
    if (this.filled === FRAME_SAMPLES) {
      this.filled = 0;
      this.onFrame(this.frame.slice());
    }
  }
}

/** Sprechlautstärke 0…1 aus einem Rahmen (Effektivwert, so gestreckt, dass normales Sprechen deutlich ausschlägt). */
export function speechLevel(frame: Float32Array): number {
  if (frame.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < frame.length; i++) sum += frame[i] * frame[i];
  const rms = Math.sqrt(sum / frame.length);
  if (!Number.isFinite(rms)) return 0;
  const level = (rms - 0.01) * 7;
  return level <= 0 ? 0 : level >= 1 ? 1 : level;
}

export function floatToInt16(frame: Float32Array): Int16Array {
  const out = new Int16Array(frame.length);
  for (let i = 0; i < frame.length; i++) {
    const s = frame[i];
    out[i] = s >= 1 ? 32767 : s <= -1 ? -32768 : Math.round(s * 32767);
  }
  return out;
}

export function int16ToFloat(pcm: Int16Array): Float32Array {
  const out = new Float32Array(pcm.length);
  for (let i = 0; i < pcm.length; i++) out[i] = pcm[i] / 32768;
  return out;
}

/**
 * Lässt Ton-Pakete nur in aufsteigender Reihenfolge durch (der Decoder braucht sie so) und meldet Lücken.
 * Verspätete und doppelte Pakete fallen weg.
 */
export class SequenceGate {
  private last: number | null = null;

  /** → Zahl der verlorenen Pakete vor diesem (0 = lückenlos), oder `null`: Paket verwerfen. */
  accept(seq: number): number | null {
    if (this.last === null) {
      this.last = seq;
      return 0;
    }
    const delta = seqDelta(seq, this.last);
    // Großer Sprung zurück = der Sender hat neu angefangen (z. B. Mikrofon gewechselt).
    if (delta <= 0 && delta > -1000) return null;
    this.last = seq;
    return delta > 0 ? delta - 1 : 0;
  }

  reset(): void {
    this.last = null;
  }
}

/**
 * Kleiner Jitter-Puffer über die Zeitplanung: jeder Rahmen wird lückenlos hinter den vorigen gelegt.
 * Läuft der Vorrat leer, startet die Wiedergabe mit `lead` Sekunden Vorlauf neu; staut sich zu viel
 * (Verzögerung über `maxLead`), fällt der Rahmen weg.
 */
export class PlayoutClock {
  private next = 0;
  private readonly lead: number;
  private readonly maxLead: number;

  constructor(lead = 0.06, maxLead = 0.4) {
    this.lead = lead;
    this.maxLead = maxLead;
  }

  /** → Startzeit des Rahmens (in der Zeit von `now`) oder `null` (verwerfen). */
  schedule(now: number, duration: number): number | null {
    if (this.next < now + 0.005) this.next = now + this.lead;
    if (this.next - now > this.maxLead) return null;
    const at = this.next;
    this.next += duration;
    return at;
  }

  reset(): void {
    this.next = 0;
  }
}
