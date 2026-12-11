import { test } from "node:test";
import assert from "node:assert/strict";
import { IDLE, reduce, type CallEvent, type CallState, type Step } from "./call-machine.ts";

const PEER = { uuid: "069a79f444e94726a5befca90e38aaf5", name: "Notch" };
const ID = "0123456789abcdef";

function play(events: CallEvent[], start: CallState = IDLE): Step[] {
  const steps: Step[] = [];
  let state = start;
  for (const event of events) {
    const step = reduce(state, event);
    steps.push(step);
    state = step.state;
  }
  return steps;
}

const types = (step: Step) => step.effects.map((e) => e.type);
const last = (steps: Step[]) => steps[steps.length - 1];

test("Ausgehend: wählen, klingeln, verbunden – Mikrofon erst beim Verbinden", () => {
  const steps = play([
    { type: "dial", peer: PEER },
    { type: "socket_ready" },
    { type: "server_ringing", callId: ID, peer: PEER },
    { type: "server_connected", callId: ID, peer: PEER, now: 1000 },
  ]);
  assert.deepEqual(types(steps[0]), ["open_socket"]);
  assert.equal(steps[0].state.phase, "connecting");
  assert.deepEqual(steps[1].effects, [{ type: "send", message: { type: "call", to: PEER.uuid } }]);
  assert.equal(steps[2].state.phase, "outgoing");
  assert.equal(steps[2].state.callId, ID);
  assert.deepEqual(types(steps[2]), ["ring"]);
  for (const step of steps.slice(0, 3)) assert.ok(!types(step).includes("start_media"));
  assert.equal(steps[3].state.phase, "active");
  assert.equal(steps[3].state.connectedAt, 1000);
  assert.deepEqual(types(steps[3]), ["stop_ring", "start_media"]);
});

test("Eingehend: klingeln ohne Mikrofon, annehmen schickt answer", () => {
  const steps = play([
    { type: "incoming", callId: ID, peer: PEER },
    { type: "accept" },
    { type: "socket_ready" },
    { type: "signal_ended", callId: ID, reason: "answered" },
    { type: "server_connected", callId: ID, peer: PEER, now: 5 },
  ]);
  assert.equal(steps[0].state.phase, "incoming");
  assert.deepEqual(steps[0].effects, [{ type: "ring", kind: "in" }]);
  assert.deepEqual(types(steps[1]), ["stop_ring", "open_socket"]);
  assert.deepEqual(steps[2].effects, [{ type: "send", message: { type: "answer", callId: ID } }]);
  // die eigene Annahme kommt auch per SSE zurück – darf den Anruf nicht beenden
  assert.equal(steps[3].state.phase, "connecting");
  assert.equal(last(steps).state.phase, "active");
  for (const step of steps.slice(0, 4)) assert.ok(!types(step).includes("start_media"));
});

test("Ablehnen schickt decline und geht ohne Ende-Anzeige zurück", () => {
  const steps = play([{ type: "incoming", callId: ID, peer: PEER }, { type: "decline" }]);
  assert.deepEqual(steps[1].effects, [{ type: "stop_ring" }, { type: "decline", callId: ID }]);
  assert.equal(steps[1].state, IDLE);
});

test("Auflegen beim Klingeln = ablehnen", () => {
  const steps = play([{ type: "incoming", callId: ID, peer: PEER }, { type: "hangup" }]);
  assert.ok(types(steps[1]).includes("decline"));
});

test("Woanders angenommen: still weg; Zeit abgelaufen: als verpasst zeigen", () => {
  const answered = play([{ type: "incoming", callId: ID, peer: PEER }, { type: "signal_ended", callId: ID, reason: "answered" }]);
  assert.equal(last(answered).state, IDLE);
  const timeout = play([{ type: "incoming", callId: ID, peer: PEER }, { type: "signal_ended", callId: ID, reason: "timeout" }]);
  assert.equal(last(timeout).state.phase, "ended");
  assert.equal(last(timeout).state.reason, "timeout");
  assert.ok(!types(last(timeout)).includes("end_tone"));
});

test("Ende-Signal eines anderen Anrufs wird ignoriert", () => {
  const steps = play([{ type: "incoming", callId: ID, peer: PEER }, { type: "signal_ended", callId: "ffffffffffffffff", reason: "timeout" }]);
  assert.equal(last(steps).state.phase, "incoming");
});

