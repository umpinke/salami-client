/**
 * Ton eines laufenden Anrufs im Webview: Mikrofon → 20-ms-Rahmen → Opus → `onPacket`, und umgekehrt
 * Pakete → PCM → Lautsprecher mit kleinem Jitter-Puffer.
 *
 * Wird erst angelegt, wenn der Anruf angenommen ist (`start_media` im Zustandsautomaten), und mit
 * `stop()` wieder ganz abgebaut: Mikrofon aus, nichts wird aufgezeichnet oder aufbewahrt.
 */
import { FrameAssembler, PlayoutClock, SAMPLE_RATE, SequenceGate, pegel } from "./klang";
import { opusAnlegen, type Opus } from "./opus";
// Als eigene Datei ausliefern: eine eingebettete data:-URL würde die CSP (script-src 'self') blockieren.
import captureWorkletUrl from "./aufnahme.js?url&no-inline";

export interface Tonwuensche {
  speakerId: string | null;
  /** 0…1.5 */
  volume: number;
  /** Ein Opus-Paket vom eigenen Mikrofon (kommt nicht, solange stumm). */
  onPacket(packet: Uint8Array): void;
  /** Eigene Sprechlautstärke 0…1, etwa 50-mal pro Sekunde. */
  onLevel(level: number): void;
  /** Sprechlautstärke des anderen, aus dem empfangenen Ton. */
  onPeerLevel(level: number): void;
  /** Das Mikrofon ging mitten im Anruf weg: abgesteckt oder vom System entzogen. */
  onMicLost(): void;
}

export interface Geraete {
  mics: { id: string; label: string }[];
  speakers: { id: string; label: string }[];
  /** Das Webview kann den Lautsprecher wählen (`AudioContext.setSinkId`). */
  canPickSpeaker: boolean;
}

type AudioContextCtor = typeof AudioContext;

