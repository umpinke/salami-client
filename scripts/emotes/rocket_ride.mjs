/**
 * Raketenritt: Sprung, unter den Beinen zündet eine Salami-Rakete ins Bild und fängt die Figur federnd auf. Knie an die Rakete, Hände an den Lenker –
 * der Schub reißt den Oberkörper nach hinten, bis die Arme lang sind, dann duckt sie sich dagegen an. Zwei Kurven, ein Arm hoch wie beim Rodeo,
 * ein ganzer Looping, dann geht die Flamme aus: Die Rakete qualmt, rüttelt, die Figur schaut nach unten – und sie zerplatzt als Feuerwerk. Landung in
 * der Hocke, eine Hand hoch: Aus dem Feuerwerk fällt eine Salamischeibe genau hinein. Die wird gegessen.
 */
import { dreh, um as quer, winkel } from "./gelenk.mjs";
import { federt, flug, lies } from "./jetpack.mjs";
import { achteck, bild, teil, um } from "./werkzeug.mjs";

// ------------------------------------------------------------------ Zeiten

/** Absprung, Rakete da, Aufsitzen, Zündschnur, Schub, geduckt, Rechtskurve, Linkskurve, Rodeo, Looping von – bis, Knall, Landung, Scheibe gefangen, abgebissen. */
const AB = 0.36, DA = 0.52, SITZT = 0.74, FUNKE = 1.0, SCHUB = 1.34, DUCK = 1.86, KURVE1 = 2.14, KURVE2 = 2.6, RODEO = 3.02, LOOP = 3.46, RUND = 4.36, KNALL = 4.74, LANDET = 5.3, FANG = 5.86, BISS = 6.42, DAUER = 6.9;

// ------------------------------------------------------------------ Rakete

