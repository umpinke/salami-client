import { test } from "node:test";
import assert from "node:assert/strict";
import { poseJoints } from "./call-pose.ts";

test("Ruhehaltung: alles gerade", () => {
  const j = poseJoints({}, 0);
  for (const value of Object.values(j)) assert.equal(Math.abs(value), 0);
});

test("Kopfwinkel aus der Haltung, begrenzt", () => {
  const j = poseJoints({ yaw: 90, pitch: -45 }, 0);
  assert.ok(Math.abs(j.headY + Math.PI / 2) < 1e-9);
  assert.ok(Math.abs(j.headX + Math.PI / 4) < 1e-9);
  const wild = poseJoints({ yaw: 1e9, pitch: -1e9 } as never, 0);
  assert.ok(Math.abs(wild.headY) <= Math.PI / 2 + 1e-9);
  assert.ok(Math.abs(wild.headX) <= Math.PI / 2 + 1e-9);
});

test("Kaputte Werte ergeben endliche Winkel", () => {
  const j = poseJoints({ yaw: NaN, walk: "x", swing: Infinity, level: -3 } as never, NaN);
  for (const value of Object.values(j)) assert.ok(Number.isFinite(value));
  assert.deepEqual(poseJoints(null, 1), poseJoints({}, 1));
});

test("Schleichen senkt und neigt, Schlag hebt den rechten Arm", () => {
  const sneak = poseJoints({ sneak: true }, 0);
  assert.ok(sneak.bodyX > 0 && sneak.dropY < 0);
  const hit = poseJoints({ swing: 0.5 }, 0);
  assert.ok(hit.rightArmX < -1);
});
