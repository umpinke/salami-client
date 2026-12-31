/** Jubeln: tief in die Knie, Sprung mit Armschwung ins V, nach der Landung ziehen beide Fäuste zweimal nach unten („Ja! Ja!“), dann eine Faust in die Luft. */
import { figur } from "./werkzeug.mjs";

const AB = 0.44, OBEN = 0.76, AUF = 1.06;
/**
 * Rechter Arm: [Zeit, Drehung x, y, z, Ellbogen, Kurve]. Geht unverändert als Spur ins Emote (ohne Feder,
 * das Nachfedern steht als eigener Schlüssel da): So sitzt jeder Zug genau, durchs Werkzeug wäre die Spur nur auf 4 Grad genau.
 * Ausholen, Schwung ins V, erster Zug, Fäuste vor die Brust, zweiter Zug.
 */
const ARM = [
  [0, 0, 0, 4, 6], [0.275, 62, 0, 14, 34, "in"], [0.45, -20, 0, 8, 40, "linear"], [0.55, -140, 0, -20, 22, "out"], [0.725, -178, 0, -48, 8], [0.85, -172, 0, -42, 14], [0.975, -166, 0, -46, 20],
  [1.175, 46, 0, 34, 118], [1.25, 40, 0, 31, 112], [1.325, -36, 0, 22, 124], [1.45, 48, 0, 35, 118], [1.525, 42, 0, 31, 110],
];
/** Nur rechts: Faust in die Luft, bei der Landung kurz herunter und noch einmal hoch, außen herum zurück. */
const RECHTS = [
  ...ARM, [1.6, 44, 0, 30, 106, "in"], [1.675, -60, 32, 5, 70, "linear"], [1.8, -178, 0, -45, 6], [1.875, -173, 0, -39, 10], [2.025, -128, 14, -10, 66, "in"], [2.125, -181, 0, -47, 5], [2.25, -173, 0, -40, 10],
  [2.4, -75, 40, 8, 34, "linear"], [2.5, 2, 8, 7, 18, "out"], [2.675, 0, 0, 4, 6],
];
/** Links bleibt die Faust an der Seite und zieht beim zweiten Hochreißen noch einmal nach. */
const LINKS = [...ARM, [1.8, 36, 0, 27, 108], [2.025, 26, 0, 24, 112], [2.125, 46, 0, 32, 110], [2.275, 36, 0, 27, 100], [2.625, 0, 0, 4, 6]];
/** Spur im Format des Katalogs; `s` = 1 rechts, −1 links gespiegelt. */
const spur = (keys, s) => ({ keys: keys.map(([t, x, y, z, bend, curve]) => ({ t, rot: [x, s * y || 0, s * z], bend, ...(curve ? { curve } : {}) })) });
const bewegung = figur({
  dauer: 2.8,
  // Hüfte ohne Feder und auf denselben Zeiten wie `tief`: so stehen die Füße ruhig
  rumpf: [
    [0, 0, null, 0, 0, 0, 0], [0.28, 0, null, 0.5, 8, 0, 0, "in"], [AB, 0, null, 0, 1, 0, 0], [OBEN, 0, null, 0, -8, 0, 0], [AUF, 0, null, 0, 2, 0, 0, "out"], [1.2, 0, null, 0.4, 6, 0, 0], [1.31, 0, null, 0.2, 2, 0, 0, "in"],
    [1.45, 0, null, 0.4, 6, 0, 0], [1.54, 0, null, 0.4, 6, 0, 0], [1.79, 0.6, null, 0, -4, -8, -4], [2.04, 1, null, 0, -3, -7, -5], [2.2, 0.8, null, 0, -2, -5, -4], [2.7, 0, null, 0, 0, 0, 0],
  ],
  hoehe: [[0, null], [0.28, null, "in"], [AB, 0.6, "hoch"], [OBEN, 15, "fall"], [AUF, null], [1.6, null, "in"], [1.66, 0.5, "hoch"], [1.79, 4, "fall"], [1.92, null]],
  tief: [[0, 0], [0.28, 4.8], [AB, 0.3], [AUF, 1.2, "out"], [1.2, 4.4], [1.31, 1.8, "in"], [1.45, 4.6], [1.54, 4.3], [1.68, 0.4], [1.92, 0.6, "out"], [2.04, 1.9], [2.2, 0.5], [2.7, 0]],
  hr: [[0, 0], [AB, 0, "hoch"], [OBEN, 18, "fall"], [AUF, 0], [1.64, 0, "hoch"], [1.79, 6, "fall"], [1.92, 0]],
  hl: [[0, 0], [AB, 0, "hoch"], [OBEN, 20.5, "fall"], [AUF, 0], [1.64, 0, "hoch"], [1.79, 4.6, "fall"], [1.92, 0]],
  fr: [[0, 0, 0], [AB, 0, 0], [OBEN, -3.6, 3], [1.02, -2.4, 1], [1.64, -2.4, 1], [1.88, 0, 0]],
  fl: [[0, 0, 0], [AB, 0, 0], [OBEN, 3.6, 4.5], [1.02, 2.4, -1], [1.64, 2.4, -1], [1.88, 0, 0]],
  taille: [
    [0, 0, 0, 0], [0.28, 34, 0, 0, "in"], [0.5, -6, 0, 0], [OBEN, -14, 0, 0], [1, 0, 0, 0], [1.17, 20, 0, 0], [1.3, -4, 0, 0, "in"], [1.45, 21, 0, 0], [1.56, 17, 4, -3], [1.78, -9, -12, 11], [2.15, -5, -10, 10], [2.42, 7, -2, 0], [2.75, 0, 0, 0],
  ],
  kopf: [[0, 0, 0, 0], [0.28, -28, 0, 0], [0.5, -10, 0, 0], [OBEN, -8, 0, 0], [1, 6, 0, 0], [1.19, 4, 0, 0], [1.32, -12, 0, 0], [1.47, 4, 0, 0], [1.6, -4, 0, 0], [1.82, -11, 8, 5], [2.15, -9, 6, 5], [2.42, 8, 2, 0], [2.75, 0, 0, 0]],
  feder: { rumpf: false, taille: [7, 0.7] },
});
const cheer = {
  id: "cheer", names: { en_us: "Cheer", de_de: "Jubeln" }, duration: 2.8, icon: 0.76,
  ...bewegung, tracks: { ...bewegung.tracks, right_arm: spur(RECHTS, 1), left_arm: spur(LINKS, -1) },
  particles: [
    { kind: "spark", from: 0.6, to: 0.9, on: "right_arm", at: [-1, 10, 0], rate: 30, spread: 5 },
    { kind: "spark", from: 0.6, to: 0.9, on: "left_arm", at: [1, 10, 0], rate: 30, spread: 5 },
    { kind: "spark", from: 1.76, to: 1.95, on: "right_arm", at: [-1, 10, 0], rate: 30, spread: 5 },
  ],
  sounds: [{ t: 0.44, sound: "whoosh" }, { t: 1.06, sound: "step" }, { t: 1.92, sound: "step" }],
};
export default [cheer];