function contextCtor(): AudioContextCtor | null {
  const w = window as unknown as { AudioContext?: AudioContextCtor; webkitAudioContext?: AudioContextCtor };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

/** Kann dieses Webview überhaupt telefonieren? */
export function tonMoeglich(): boolean {
  return typeof WebSocket !== "undefined" && contextCtor() !== null;
}

const micConstraints = (micId: string | null): MediaStreamConstraints => ({
  audio: {
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
    channelCount: 1,
    ...(micId ? { deviceId: { exact: micId } } : {}),
  },
  video: false,
});

export class Anrufton {
  private readonly context: AudioContext;
  private readonly output: GainNode;
  private readonly options: Tonwuensche;
  private readonly clock = new PlayoutClock();
  private readonly gate = new SequenceGate();
  private readonly assembler: FrameAssembler;
  private codec: Opus | null = null;
  private stream: MediaStream | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private tap: AudioNode | null = null;
  private workletLoaded = false;
  private muted = false;
  private stopped = false;
  /** Wird hochgezählt, wenn das Mikrofon gewechselt wird – ältere Anläufe geben dann auf. */
  private micRun = 0;

  private constructor(context: AudioContext, options: Tonwuensche) {
    this.context = context;
    this.options = options;
    this.output = context.createGain();
    this.output.gain.value = options.volume;
    this.output.connect(context.destination);
    this.assembler = new FrameAssembler((frame) => {
      if (this.stopped) return;
      if (this.muted) {
        this.options.onLevel(0);
        return;
      }
      this.options.onLevel(pegel(frame));
      this.codec?.encode(frame);
    });
  }

  /** Wiedergabe und Codec starten. Das Mikrofon kommt getrennt (`openMic`), damit Zuhören auch ohne geht. */
  static async start(options: Tonwuensche): Promise<Anrufton> {
    const Ctor = contextCtor();
    if (!Ctor) throw new Error("Kein Ton in diesem Fenster");
    let context: AudioContext;
    try {
      context = new Ctor({ sampleRate: SAMPLE_RATE, latencyHint: "interactive" });
    } catch {
      // Manche Webviews lassen die Abtastrate nicht wählen – dann rechnet der FrameAssembler um.
      context = new Ctor();
    }
    const audio = new Anrufton(context, options);
    try {
      await context.resume().catch(() => undefined);
      audio.codec = await opusAnlegen({
        onPacket: (packet) => {
          if (!audio.stopped && !audio.muted) options.onPacket(packet);
        },
        onPcm: (pcm) => audio.playPcm(pcm),
      });
      if (audio.stopped) audio.codec.close();
      if (options.speakerId) await audio.setSpeaker(options.speakerId).catch(() => undefined);
    } catch (error) {
      audio.stop();
      throw error;
    }
    return audio;
  }

  get codecKind(): string | null {
    return this.codec?.kind ?? null;
  }

  /** Mikrofon öffnen (fragt beim ersten Mal das System). Wirft, wenn es verweigert wird oder fehlt. */
  async openMic(micId: string | null): Promise<void> {
    if (this.stopped) return;
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("Dieses Fenster hat keinen Zugriff auf ein Mikrofon");
    const run = ++this.micRun;
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia(micConstraints(micId));
    } catch (error) {
      // Das gemerkte Gerät gibt es nicht mehr: mit dem Standardgerät versuchen.
      if (!micId || this.stopped || run !== this.micRun) throw error;
      stream = await navigator.mediaDevices.getUserMedia(micConstraints(null));
    }
    if (this.stopped || run !== this.micRun) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    this.closeMic();
    this.stream = stream;
    stream.getAudioTracks().forEach((track) =>
      track.addEventListener("ended", () => {
        if (this.stream !== stream) return;
        this.closeMic();
        this.options.onLevel(0);
        this.options.onMicLost();
      }),
    );
    this.assembler.reset();
    const source = this.context.createMediaStreamSource(stream);
    this.source = source;
    const tap = await this.createTap();
    if (this.stopped || run !== this.micRun) return;
    this.tap = tap;
    source.connect(tap);
    // Der Abgriff muss an einem Ziel hängen, damit er läuft – stumm, sonst hörte man sich selbst.
    const silent = this.context.createGain();
    silent.gain.value = 0;
    tap.connect(silent);
    silent.connect(this.context.destination);
  }

  private async createTap(): Promise<AudioNode> {
    const rate = this.context.sampleRate;
    if (this.context.audioWorklet && typeof AudioWorkletNode !== "undefined") {
      try {
        if (!this.workletLoaded) {
          await this.context.audioWorklet.addModule(captureWorkletUrl);
          this.workletLoaded = true;
        }
        const node = new AudioWorkletNode(this.context, "salami-aufnahme", {
          numberOfInputs: 1,
          numberOfOutputs: 1,
          channelCount: 1,
          channelCountMode: "explicit",
          channelInterpretation: "speakers",
        });
        node.port.onmessage = (event: MessageEvent<Float32Array>) => this.assembler.push(event.data, rate);
        return node;
      } catch (error) {
        console.warn("[Anruf] AudioWorklet nicht nutzbar, weiter mit ScriptProcessor:", error);
      }
    }
    const processor = this.context.createScriptProcessor(1024, 1, 1);
    processor.onaudioprocess = (event) => this.assembler.push(event.inputBuffer.getChannelData(0).slice(), rate);
    return processor;
  }

  private closeMic(): void {
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
    try {
      this.source?.disconnect();
      this.tap?.disconnect();
    } catch {
      /* schon getrennt */
    }
    if (this.tap instanceof AudioWorkletNode) this.tap.port.onmessage = null;
    else if (this.tap) (this.tap as ScriptProcessorNode).onaudioprocess = null;
    this.source = null;
    this.tap = null;
  }

  get micOpen(): boolean {
    return this.stream !== null;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    // Stumm heißt auch: das Mikrofon liefert nichts mehr an die Seite.
    this.stream?.getAudioTracks().forEach((track) => (track.enabled = !muted));
    if (muted) this.options.onLevel(0);
  }

  setVolume(volume: number): void {
    this.output.gain.value = Math.min(1.5, Math.max(0, volume));
  }

  async setSpeaker(id: string | null): Promise<void> {
    const context = this.context as AudioContext & { setSinkId?: (id: string) => Promise<void> };
    if (typeof context.setSinkId === "function") await context.setSinkId(id ?? "");
  }

  /** Ein Ton-Paket des anderen (schon aus dem Frame gelöst). */
  receive(seq: number, packet: Uint8Array): void {
    if (this.stopped || !this.codec) return;
    const lost = this.gate.accept(seq);
    if (lost === null) return;
    this.codec.decode(packet, lost);
  }

  private playPcm(pcm: Float32Array): void {
    if (this.stopped || pcm.length === 0 || pcm.length > SAMPLE_RATE) return;
    this.options.onPeerLevel(pegel(pcm));
    const duration = pcm.length / SAMPLE_RATE;
    const at = this.clock.schedule(this.context.currentTime, duration);
    if (at === null) return;
    const buffer = this.context.createBuffer(1, pcm.length, SAMPLE_RATE);
    buffer.getChannelData(0).set(pcm);
    const node = this.context.createBufferSource();
    node.buffer = buffer;
    node.connect(this.output);
    node.start(at);
  }

  /** Geräte zur Auswahl. Namen gibt das System erst heraus, wenn das Mikrofon einmal erlaubt wurde. */
  async devices(): Promise<Geraete> {
    const context = this.context as AudioContext & { setSinkId?: unknown };
    const canPickSpeaker = typeof context.setSinkId === "function";
    if (!navigator.mediaDevices?.enumerateDevices) return { mics: [], speakers: [], canPickSpeaker };
    const all = await navigator.mediaDevices.enumerateDevices();
    const pick = (kind: MediaDeviceKind) =>
      all
        .filter((device) => device.kind === kind && device.deviceId && device.deviceId !== "default" && device.deviceId !== "communications")
        .map((device) => ({ id: device.deviceId, label: device.label }));
    return { mics: pick("audioinput"), speakers: canPickSpeaker ? pick("audiooutput") : [], canPickSpeaker };
  }

  stop(): void {
    if (this.stopped) return;
    this.stopped = true;
    this.micRun++;
    this.closeMic();
    this.codec?.close();
    this.codec = null;
    this.clock.reset();
    this.gate.reset();
    try {
      this.output.disconnect();
    } catch {
      /* schon getrennt */
    }
    void this.context.close().catch(() => undefined);
  }
}

