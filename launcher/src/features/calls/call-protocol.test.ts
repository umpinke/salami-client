import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MAX_FRAME_BYTES,
  MAX_TEXT_BYTES,
  REST_POSE,
  clampPose,
  decodeAudioFrame,
  encodeAudioFrame,
  parseCallSignal,
  parseServerMessage,
  poseFromPointer,
  poseMessage,
  seqDelta,
} from "./call-protocol.ts";

test("Ton-Frame: 1, Sequenznummer Big Endian, Opus-Paket", () => {
  const frame = encodeAudioFrame(0x1234, Uint8Array.of(9, 8, 7));
  assert.deepEqual([...frame!], [1, 0x12, 0x34, 9, 8, 7]);
  const back = decodeAudioFrame(frame!.buffer);
  assert.equal(back?.seq, 0x1234);
  assert.deepEqual([...back!.packet], [9, 8, 7]);
});

test("Ton-Frame: Sequenznummer läuft über", () => {
  const frame = encodeAudioFrame(0xffff, Uint8Array.of(1));
  assert.equal(decodeAudioFrame(frame!)?.seq, 0xffff);
  assert.equal(seqDelta(0, 0xffff), 1);
  assert.equal(seqDelta(0xffff, 0), -1);
  assert.equal(seqDelta(5, 3), 2);
});

test("Ton-Frame: leere, zu große und fremde Frames werden abgelehnt", () => {
  assert.equal(encodeAudioFrame(1, new Uint8Array(0)), null);
  assert.equal(encodeAudioFrame(1, new Uint8Array(MAX_FRAME_BYTES - 2)), null);
  assert.ok(encodeAudioFrame(1, new Uint8Array(MAX_FRAME_BYTES - 3)));
  assert.equal(decodeAudioFrame(Uint8Array.of(1, 0, 0)), null);
  assert.equal(decodeAudioFrame(Uint8Array.of(2, 0, 0, 5)), null);
  assert.equal(decodeAudioFrame(new Uint8Array(MAX_FRAME_BYTES + 1).fill(1)), null);
});

test("Haltung: Werte vom Netz werden begrenzt, Unbrauchbares wird Ruhehaltung", () => {
  const pose = clampPose({ yaw: 400, pitch: -1e9, body: -90, swing: 3, sneak: "ja", walk: -1, level: NaN, emote: "<script>" });
  assert.deepEqual(pose, { yaw: 90, pitch: -90, body: 270, swing: 1, sneak: false, walk: 0, level: 0, emote: null });
  assert.deepEqual(clampPose(null), REST_POSE);
  assert.deepEqual(clampPose("kaputt"), REST_POSE);
  assert.deepEqual(clampPose([1, 2]), REST_POSE);
  assert.equal(clampPose({ body: 725 }).body, 5);
  assert.equal(clampPose({ yaw: Infinity }).yaw, 0);
  assert.equal(clampPose({ emote: "wave" }).emote, "wave");
  assert.equal(clampPose({ emote: "x".repeat(49) }).emote, null);
  assert.equal(clampPose({ sneak: true }).sneak, true);
});

test("Haltung: gesendete Nachricht ist begrenzt und klein", () => {
  const text = poseMessage({ yaw: 123.456, pitch: 12.34, body: 359.99, level: 0.555, emote: "a".repeat(48) });
  assert.ok(new TextEncoder().encode(text).length <= MAX_TEXT_BYTES);
  const parsed = JSON.parse(text);
  assert.equal(parsed.type, "pose");
  assert.equal(parsed.yaw, 90);
  assert.equal(parsed.pitch, 12.3);
  assert.equal(parsed.level, 0.56);
});

test("Kopf folgt der Maus, Pegel kommt mit", () => {
  const right = poseFromPointer(1, 0, 0.5);
  assert.ok(right.yaw < 0);
  assert.equal(right.level, 0.5);
  const far = poseFromPointer(50, -50, 7);
  assert.ok(Math.abs(far.yaw) <= 90 && Math.abs(far.pitch) <= 90);
  assert.equal(far.level, 1);
});

test("Server-Nachrichten: bekannte werden gelesen, alles andere ignoriert", () => {
  assert.deepEqual(parseServerMessage('{"type":"ready","uuid":"x","name":"y"}'), { type: "ready" });
  assert.deepEqual(
    parseServerMessage('{"type":"state","state":"ringing","callId":"0123456789abcdef","peer":{"uuid":"069a79f444e94726a5befca90e38aaf5","name":"Notch"}}'),
    { type: "state", state: "ringing", callId: "0123456789abcdef", peer: { uuid: "069a79f444e94726a5befca90e38aaf5", name: "Notch" } },
  );
  assert.deepEqual(parseServerMessage('{"type":"state","state":"ended","reason":"busy"}'), { type: "state", state: "ended", reason: "busy" });
  assert.deepEqual(parseServerMessage('{"type":"state","state":"ended","reason":"irgendwas"}'), { type: "state", state: "ended", reason: "unknown" });
  assert.deepEqual(parseServerMessage('{"type":"state","state":"connected","callId":"../x","peer":{"uuid":"bad","name":"<b>"}}'), {
    type: "state",
    state: "connected",
    callId: null,
    peer: null,
  });
  assert.deepEqual(parseServerMessage('{"type":"cam","on":"yes"}'), { type: "cam", on: false });
  assert.deepEqual(parseServerMessage('{"type":"mute","on":true}'), { type: "mute", on: true });
  assert.equal(parseServerMessage('{"type":"pose","yaw":200}')?.type, "pose");
  assert.equal(parseServerMessage('{"type":"neu"}'), null);
  assert.equal(parseServerMessage("kein json"), null);
  assert.equal(parseServerMessage("[]"), null);
  assert.equal(parseServerMessage("null"), null);
  assert.equal(parseServerMessage('{"type":"state","state":"weird"}'), null);
  assert.equal(parseServerMessage("x".repeat(5000)), null);
});

test("Peer-Name in unerwarteter Form wird zu ?", () => {
  const message = parseServerMessage('{"type":"state","state":"ringing","callId":"0123456789abcdef","peer":{"uuid":"069a79f4-44e9-4726-a5be-fca90e38aaf5","name":"<img>"}}');
  assert.ok(message && message.type === "state" && message.state === "ringing");
  assert.equal((message as { peer: { name: string } | null }).peer?.name, "?");
});

test("SSE-Anrufereignisse", () => {
  assert.deepEqual(parseCallSignal({ type: "call", state: "ringing", callId: "0123456789abcdef", from: "069a79f444e94726a5befca90e38aaf5", name: "Notch" }), {
    state: "ringing",
    callId: "0123456789abcdef",
    peer: { uuid: "069a79f444e94726a5befca90e38aaf5", name: "Notch" },
  });
  assert.deepEqual(parseCallSignal({ type: "call", state: "ended", callId: "0123456789abcdef", reason: "answered" }), {
    state: "ended",
    callId: "0123456789abcdef",
    reason: "answered",
  });
  assert.equal(parseCallSignal({ type: "call", state: "ringing", callId: "0123456789abcdef", from: "nope" }), null);
  assert.equal(parseCallSignal({ type: "call", state: "ringing", callId: "XYZ", from: "069a79f444e94726a5befca90e38aaf5" }), null);
  assert.equal(parseCallSignal({ type: "message" }), null);
  assert.equal(parseCallSignal(null), null);
  assert.equal(parseCallSignal("call"), null);
});
