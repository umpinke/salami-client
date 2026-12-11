/**
 * Anrufe unter Freunden – Drahtformat nach `docs/CALLS.md`: Ton-Frames, Haltung der Figur („Kamera“)
 * und die Nachrichten des Servers. Reine Funktionen ohne Browser-Abhängigkeit (Tests: call-protocol.test.ts).
 *
 * Alles, was vom Netz kommt, wird hier begrenzt; kaputte Daten ergeben `null` oder die Ruhehaltung,
 * nie einen Fehler.
 */

/** Byte 0 eines Ton-Frames. */
export const FRAME_AUDIO = 1;
/** Größter Binär-Frame, den der Server durchlässt. */
export const MAX_FRAME_BYTES = 1500;
/** Größter Text-Frame. */
export const MAX_TEXT_BYTES = 512;
/** Haltung höchstens so oft pro Sekunde (Vertrag: 15; etwas darunter lässt Luft für cam/mute). */
export const POSE_PER_SECOND = 12;

export interface AudioFrame {
  seq: number;
  packet: Uint8Array;
}

/** Ton-Frame: `1`, Sequenznummer (uint16, Big Endian), Opus-Paket. `null`, wenn das Paket leer oder zu groß ist. */
export function encodeAudioFrame(seq: number, packet: Uint8Array): Uint8Array | null {
  if (packet.length === 0 || packet.length + 3 > MAX_FRAME_BYTES) return null;
  const frame = new Uint8Array(packet.length + 3);
  frame[0] = FRAME_AUDIO;
  frame[1] = (seq >>> 8) & 0xff;
  frame[2] = seq & 0xff;
  frame.set(packet, 3);
  return frame;
}

export function decodeAudioFrame(data: ArrayBuffer | Uint8Array): AudioFrame | null {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  if (bytes.length < 4 || bytes.length > MAX_FRAME_BYTES || bytes[0] !== FRAME_AUDIO) return null;
  return { seq: (bytes[1] << 8) | bytes[2], packet: bytes.subarray(3) };
}

/** Abstand zweier Sequenznummern mit Überlauf: > 0 heißt, `seq` ist neuer als `last`. */
export function seqDelta(seq: number, last: number): number {
  const delta = (seq - last) & 0xffff;
  return delta >= 0x8000 ? delta - 0x10000 : delta;
}

/** Haltung der Figur. Winkel in Grad. */
export interface Pose {
  /** Kopf links/rechts relativ zum Körper, −90…90 (positiv: die Figur dreht den Kopf nach rechts). */
  yaw: number;
  /** Kopf hoch/runter, −90…90 (positiv: nach unten). */
  pitch: number;
  /** Körperdrehung 0…360. */
  body: number;
  /** Schlagfortschritt 0…1. */
  swing: number;
  sneak: boolean;
  walk: number;
  /** Sprechlautstärke 0…1. */
  level: number;
  emote: string | null;
}

export const REST_POSE: Readonly<Pose> = Object.freeze({
  yaw: 0,
  pitch: 0,
  body: 0,
  swing: 0,
  sneak: false,
  walk: 0,
  level: 0,
  emote: null,
});

const EMOTE_ID = /^[a-z0-9_.:-]{1,48}$/;

function range(value: unknown, min: number, max: number, fallback = 0): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function wrap360(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  const wrapped = value % 360;
  return wrapped < 0 ? wrapped + 360 : wrapped;
}

/** Begrenzt eine Haltung vom Netz; alles Fehlende oder Unbrauchbare wird zur Ruhehaltung. */
export function clampPose(raw: unknown): Pose {
  const p = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    yaw: range(p.yaw, -90, 90),
    pitch: range(p.pitch, -90, 90),
    body: wrap360(p.body),
    swing: range(p.swing, 0, 1),
    sneak: p.sneak === true,
    walk: range(p.walk, 0, 1),
    level: range(p.level, 0, 1),
    emote: typeof p.emote === "string" && EMOTE_ID.test(p.emote) ? p.emote : null,
  };
}

const round = (value: number, digits: number) => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

/** `pose`-Nachricht der eigenen Figur (begrenzt und gerundet, weit unter 512 Byte). */
export function poseMessage(pose: Partial<Pose>): string {
  const p = clampPose(pose);
  return JSON.stringify({
    type: "pose",
    yaw: round(p.yaw, 1),
    pitch: round(p.pitch, 1),
    body: round(p.body, 1),
    swing: round(p.swing, 2),
    sneak: p.sneak,
    walk: round(p.walk, 2),
    level: round(p.level, 2),
    emote: p.emote,
  });
}

