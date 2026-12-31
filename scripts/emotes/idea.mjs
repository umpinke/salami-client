/**
 * Geistesblitz: grübelt wie der Denker (Hand am Kinn, der andere Arm stützt den Ellbogen), der Fuß tippt, eine müde Birne flackert kurz auf und geht
 * wieder aus. Dann die Starre, ein Satz in die Luft mit gestrecktem Finger – die Birne geht an –, zweimal nachgetippt und „Genau so!“ nach vorn.
 */
import { dreh, winkel } from "./gelenk.mjs";
import { bewege } from "./guitar_solo.mjs";
import { achteck, bild, teil, um } from "./werkzeug.mjs";

// ------------------------------------------------------------------ Zeiten

const FLACKERN = 1.08, STARRE = 1.52, AN = 2.06, LANDET = 2.24, TIPP = [2.66, 2.96], ZEIGT = 3.42, AUS = 3.66, DAUER = 4.1;

// ------------------------------------------------------------------ Birne

const textures = {
  gewinde: bild({ a: "#dfe3ea", b: "#aeb5c1", c: "#868d9a", d: "#6d7380" }, ["abbcabbc", "dcddcdcd", "babacbab", "cdcddcdc", "abcbabbc"], { fit: true }),
  // Glühwendel und Schimmer auf dem Glas
  glas: bild({ a: "#ffdf7e", b: "#ffe9a0", c: "#fff4c8", d: "#fffdf0", o: "#ff9d2e" }, ["bccb", "cddc", "cddc", "bccb"], { fit: true }),
};
/** Kolben von oben nach unten: [Mitte y, Radius, Höhe]. */
const KOLBEN = [[-7.5, 1.5, 0.6], [-6.9, 2.3, 0.7], [-5.9, 2.9, 1.4], [-4.6, 3, 1.3], [-3.5, 2.6, 1], [-2.7, 2, 0.7], [-2.1, 1.5, 0.6]];
const HELL = ["#fff6cf", "#fff1b8", "#ffe99a", "#ffe287", "#ffd96f", "#ffcf5c", "#f7bf4b"], MATT = ["#b4bdca", "#a9b2c0", "#9ea8b7", "#949eae", "#8a94a4", "#808a9b", "#768092"];
const birne = (an) => [
  ...KOLBEN.flatMap(([y, r, h], i) => achteck((an ? HELL : MATT)[i], [0, y, 0], r, h, "y")),
  // Glanzlicht
  teil(an ? "#ffffff" : "#d3dae4", [um(0, 0, 0, 0.7, 1.7, 0.2)], { at: [-1.5, -5.5, -2.5], rot: [0, 28, 0] }),
  ...achteck("#aeb5c1", [0, -0.8, 0], 1.35, 2, "y", { texture: "gewinde" }), teil("#4c515c", [um(0, 0.45, 0, 1.3, 0.5, 1.3)]),
];
/** Strahlenkranz: einer von vorn, einer von der Seite zu sehen. */
const strahl = (i, rot, ab, lang) => teil(i % 2 ? "#ffc23d" : "#ffdf70", [um(0, -ab - lang / 2, 0, 0.55, lang, 0.55)], { at: [0, -5, 0], rot });
const strahlen = (ab, lang) => [...[0, 1, 2, 3, 4, 5, 6].map((i) => strahl(i, [0, 0, -120 + i * 40], ab, lang)), ...[-110, -60, 60, 110].map((w, i) => strahl(i, [w, 0, 0], ab, lang))];

// ------------------------------------------------------------------ Haltungen

const RUHE_R = [-6.1, 10.7, -1], RUHE_L = [6.1, 10.7, -1];
/** Die Hand bleibt am Kinn, wohin der Kopf auch schaut. */
const K_TIEF = [9, -17, -10], K_HOCH = [-14, 16, 9], kinn = (kopf, x, y = 1.7, z = -5.9) => dreh(winkel(kopf), [x, y, z]);
const KINN_ELLE = [-0.5, 1, -0.4], STUETZE = [0.6, 7.7, -5.6], STUETZE_ELLE = [1, 0.3, -0.5];
const HUEFTE = [6.3, 8.2, -1], HUEFTE_ELLE = [1, 0, 0.5];
const HOCH = [-8.7, -5.9, -2], HOCH_ELLE = [-1, 0.3, -0.3], KNICK = [-8.4, -3, -4.8], KNICK_TIEF = [-8.6, -0.6, -6.2], VORN = [-3.8, 0, -8.6];
/** Die Finger trommeln am Kinn, der Fuß tippt dazu. */
const TROMMEL = [0.5, 1.04], trommel = (t) => (t < TROMMEL[0] || t > TROMMEL[1] ? 0 : Math.sin(((t - TROMMEL[0]) / 0.18) * Math.PI) ** 2);