/** Mitte der Rakete unter der Figur, Spitze nach vorn (z−). Lenker im Raum der Hüfte; tief genug, dass die Arme beim Ducken nicht spitz einknicken. */
const HOCH = 15.6, LENKER = [5.6, 9.2, -6.3];
const textures = {
  wurst: bild({ a: "#a02830", b: "#8c1f28", c: "#b5363d", f: "#f3d9cb", g: "#e2b8a6" }, ["abafacab", "acaagbaa", "baacaaaf", "fgaabaca", "aabaafga", "cabgaaab"], { texel: 0.85 }),
  kaese: bild({ a: "#f0a23c", b: "#ffc870", c: "#d98a28" }, ["abaa", "aaca", "baab", "acaa"], { texel: 0.8 }),
  spitze: bild({ a: "#c8303a", b: "#d9454c", c: "#a8222c" }, ["ab", "ca"], { texel: 0.9 }),
  blatt: bild({ a: "#4f9d4a", b: "#3d8239", c: "#69b85f" }, ["abc", "cab"], { texel: 0.8 }),
};
const rohr = (farbe, z, r, l, texture) => achteck(farbe, [0, 0, z], r, l, "z", texture ? { texture } : {});
const RAKETE = [{ at: [0, HOCH, 0], parts: [
  ...rohr("#a02830", 0, 3, 17, "wurst"), ...rohr("#f6e3cf", -7.4, 3.15, 1), ...rohr("#4f9d4a", 6.4, 3.2, 1.6, "blatt"), ...rohr("#c8303a", -9.4, 2.6, 2.2, "spitze"), ...rohr("#c8303a", -11.3, 1.8, 1.8, "spitze"), ...rohr("#3b2147", 9.3, 2.2, 1.8),
  teil("#ffb35c", [um(0, 0, -12.8, 1.7, 1.7, 1.6)]), teil("#23152c", [um(0, 0, 10.1, 2.8, 2.8, 0.8)]),
  teil("#f0a23c", [um(0, -4.2, 7.6, 0.8, 3.4, 4.2), um(-4.5, 1.4, 7.6, 3.4, 0.8, 4.2), um(4.5, 1.4, 7.6, 3.4, 0.8, 4.2), um(0, -5.7, 9.2, 0.9, 1.5, 2.6), um(-6, 1.4, 9.2, 1.5, 0.9, 2.6), um(6, 1.4, 9.2, 1.5, 0.9, 2.6)], { texture: "kaese" }),
  // Sattel, Lenkstange, Griffe
  teil("#5b2a22", [um(0, -2.95, 0.6, 4.6, 0.7, 6), um(0, -3.4, 3.4, 4.2, 0.9, 1)]), teil("#6b4630", [um(0, LENKER[1] - HOCH + 2.1, LENKER[2], 0.9, 4.2, 0.9)]), teil("#8a5a3a", [um(0, LENKER[1] - HOCH, LENKER[2], 13.2, 0.9, 0.9)]),
  teil("#3a231b", [-5, 5].flatMap((x) => [um(x, LENKER[1] - HOCH, LENKER[2], 3.2, 1.35, 1.35), um(x - 1.6, LENKER[1] - HOCH, LENKER[2], 0.4, 1.7, 1.7)])),
  teil("#f6e3cf", [um(-6.6, LENKER[1] - HOCH, LENKER[2], 0.8, 1.5, 1.5), um(6.6, LENKER[1] - HOCH, LENKER[2], 0.8, 1.5, 1.5)]), teil("#ffd05e", [um(0, LENKER[1] - HOCH - 0.2, LENKER[2] - 1, 1.8, 1.8, 1.1)]),
] }];
const flamme = (l, b = 1) => [{ at: [0, HOCH, 10.2], parts: [
  teil("#ff7a2b", [um(0, 0, l * 0.36, 3.8 * b, 2.6 * b, l * 0.72), um(0, 0, l * 0.36, 2.6 * b, 3.8 * b, l * 0.71)]), teil("#ffc45c", [um(0, 0, l * 0.26, 4.1 * b, 1.8 * b, l * 0.52), um(0, 0, l * 0.26, 1.8 * b, 4.1 * b, l * 0.51)]),
  teil("#fff0c0", [um(0, 0, l * 0.14, 3.3 * b, 3.3 * b, l * 0.28)]), teil("#e2453c", [um(0, 0, l * 0.84, 1.8 * b, 1.8 * b, l * 0.34), um(0.9, -0.7, l * 0.7, 1.1, 1.1, l * 0.36), um(-0.9, 0.8, l * 0.66, 1.1, 1.1, l * 0.3)]),
] }];
/** Feuerwerk: Strahlen in alle Richtungen, dazu Salamischeiben. */
const STERN = ["#ffd05e", "#ff6a5a", "#fff0c0", "#7fe08a"];
/** Die gefangene Scheibe steckt oben in der Faust. */
const SCHEIBE = [{ at: [-1, 11.4, -0.8], rot: [0, 12, 0], parts: [...achteck("#7c1a24", [0, 0, 0], 3.1, 0.9, "z"), ...achteck("#b5363d", [0, 0, 0], 2.7, 1.1, "z", { texture: "wurst" })] }];
const knall = (r, l, dick) => [
  ...[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => teil(STERN[i % 4], [-1, 1].flatMap((s) => [um(0, s * r, 0, dick, l, dick), um(0, s * (r + l * 0.7), 0, dick * 1.7)]), { rot: [[-66, -14, 30, 62, 8][i % 5], i * 36 + 9, 0] })),
  ...[0, 1, 2, 3, 4].map((i) => ({ rot: [[8, -30, 40, -8, 26][i] + 90, i * 72 + 14, 0], parts: achteck("#a02830", [0, -r * 0.86, 0], 2.3, 0.7, i % 2 ? "z" : "x", { texture: "wurst" }) })),
];

// ------------------------------------------------------------------ Bewegung

/** Looping: Kreis über dem Anfangspunkt, die Raketenspitze zeigt immer in Flugrichtung, unten schnell, oben hängt sie fast. → [t, Höhe, z, Drehung] */
const KREIS = 9.5, UNTEN = 27, TEILE = 12, GIPFEL = (LOOP + RUND) / 2;
const BAHN = Array.from({ length: TEILE + 1 }, (_, i) => { const f = i / TEILE, w = f * 2 * Math.PI; return [LOOP + (RUND - LOOP) * (f - 0.05 * Math.sin(w)), UNTEN + KREIS * (1 - Math.cos(w)), -4 - KREIS * Math.sin(w), -f * 360]; });