test("Zweiter Anruf während eines Anrufs wird nicht angenommen", () => {
  const active = play([
    { type: "dial", peer: PEER },
    { type: "server_connected", callId: ID, peer: PEER, now: 1 },
  ]);
  const step = reduce(last(active).state, { type: "incoming", callId: "ffffffffffffffff", peer: PEER });
  assert.equal(step.state.phase, "active");
  assert.deepEqual(step.effects, []);
});

test("Server beendet: alles zu, Grund wird gezeigt, dann idle", () => {
  const steps = play([
    { type: "dial", peer: PEER },
    { type: "server_ended", reason: "busy" },
    { type: "dismiss" },
  ]);
  assert.equal(steps[1].state.phase, "ended");
  assert.equal(steps[1].state.reason, "busy");
  assert.deepEqual(types(steps[1]), ["stop_ring", "stop_media", "close_socket", "end_tone"]);
  assert.equal(steps[2].state, IDLE);
});

test("Verbindung bricht: im Gespräch peer_lost, vorher connection", () => {
  const during = play([
    { type: "dial", peer: PEER },
    { type: "server_connected", callId: ID, peer: PEER, now: 1 },
    { type: "socket_closed" },
  ]);
  assert.equal(last(during).state.reason, "peer_lost");
  const before = play([{ type: "dial", peer: PEER }, { type: "socket_closed" }]);
  assert.equal(last(before).state.reason, "connection");
  const failed = play([{ type: "dial", peer: PEER }, { type: "failed" }]);
  assert.equal(last(failed).state.reason, "connection");
});

test("Auflegen im Gespräch schickt hangup und schließt alles", () => {
  const steps = play([
    { type: "dial", peer: PEER },
    { type: "server_connected", callId: ID, peer: PEER, now: 1 },
    { type: "hangup" },
  ]);
  assert.deepEqual(last(steps).effects[0], { type: "send", message: { type: "hangup" } });
  assert.ok(types(last(steps)).includes("stop_media"));
  assert.ok(types(last(steps)).includes("close_socket"));
  assert.equal(last(steps).state, IDLE);
});

test("Stumm und Kamera nur im Gespräch, Nachricht an den anderen", () => {
  assert.deepEqual(reduce(IDLE, { type: "set_muted", on: true }).effects, []);
  const active = last(play([{ type: "dial", peer: PEER }, { type: "server_connected", callId: ID, peer: PEER, now: 1 }])).state;
  const muted = reduce(active, { type: "set_muted", on: true });
  assert.equal(muted.state.muted, true);
  assert.deepEqual(muted.effects, [{ type: "send", message: { type: "mute", on: true } }]);
  assert.deepEqual(reduce(muted.state, { type: "set_muted", on: true }).effects, []);
  const cam = reduce(active, { type: "set_cam", on: true });
  assert.deepEqual(cam.effects, [{ type: "send", message: { type: "cam", on: true } }]);
  const peer = reduce(cam.state, { type: "peer_cam", on: true });
  assert.equal(peer.state.peerCam, true);
  assert.equal(reduce(peer.state, { type: "peer_mute", on: true }).state.peerMuted, true);
});

test("Annehmen ohne callId endet statt falsch zu antworten", () => {
  const broken: CallState = { ...IDLE, phase: "connecting", direction: "in", peer: PEER, callId: null };
  assert.equal(reduce(broken, { type: "socket_ready" }).state.reason, "connection");
});

test("Wählen während eines Anrufs wird ignoriert, nach dem Ende geht es", () => {
  const active = last(play([{ type: "dial", peer: PEER }, { type: "server_connected", callId: ID, peer: PEER, now: 1 }])).state;
  assert.equal(reduce(active, { type: "dial", peer: PEER }).state, active);
  const ended = reduce(active, { type: "server_ended", reason: "hangup" }).state;
  assert.equal(reduce(ended, { type: "dial", peer: PEER }).state.phase, "connecting");
});

test("Ton startet nicht: auflegen statt stummer Leitung", () => {
  const steps = play([
    { type: "dial", peer: PEER },
    { type: "socket_ready" },
    { type: "server_connected", callId: ID, peer: PEER, now: 1000 },
    { type: "media_failed" },
  ]);
  const failed = last(steps);
  assert.equal(failed.state.phase, "ended");
  assert.equal(failed.state.reason, "audio");
  assert.deepEqual(failed.effects[0], { type: "send", message: { type: "hangup" } });
  assert.ok(types(failed).includes("stop_media"));
  assert.ok(types(failed).indexOf("send") < types(failed).indexOf("close_socket"));
  // außerhalb eines Gesprächs ohne Wirkung
  assert.deepEqual(reduce(IDLE, { type: "media_failed" }).effects, []);
});