const STEHT = (t) => (t > 1.94 && t < LANDET - 0.02 ? 0.5 : 1.4);

const idea = {
  id: "idea", names: { en_us: "Bright idea", de_de: "Geistesblitz" }, duration: DAUER, icon: 2.52,
  textures,
  ...bewege({
    dauer: DAUER,
    ort: [[0, 0, 0], [0.12, -0.4, 0], [0.42, 1.3, 0.3], [1.02, 2.2, 0.3], [1.28, 0, 0.3], [STARRE, 0, 0], [1.82, 0, 0.8], [2.08, 0, -0.3], [LANDET, 0, 0], [2.54, 0.9, 0.2], [3.14, 0.9, 0.4], [ZEIGT, -0.3, -2.4], [3.66, -0.2, -2.1], [3.98, 0, 0]],
    hoehe: [[0, 12], [0.16, 11.2], [0.42, 11.95], [1, 11.95], [1.12, 11.6], [1.28, 12.05], [STARRE, 12.2], [1.82, 8.8, "in"], [1.94, 12.4, "hoch"], [2.11, 18.4, "fall"], [LANDET, 11.6, "out"], [LANDET + 0.1, 9.2], [2.52, 12.35], [TIPP[0], 11.9], [2.8, 12.35], [TIPP[1], 11.1], [3.14, 12.6], [ZEIGT, 11.2], [3.7, 11.6], [3.98, 12]],
    rumpf: [[0, 0, 0, 0], [0.12, 0, -3, 0], [0.42, 0, 10, -5], [1.02, 0, 10, -5], [1.28, 0, 0, 3], [STARRE, 0, 0, 0], [1.82, 10, 0, 0], [2.06, -8, 0, -4], [LANDET + 0.1, 6, -3, 0], [2.54, -1, -8, -7], [3.14, -1, -8, -7], [ZEIGT, 6, 12, 0], [3.66, 4, 10, 0], [4, 0, 0, 0]],
    taille: [[0, 0, 0, 0], [0.15, -4, 4, 0], [0.45, 9, 8, 9], [1.02, 10, 8, 9], [1.3, 2, -6, -6], [STARRE, -4, 0, 0], [1.82, 28, 6, 0], [2.06, -12, 0, 20], [LANDET + 0.1, 14, 0, 0], [2.54, -7, 2, 24], [TIPP[0], -1, 5, 9], [2.81, -7, 2, 24], [TIPP[1], 8, 8, 2], [3.14, -12, -6, 14], [ZEIGT, 15, 16, 0], [3.66, 10, 13, 0], [4.02, 0, 0, 0]],
    kopf: [[0, 0, 0, 0], [0.42, ...K_TIEF], [1, ...K_TIEF], [1.2, ...K_HOCH], [STARRE - 0.08, ...K_HOCH], [STARRE + 0.06, -3, 0, 0], [1.72, -6, 0, 0], [1.84, 10, 0, 0], [2.07, -16, -4, 8], [LANDET + 0.1, 4, 0, 0], [2.46, -18, -4, 10], [2.6, -8, 4, 9], [TIPP[0] + 0.03, 5, 6, 4], [2.82, -8, 4, 10], [TIPP[1] + 0.03, 12, 8, 2], [3.16, -8, 2, 6], [ZEIGT, -6, -22, 5], [3.66, -8, -18, 5], [4, 0, 0, 0]],
    rh: [
      [0, ...RUHE_R], [0.16, -7.4, 9.6, -2], [0.42, ...kinn(K_TIEF, -2.5)], [1.02, ...kinn(K_TIEF, -2.5)], [1.26, ...kinn(K_HOCH, -1.2, 2.6, -5.4)], [STARRE - 0.06, ...kinn(K_HOCH, -1.2, 2.6, -5.4)], [STARRE + 0.05, -2.2, 3.4, -7.4], [1.66, -2.4, 3.6, -7.4], [1.83, -5.4, 6.6, -5.6, "in"], [1.98, ...HOCH, "out"], [LANDET, ...HOCH], [LANDET + 0.12, ...KNICK], [2.52, ...HOCH],
      [TIPP[0], ...KNICK], [2.81, ...HOCH], [TIPP[1], ...KNICK_TIEF], [3.16, -8.6, -5.2, 2, "in"], [ZEIGT - 0.02, ...VORN, "out"], [ZEIGT + 0.1, -3.9, 1.2, -8.5], [3.7, -3.9, 0.7, -8.6], [4.04, ...RUHE_R],
    ],
    rhin: [[0, -0.4, 0.2, 1], [0.4, ...KINN_ELLE], [1.66, ...KINN_ELLE], [1.98, ...HOCH_ELLE], [3.16, ...HOCH_ELLE], [ZEIGT, -0.8, 0.8, 0], [4.04, -0.4, 0.2, 1]],
    lh: [[0, ...RUHE_L], [0.16, 7.4, 9.4, -2.4], [0.4, ...STUETZE], [1.54, ...STUETZE], [1.66, 1.4, 7.6, -5.8], [1.83, 6, 6.6, -5, "in"], [2.02, 11, 4.2, -1.4, "out"], [LANDET + 0.06, 10.6, 3, -3], [2.54, ...HUEFTE], [3.68, ...HUEFTE], [4.04, ...RUHE_L]],
    lhin: [[0, 0.4, 0.2, 1], [0.4, ...STUETZE_ELLE], [1.62, ...STUETZE_ELLE], [2.02, 0.8, 0.8, 0.4], [2.5, ...HUEFTE_ELLE], [3.7, ...HUEFTE_ELLE], [4.04, 0.4, 0.2, 1]],
    fr: [
      [0, -1.9, 0, 0], [0.2, -1.9, 0, 0], [0.31, -2.8, 1, -1], [0.42, -3.2, 0, -1.8], [1.9, -3.2, 0, -1.8], [1.97, -3.6, 1, -1], [2.1, -4.6, 5.6, 0.6], [LANDET, -3.8, 0, 0.4], [3.24, -3.8, 0, 0.4], [3.33, -3.2, 1.4, -2.4], [ZEIGT, -2.8, 0, -5], [3.68, -2.8, 0, -5], [3.82, -2.3, 1.4, -2.2], [3.96, -1.9, 0, 0],
    ],
    fl: [[0, 1.9, 0, 0], [1.9, 1.9, 0, 0], [1.97, 2.4, 1, 0.6], [2.1, 4.4, 10, 4.4], [LANDET, 3.2, 0, 0], [3.76, 3.2, 0, 0], [3.88, 2.5, 0.9, 0], [4, 1.9, 0, 0]],
    dazu: { rh: (t) => [0, 0.7 * trommel(t), -1.3 * trommel(t)], fr: (t) => [0, 2.4 * trommel(t), -0.6 * trommel(t)], kopf: (t) => [3 * trommel(t), 0, 0] },
    // am Boden müssen die Füße sitzen, in der Luft nicht so genau
    wichtig: { right_leg: STEHT, left_leg: STEHT },
    feder: { rh: [9, 0.8] },
  }),
  props: [
    ...[[FLACKERN, 0.05, true], [FLACKERN + 0.05, 0.05, false], [FLACKERN + 0.1, 0.05, true], [FLACKERN + 0.15, 0.27, false]].map(([from, lang, an]) => ({ on: "body", half: "lower", from, to: from + lang, at: [0, -12.4, 0], scale: 0.7, parts: birne(an) })),
    // geht mit einem Blitz an, der in zwei Schritten zur Ruhe kommt
    ...[[AN, AN + 0.05, 1.38, 4.4, 3], [AN + 0.05, AN + 0.11, 1.23, 4.5, 2.5], [AN + 0.11, AUS, 1.1, 4.6, 2]].map(([from, to, scale, ab, lang]) => ({ on: "body", half: "lower", from, to, at: [0, -12.8 - (scale - 1.1) * 2, 0], scale, parts: [...birne(true), ...strahlen(ab, lang)] })),
    { on: "body", half: "lower", from: AUS, to: AUS + 0.12, at: [0, -12.6, 0], scale: 0.8, parts: birne(false) },
  ],
  particles: [{ kind: "spark", from: AN, to: AN + 0.28, on: "body", at: [0, -18, 0], rate: 40, spread: 3 }],
  sounds: [...[0.09, 0.27, 0.45].map((d) => ({ t: TROMMEL[0] + d + 0.06, sound: "step" })), { t: FLACKERN, sound: "pop" }, { t: AN, sound: "chime" }, { t: LANDET, sound: "step" }, { t: AUS + 0.12, sound: "pop" }],
};

export default [idea];