/**
 * Klingelton und Freizeichen – kurze, leise Tonfolgen aus dem Oszillator (keine Datei, nichts Lautes).
 * `in`: zwei helle Töne im Wechsel, `out`: ruhiges Freizeichen.
 */
export class Klingel {
  private context: AudioContext | null = null;
  private timer: number | null = null;

  start(kind: "in" | "out"): void {
    this.stop();
    const Ctor = contextCtor();
    if (!Ctor) return;
    try {
      const context = new Ctor();
      this.context = context;
      void context.resume().catch(() => undefined);
      const round = () => {
        if (this.context !== context) return;
        const now = context.currentTime + 0.02;
        if (kind === "in") {
          tone(context, 784, now, 0.16, 0.09);
          tone(context, 988, now + 0.2, 0.16, 0.09);
          tone(context, 784, now + 0.4, 0.16, 0.09);
          tone(context, 988, now + 0.6, 0.22, 0.09);
        } else {
          tone(context, 440, now, 0.9, 0.045);
        }
      };
      round();
      this.timer = window.setInterval(round, kind === "in" ? 2400 : 3600);
    } catch (error) {
      console.warn("[Anruf] Klingelton nicht abspielbar:", error);
    }
  }

  stop(): void {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    const context = this.context;
    this.context = null;
    if (context) void context.close().catch(() => undefined);
  }
}

function tone(context: AudioContext, frequency: number, at: number, duration: number, volume: number): void {
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = "sine";
  oscillator.frequency.value = frequency;
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(volume, at + 0.015);
  gain.gain.setValueAtTime(volume, at + Math.max(0.02, duration - 0.04));
  gain.gain.linearRampToValueAtTime(0, at + duration);
  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.start(at);
  oscillator.stop(at + duration + 0.02);
}

/** Kurzer Abschlusston, wenn ein Anruf endet. */
export function endton(): void {
  const Ctor = contextCtor();
  if (!Ctor) return;
  try {
    const context = new Ctor();
    void context.resume().catch(() => undefined);
    const now = context.currentTime + 0.02;
    tone(context, 523, now, 0.12, 0.06);
    tone(context, 392, now + 0.14, 0.18, 0.06);
    window.setTimeout(() => void context.close().catch(() => undefined), 700);
  } catch {
    /* ohne Ton */
  }
}