/** Kopf folgt der Maus: Zeiger relativ zur Fenstermitte (−1…1) → Kopfhaltung. Die Figur schaut dem Zeiger nach. */
export function poseFromPointer(x: number, y: number, level: number): Pose {
  return clampPose({
    // Die Figur steht dem Betrachter gegenüber: Zeiger rechts = Kopf nach links (aus Sicht der Figur).
    yaw: -range(x, -1, 1) * 55,
    pitch: range(y, -1, 1) * 35,
    level,
  });
}

export interface CallPeer {
  uuid: string;
  name: string;
}

export type EndReason =
  | "not_friends"
  | "offline"
  | "unavailable"
  | "busy"
  | "self"
  | "rate"
  | "declined"
  | "hangup"
  | "timeout"
  | "canceled"
  | "peer_lost"
  | "removed"
  | "limit"
  | "answered"
  /** nur lokal: Verbindung zum Server kam nicht zustande oder brach ab */
  | "connection"
  /** nur lokal: Ton ließ sich nicht starten (Codec/Audio fehlt) – aufgelegt wie im Mod */
  | "audio"
  /** nur lokal: unbekannter Grund vom Server */
  | "unknown";

const END_REASONS: readonly string[] = [
  "not_friends",
  "offline",
  "unavailable",
  "busy",
  "self",
  "rate",
  "declined",
  "hangup",
  "timeout",
  "canceled",
  "peer_lost",
  "removed",
  "limit",
  "answered",
];

export const endReason = (raw: unknown): EndReason =>
  typeof raw === "string" && END_REASONS.includes(raw) ? (raw as EndReason) : "unknown";

const CALL_ID = /^[0-9a-f]{16}$/;
const UUID = /^[0-9a-fA-F-]{32,36}$/;
const NAME = /^[A-Za-z0-9_]{1,16}$/;

export const isCallId = (raw: unknown): raw is string => typeof raw === "string" && CALL_ID.test(raw);

/** Spieler aus einer Server-Nachricht; Name und UUID nur in der erwarteten Form. */
export function parsePeer(uuid: unknown, name: unknown): CallPeer | null {
  if (typeof uuid !== "string" || !UUID.test(uuid)) return null;
  return { uuid, name: typeof name === "string" && NAME.test(name) ? name : "?" };
}

export type ServerMessage =
  | { type: "ready" }
  | { type: "state"; state: "ringing" | "connected"; callId: string | null; peer: CallPeer | null }
  | { type: "state"; state: "ended"; reason: EndReason }
  | { type: "cam"; on: boolean }
  | { type: "mute"; on: boolean }
  | { type: "pose"; pose: Pose };

/** Text-Frame des Anruf-WebSockets. Unbekannte oder kaputte Nachrichten → `null` (werden ignoriert). */
export function parseServerMessage(text: string): ServerMessage | null {
  if (typeof text !== "string" || text.length > 4096) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const m = raw as Record<string, unknown>;
  switch (m.type) {
    case "ready":
      return { type: "ready" };
    case "state": {
      if (m.state === "ended") return { type: "state", state: "ended", reason: endReason(m.reason) };
      if (m.state !== "ringing" && m.state !== "connected") return null;
      const peer = m.peer && typeof m.peer === "object" ? (m.peer as Record<string, unknown>) : {};
      return { type: "state", state: m.state, callId: isCallId(m.callId) ? m.callId : null, peer: parsePeer(peer.uuid, peer.name) };
    }
    case "cam":
    case "mute":
      return { type: m.type, on: m.on === true };
    case "pose":
      return { type: "pose", pose: clampPose(m) };
    default:
      return null;
  }
}

/** Anruf-Ereignis der Live-Verbindung (SSE, über das Backend). */
export type CallSignal =
  | { state: "ringing"; callId: string; peer: CallPeer }
  | { state: "ended"; callId: string; reason: EndReason };

export function parseCallSignal(raw: unknown): CallSignal | null {
  if (!raw || typeof raw !== "object") return null;
  const e = raw as Record<string, unknown>;
  if (e.type !== "call" || !isCallId(e.callId)) return null;
  if (e.state === "ringing") {
    const peer = parsePeer(e.from, e.name);
    return peer ? { state: "ringing", callId: e.callId, peer } : null;
  }
  if (e.state === "ended") return { state: "ended", callId: e.callId, reason: endReason(e.reason) };
  return null;
}