const RUHE_R = [-6.1, 10.7, -1], RUHE_L = [6.1, 10.7, -1];
const taille = [
  [0, 0, 0, 0], [0.24, 24, 0, 0], [AB + 0.06, -6, 0, 0], [DA + 0.04, 6, 0, 0], [SITZT + 0.06, 24, 0, 0], [0.98, 10, 5, 2], [1.2, 16, 0, 0], [SCHUB, 18, 0, 0, "in"], [SCHUB + 0.16, -3, 0, 0], [1.66, -2, 0, 0], [DUCK - 0.02, 46, 0, 0], [KURVE1, 38, 4, 12], [KURVE2, 36, -4, -12],
  [2.82, 8, 0, 0], [RODEO + 0.04, -7, 12, -3], [3.18, -2, 8, -4], [LOOP - 0.04, 50, 0, 0], [GIPFEL, 18, 0, 0], [RUND - 0.1, 50, 0, 0], [RUND + 0.12, 10, 0, 0], [KNALL - 0.14, 22, 0, 0], [KNALL, 34, 0, 0, "out"], [KNALL + 0.16, -24, 0, 0],
  [LANDET - 0.12, 10, 0, 0], [LANDET + 0.1, 46, 0, 0], [LANDET + 0.24, 34, 0, 0], [FANG - 0.06, -10, -8, 4], [FANG + 0.08, -5, -8, 5], [FANG + 0.32, -7, -8, 5], [BISS, 9, 4, 0], [BISS + 0.16, 5, 4, 0], [DAUER - 0.08, 0, 0, 0],
];
const FEDER_T = [5.5, 0.62];
const biegt = federt(taille, FEDER_T, DAUER);
/** Punkt an der Rakete (Raum der Hüfte) → Raum der Brust: so bleiben die Hände am Lenker, wie auch immer sich der Oberkörper legt. */
const fest = (p, t) => { const [x, y, z] = dreh(quer(winkel(biegt(t))), [p[0], p[1] - 8, p[2]]); return [x, y + 8, z]; };
/** Hand: frei nach Schlüsseln, soweit `an` < 1; am Lenker sonst. */
const hand = (s, keys, an) => (t) => { const frei = lies(keys, t), [f] = lies(an, t), g = fest([s * LENKER[0], LENKER[1] - 0.2, LENKER[2] - 0.6], t); return frei.map((v, i) => v + (g[i] - v) * f); };
const rechts = [
  [0, ...RUHE_R], [0.24, -8.6, 8, 5], [AB, -13, 5.4, 1.6], [DA, -11, -2, -2.4], [SITZT, -8.6, 5, -6], [2.7, -8, 4, -7], [2.9, -8.4, -5.6, -3.4], [RODEO + 0.06, -11.2, -5, 0.6], [3.17, -8, -6.2, -2.6], [3.28, -9.4, -3, -5], [KNALL, -7, 4, -7], [KNALL + 0.18, -12.4, -2.4, 0], [LANDET - 0.16, -12, -1, 2], [LANDET + 0.06, -9, 8.6, -6], [LANDET + 0.22, -8.6, 7.6, -5.4],
  [FANG - 0.03, -7.6, -6.6, -1], [FANG + 0.06, -7.8, -4.6, -1.4], [FANG + 0.16, -7.8, -6, -1.2], [FANG + 0.34, -7.8, -5.8, -1.2], [BISS, -4.6, 0.4, -7.6], [BISS + 0.12, -4.8, 0.8, -7.4], [DAUER - 0.08, ...RUHE_R],
];
const links = [[0, ...RUHE_L], [0.24, 8.6, 8, 5], [AB, 13, 5.4, 1.6], [DA, 11, -2, -2.4], [SITZT, 8.6, 5, -6], [KNALL, 7, 4, -7], [KNALL + 0.18, 12.4, -2.4, 0], [LANDET - 0.16, 12, -1, 2], [LANDET + 0.06, 10.8, 4, 1.4], [LANDET + 0.22, 10.6, 4.6, 0.8], [FANG - 0.04, 7.2, 8.2, -1.4], [BISS + 0.1, 7.2, 8.2, -1.4], [DAUER - 0.08, ...RUHE_L]];
const anR = [[0, 0], [DA + 0.06, 0], [SITZT + 0.08, 1], [2.68, 1], [2.8, 0], [3.2, 0], [LOOP - 0.1, 1], [KNALL, 1, "out"], [KNALL + 0.1, 0]], anL = [[0, 0], [DA + 0.06, 0], [SITZT + 0.08, 1], [KNALL, 1, "out"], [KNALL + 0.1, 0]];
/** Ohne Flamme rüttelt die Rakete immer stärker, bis sie platzt. */
const ruettelt = (t) => (t > RUND + 0.08 && t < KNALL ? 9 * ((t - RUND) / (KNALL - RUND)) * Math.sin(((t - RUND - 0.08) / (KNALL - RUND - 0.08)) * 4 * Math.PI) : 0);
/** Wo die Hände genau am Lenker bleiben müssen. */
const greift = (t) => ((t > 0.9 && t < 1.15) || (t > SCHUB + 0.12 && t < 1.76) ? 2.2 : t < 0.6 ? 0.6 : 1);
/** Sitz: Knie außen an der Rakete, Unterschenkel nach unten hinten. */
const SITZ = [5.4, 8.2, 1.4];
const rocket_ride = {
  id: "rocket_ride", names: { en_us: "Rocket ride", de_de: "Raketenritt" }, duration: DAUER, icon: RODEO + 0.05, reward: "silvester_rocket_ride",
  textures,
  ...flug({
    dauer: DAUER,
    ort: [[0, 0, 0], [SCHUB - 0.06, 0, 1.6, "in"], [1.6, 0, -4], [KURVE1, -4, -5], [KURVE2, 5, -5], [RODEO, 0, -4], [3.25, 0, 3, "fall"], ...BAHN.slice(0, -1).map(([t, , z]) => [t, 0, z, "linear"]), [RUND, 0, -4, "hoch"], [RUND + 0.14, 0, -8], [KNALL, 0, -4], [LANDET, 0, 0]],
    hoehe: [
      [0, 12], [0.24, 7.6, "in"], [AB, 12.6, "hoch"], [0.56, 22, "fall"], [SITZT, 17.6, "out"], [0.86, 15.6], [1.04, 18], [1.22, 17], [SCHUB, 16.4, "fall"], [1.62, 26], [DUCK, 28], [KURVE1, 33], [2.36, 30], [KURVE2, 35], [RODEO, 33], [LOOP - 0.12, 27, "in"], ...BAHN.map(([t, h]) => [t, h, "linear"]), [RUND + 0.12, 29], [KNALL - 0.12, 32.5], [KNALL - 0.02, 30.5, "out"], [KNALL + 0.1, 37, "fall"],
      [LANDET, 10.4, "out"], [LANDET + 0.12, 7.6], [LANDET + 0.24, 8], [FANG - 0.04, 12], [FANG + 0.07, 11.1], [FANG + 0.2, 11.6], [BISS, 11.4], [DAUER - 0.08, 12],
    ],
    rumpf: [
      [0, 0, 0, 0], [0.24, 8, 0, 0], [AB + 0.06, -4, 0, 0], [SITZT, 4, 0, 0], [0.88, -6, 0, 0], [1.06, 3, 0, 0], [SCHUB, 5, 0, 0, "in"], [1.54, -37, 0, 0], [DUCK, 9, 0, 0], [KURVE1, 7, 14, -28], [2.36, 5, 0, 0], [KURVE2, 5, -14, 28], [2.84, -14, 0, 4], [RODEO, -25, -4, 16], [3.28, 13, 0, 0], [LOOP - 0.04, 0, 0, 0, "in"],
      ...BAHN.slice(1).map(([t, , , w]) => [t, w, 0, 0, "linear"]), [RUND + 0.14, -367, 0, 0], [KNALL, -354, 0, 0], [KNALL + 0.16, -372, 0, 0], [LANDET - 0.1, -356, 0, 0], [LANDET + 0.1, -346, 0, 0], [LANDET + 0.22, -350, 0, 0], [FANG - 0.04, -363, 0, 0], [FANG + 0.3, -361, 0, 0], [BISS, -358, 0, 0], [DAUER - 0.08, -360, 0, 0],
    ],
    schwung: [6, 0.8],
    taille,
    kopf: [
      [0, 0, 0, 0], [0.24, -12, 0, 0], [DA, 24, 0, 0], [SITZT + 0.08, 10, 0, 0], [0.98, 16, -36, 0], [1.2, -8, 0, 0], [SCHUB, -14, 0, 0], [SCHUB + 0.2, 28, 0, 0], [1.68, 18, 0, 0], [DUCK, -48, 0, 0], [KURVE1, -39, 6, 14], [KURVE2, -35, -6, -14], [2.86, -6, 0, 0], [RODEO + 0.04, -8, -18, 6], [LOOP - 0.02, -44, 0, 0], [GIPFEL, -18, 0, 0], [RUND - 0.06, -42, 0, 0], [RUND + 0.12, 26, 0, 0], [KNALL - 0.06, 24, 0, 0], [KNALL + 0.14, -24, 0, 0],
      [LANDET - 0.12, 24, 0, 0], [LANDET + 0.14, -26, 0, 0], [LANDET + 0.26, -44, -10, 0], [FANG - 0.2, -42, 10, 0], [FANG - 0.04, -38, 14, 0], [FANG + 0.12, -20, 20, -4], [FANG + 0.32, -18, 20, -4], [BISS - 0.04, 4, 6, 0], [BISS + 0.06, 14, 6, 0], [BISS + 0.16, 5, 4, 0], [BISS + 0.26, 11, 2, 0], [DAUER - 0.06, 0, 0, 0],
    ],
    rh: [[0, 0, 0, 0]], lh: [[0, 0, 0, 0]], dazu: { rumpf: (t) => [0, 0, ruettelt(t)], rh: hand(-1, rechts, anR), lh: hand(1, links, anL) },
    rhin: [[0, -0.5, 0.2, 1], [0.24, -0.9, 0.2, 0.6], [SITZT, -0.9, 0.9, 0.3], [1.66, -0.9, 0.9, 0.3], [DUCK, -0.9, 0.5, 0.5], [KNALL, -0.9, 0.5, 0.5], [FANG, -0.8, 0.5, -0.3], [BISS, -1, 0.7, 0.1], [DAUER - 0.08, -0.5, 0.2, 1]], lhin: [[0, 0.5, 0.2, 1], [0.24, 0.9, 0.2, 0.6], [SITZT, 0.9, 0.9, 0.3], [1.66, 0.9, 0.9, 0.3], [DUCK, 0.9, 0.5, 0.5], [KNALL, 0.9, 0.5, 0.5], [FANG, 1, 0.2, 0.5], [BISS, 1, 0.2, 0.5], [DAUER - 0.08, 0.5, 0.2, 1]],
    feder: { taille: FEDER_T, rh: false, lh: false }, wichtig: { body: (t) => (t > RUND && t < KNALL ? 1.8 : 1), right_arm: greift, left_arm: greift },
    boden: {
      r: [[0, -1.9, 0, 0], [LANDET, -4.4, 0, 1.6], [BISS + 0.12, -4.4, 0, 1.6], [BISS + 0.24, -3.2, 1.4, 0.8], [BISS + 0.36, -1.9, 0, 0]],
      l: [[0, 1.9, 0, 0], [LANDET, 4.2, 0, -3], [FANG - 0.24, 4.2, 0, -3], [FANG - 0.13, 3.6, 1.4, -2.4], [FANG - 0.02, 3, 0, -1.6], [BISS + 0.18, 3, 0, -1.6], [BISS + 0.28, 2.4, 1, -0.8], [BISS + 0.38, 1.9, 0, 0]],
    },
    luft: {
      r: [[AB, -2.4, 12, 1], [DA, -7.4, 9, -1], [SITZT, -SITZ[0], SITZ[1], SITZ[2]], [SCHUB, -SITZ[0], SITZ[1], SITZ[2]], [SCHUB + 0.18, -5.6, 8.6, -2.6], [DUCK, -SITZ[0], 7.6, 3], [KNALL, -SITZ[0], 8, 2], [KNALL + 0.16, -6, 9.6, -3], [LANDET - 0.22, -3.4, 8.4, 3.6], [LANDET, -4, 10.4, 1]],
      l: [[AB, 2.4, 12, 1], [DA, 7.4, 9, -1], [SITZT, ...SITZ], [SCHUB, ...SITZ], [SCHUB + 0.18, 5.6, 8.6, -2.6], [DUCK, SITZ[0], 7.6, 3], [KNALL, SITZ[0], 8, 2], [KNALL + 0.16, 6, 9.4, 3.6], [LANDET - 0.22, 3.4, 8.8, -4], [LANDET, 4, 10.4, -2]],
    },
    frei: { r: [[0, 0], [AB, 0], [AB + 0.08, 1], [LANDET - 0.12, 1], [LANDET, 0]], l: [[0, 0], [AB, 0], [AB + 0.08, 1], [LANDET - 0.12, 1], [LANDET, 0]] },
    knie: { r: [[0, -0.2, 0, -1], [AB, -0.4, 0, -1], [SITZT, -0.75, -0.1, -1], [KNALL, -0.75, -0.1, -1], [LANDET, -0.6, 0, -1], [FANG, -0.3, 0, -1], [DAUER, -0.2, 0, -1]], l: [[0, 0.2, 0, -1], [AB, 0.4, 0, -1], [SITZT, 0.75, -0.1, -1], [KNALL, 0.75, -0.1, -1], [LANDET, 0.6, 0, -1], [FANG, 0.3, 0, -1], [DAUER, 0.2, 0, -1]] },
  }),
  props: [
    { on: "body", half: "lower", from: DA, to: KNALL, parts: RAKETE },
    { on: "body", half: "lower", from: SCHUB, to: 1.8, parts: flamme(14, 1.1) }, { on: "body", half: "lower", from: 1.8, to: RUND, parts: flamme(10.5) }, { on: "right_arm", from: FANG - 0.12, to: FANG, at: [0, 8.8, 0], parts: SCHEIBE }, { on: "right_arm", from: FANG, to: BISS, parts: SCHEIBE },
    { on: "body", from: KNALL, to: KNALL + 0.07, at: [0, 13, 0], parts: knall(7, 5.5, 1.1) }, { on: "body", from: KNALL + 0.07, to: KNALL + 0.17, at: [0, 12, 0], parts: knall(12.5, 3.8, 1.15) }, { on: "body", from: KNALL + 0.17, to: KNALL + 0.32, at: [0, 11, 0], parts: knall(17.5, 2, 0.9) },
  ],
  particles: [
    { kind: "smoke", from: SCHUB - 0.1, to: 1.6, half: "lower", at: [0, 17, 15], rate: 40, spread: 5 }, { kind: "spark", from: FUNKE, to: RUND, half: "lower", at: [0, HOCH, 12.5], rate: 38, spread: 2.2 },
    { kind: "flame", from: SCHUB, to: RUND, half: "lower", at: [0, HOCH, 20], rate: 26, spread: 2 }, { kind: "smoke", from: RUND, to: KNALL, half: "lower", at: [0, HOCH, 12], rate: 40, spread: 3 },
    { kind: "spark", from: KNALL, to: KNALL + 0.3, at: [0, 12, 0], rate: 40, spread: 22 }, { kind: "smoke", from: LANDET, to: LANDET + 0.16, half: "lower", at: [0, 22, 0], rate: 40, spread: 9 },
  ],
  sounds: [{ t: DA, sound: "pop" }, { t: SCHUB, sound: "whoosh" }, { t: LOOP - 0.02, sound: "whoosh" }, { t: KNALL, sound: "boom" }, { t: KNALL + 0.14, sound: "chime" }, { t: LANDET, sound: "step" }, { t: FANG, sound: "pop" }, { t: BISS, sound: "eat" }],
};
export default [rocket_ride];
