/**
 * Haltung („Kamera“ der Anrufe) → Gelenkwinkel der skinview3d-Figur. Rein, ohne three.js
 * (Tests: call-pose.test.ts); `CallFigure.tsx` setzt die Werte in jedem Bild.
 *
 * Die Figur steht dem Betrachter gegenüber. Die Körperdrehung `body` ist im Spiel eine Weltrichtung –
 * für die Kamera zählt nur, wie sich der Körper bewegt; die Figur schaut deshalb immer nach vorn
 * und dreht sich nur leicht mit, wenn sich `body` ändert (gedämpft in `CallFigure`).
 */
import { clampPose, type Pose } from "./call-protocol.ts";

const RAD = Math.PI / 180;

export interface Joints {
  headX: number;
  headY: number;
  bodyX: number;
  rightArmX: number;
  rightArmZ: number;
  leftArmX: number;
  rightLegX: number;
  leftLegX: number;
  /** Absenken der ganzen Figur beim Schleichen (in Figur-Einheiten, 1 = ein Pixel). */
  dropY: number;
  /** leichtes Nicken beim Sprechen */
  speakNod: number;
}

/**
 * @param raw Haltung (wird hier noch einmal begrenzt – die Funktion stürzt bei keinem Wert ab)
 * @param time Sekunden, für Gehen und Sprechen
 */
export function poseJoints(raw: Partial<Pose> | null | undefined, time: number): Joints {
  const pose = clampPose(raw);
  const t = Number.isFinite(time) ? time : 0;
  const walk = pose.walk;
  const stride = Math.sin(t * 9) * 0.9 * walk;
  // Schlag: Arm schnell nach vorn-oben und zurück (wie im Spiel, vereinfacht)
  const swing = Math.sin(pose.swing * Math.PI);
  const speakNod = pose.level > 0.05 ? Math.sin(t * 18) * 0.05 * pose.level : 0;
  const sneak = pose.sneak ? 1 : 0;
  return {
    // Kopf: positive yaw = nach rechts (aus Sicht der Figur) = negative Drehung um die Hochachse
    headY: -pose.yaw * RAD,
    headX: pose.pitch * RAD + speakNod,
    bodyX: sneak * 0.5,
    rightArmX: -stride - swing * 1.6 + sneak * 0.4,
    rightArmZ: swing * 0.25,
    leftArmX: stride + sneak * 0.4,
    rightLegX: stride,
    leftLegX: -stride,
    dropY: sneak * -1.5,
    speakNod,
  };
}
