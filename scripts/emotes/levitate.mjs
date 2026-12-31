/**
 * Schweben: Hände vor der Brust zusammen, in die Knie, die Arme breiten sich aus und heben die Figur auf einem Zauberkreis vom Boden. Oben faltet sie sich in den
 * breiten Schneidersitz, legt die Hände offen über die Knie und dreht sich: Die Hüfte läuft voraus und nimmt die Kristalle mit, die Brust zieht mit den Runensteinen
 * nach, vorn verweilt sie, hinten geht es schnell. In der Mitte sammelt sie ein Licht zwischen den Händen und lässt es zerspringen, mit weiten Armen treibt sie der
 * Stoß in eine zweite, schnellere Runde. Beim Landen erlischt erst der Kreis, dann mit zusammengelegten Händen der Rest. Nach 15 Sekunden steht sie wieder da, wo sie
 * angefangen hat – die Schleife schließt sich (`cycle`).
 */
import { dreh, um as quer, winkel } from "./gelenk.mjs";
import { federt, flug, lies } from "./jetpack.mjs";
import { PI2, bild, teil, um } from "./werkzeug.mjs";

// ------------------------------------------------------------------ Zeiten

/** Abheben, Kreis ganz offen (vorher läge er im Boden), oben, Schneidersitz, Hände über den Knien, Licht da, zerspringt, Beine lösen sich, Boden, alles erlischt, Ende der Schleife. */
const AB = 1.0, KREIS = 1.24, OBEN = 2.1, SITZ = 2.5, RUHT = 3.1, LICHT = 7.5, SPLITTERT = 9.1, LOEST = 12.6, BODEN = 13.9, AUS = 14.24, ENDE = 15;
const ATEM = 3.6, HOEHE = 27;

// ------------------------------------------------------------------ Kristalle, Runen, Zauberkreis

const TIEF = "#1b1030", DUNKEL = "#2c1a52", VIOLETT = "#6a35c9", HELL = "#a77bf3", CYAN = "#4fd6e8", WEISS = "#e6dcff";
const rund = (v) => Math.round(v * 100) / 100;
const textures = {
  kristall: bild({ a: "#4a2a92", b: "#6a35c9", c: "#a77bf3", d: "#2c1a52", e: "#4fd6e8" }, ["dbcb", "abca", "abeb", "dacb", "abcb", "dabd"], { fit: true }),
  stein: bild({ a: "#2c1a52", b: "#372164", c: "#231442", d: "#1b1030" }, ["abca", "cbab", "badc", "acbb"], { texel: 0.7 }),
  rune1: bild({ d: "#2c1a52", b: "#372164", e: "#4fd6e8", w: "#c9f6fb" }, ["bdddb", "dewed", "dewdd", "ddewd", "dewed", "bdddb"], { fit: true }),
  rune2: bild({ d: "#2c1a52", b: "#372164", e: "#4fd6e8", w: "#c9f6fb" }, ["bdedb", "dwdwd", "dedew", "dewed", "ddedd", "bdedb"], { fit: true }),
};
const kranz = (farbe, r, n, laenge, hoch, dick, y = 0, ab = 0) => Array.from({ length: n }, (_, i) => { const w = ((i + ab) / n) * PI2; return teil(farbe, [um(0, 0, 0, laenge, hoch, dick)], { at: [rund(Math.sin(w) * r), y, rund(Math.cos(w) * r)], rot: [0, rund((w * 180) / Math.PI), 0] }); });
/** Zauberkreis: zwei Ringe, dazwischen Zeichen, innen ein Stern aus zwei Vierecken. */
const SIEGEL = [
  teil(HELL, [um(0, 0, 0, 0.6, 0.26, 0.6)]), ...kranz(VIOLETT, 10.4, 12, 5.7, 0.3, 0.7), ...kranz(CYAN, 9, 6, 1.5, 0.34, 1.1, 0, 0.5),
  ...[0, 45].map((w) => teil(HELL, [um(0, 0, -5.4, 11.2, 0.24, 0.45), um(0, 0, 5.4, 11.2, 0.24, 0.45), um(-5.4, 0, 0, 0.45, 0.24, 11.2), um(5.4, 0, 0, 0.45, 0.24, 11.2)], { rot: [0, w, 0] })), ...kranz(CYAN, 3, 4, 2.2, 0.28, 0.4),
];
const kristall = ([grad, r, y, g, kipp]) => { const w = (grad * Math.PI) / 180; return teil(VIOLETT, [um(0, 0, 0, 2 * g, 4 * g, 2 * g)], { texture: "kristall", at: [rund(Math.sin(w) * r), y, rund(Math.cos(w) * r)], rot: [kipp, grad, kipp * 0.7], parts: [teil(HELL, [um(0, -2.7 * g, 0, 1.2 * g, 1.6 * g, 1.2 * g), um(0, 2.7 * g, 0, 1.2 * g, 1.6 * g, 1.2 * g)]), teil(CYAN, [um(0, -3.8 * g, 0, 0.5 * g, 0.9 * g, 0.5 * g), um(0, 3.8 * g, 0, 0.5 * g, 0.9 * g, 0.5 * g)])] }); };
const KRISTALLE = [[15, 14.5, 6, 1.05, 12], [80, 15, 12, 0.8, -14], [125, 15.5, 9, 0.95, 9], [248, 16, 8.5, 1.15, -10], [300, 15, 12, 0.75, 16]].map(kristall);
const stein = ([grad, r, y, kipp, rune]) => { const w = (grad * Math.PI) / 180; return teil(DUNKEL, [um(0, 0, 0, 3.4, 4.2, 1.1)], { texture: { all: "stein", front: rune, back: rune }, at: [rund(Math.sin(w) * r), y, rund(Math.cos(w) * r)], rot: [kipp, grad, -kipp] }); };
const STEINE = [[48, 14, -4, 10, "rune1"], [116, 15, -6, -8, "rune2"], [284, 14.5, -5, 6, "rune1"]].map(stein);
const KUGEL = [teil(CYAN, [um(0, 0, 0, 2.6)]), teil(WEISS, [um(0, 0, 0, 3.1, 1.6, 1.6), um(0, 0, 0, 1.6, 3.1, 1.6), um(0, 0, 0, 1.6, 1.6, 3.1)]), teil(HELL, [um(0, 0, 0, 5.4, 0.35, 0.35), um(0, 0, 0, 0.35, 5.4, 0.35), um(0, 0, 0, 0.35, 0.35, 5.4)], { rot: [35, 20, 45] })];

/** Der Augenblick des Zerspringens: nur noch Strahlen und Splitter, keine Kugel mehr. */
const SPLITTER = [[20, 10, 0], [35, 60, 45], [-30, 100, 20], [50, -40, 70]].flatMap((rot, i) => [
  teil(i % 2 ? WEISS : CYAN, [um(0, -3.3, 0, 0.42, 3, 0.42), um(0, 3.3, 0, 0.42, 3, 0.42), um(-3.3, 0, 0, 3, 0.42, 0.42), um(3.3, 0, 0, 3, 0.42, 0.42)], { rot }),
  teil(i % 2 ? CYAN : WEISS, [um(0, -5.6, 0, 0.8), um(5.6, 0, 0, 0.8), um(0, 5.6, 0, 0.8), um(-5.6, 0, 0, 0.8)], { rot }),
]);

// ------------------------------------------------------------------ Bewegung

const RUHE_R = [-6.1, 10.7, -1], RUHE_L = [6.1, 10.7, -1];
/** Hand über dem Knie, Handfläche nach oben, im Raum der Hüfte: sie bleibt dort, auch wenn der Oberkörper atmet und sich dreht. */
const KNIE = [8, 8.4, -5.6];
/** Glatter Weg durch Punkte [[t, Wert]] ohne Überschwingen: So hält die Drehung nie an, sie wird nur langsamer. */
const glatt = (p) => {
  const steil = p.slice(1).map(([t, w], i) => (w - p[i][1]) / (t - p[i][0]));
  const m = p.map((_, i) => { const a = steil[i - 1], b = steil[i]; return i === 0 || i === p.length - 1 || a * b <= 0 ? 0 : (2 * a * b) / (a + b); });
  return (t) => {
    if (t <= p[0][0]) return p[0][1];
    if (t >= p.at(-1)[0]) return p.at(-1)[1];
    const n = p.findIndex((k) => k[0] > t), [ta, a] = p[n - 1], [tb, b] = p[n], h = tb - ta, f = (t - ta) / h;
    return a * (1 + 2 * f) * (1 - f) ** 2 + h * m[n - 1] * f * (1 - f) ** 2 + b * f * f * (3 - 2 * f) + h * m[n] * f * f * (f - 1);
  };
};
/** Zwei Runden: wohin die Hüfte zeigt und wohin die Brust (Grad). Vorn langsam, mit dem Rücken zum Betrachter schnell. */
const huefte = glatt([[2.6, 0], [3.3, 9], [4.3, 34], [5.2, 130], [5.7, 212], [6.6, 316], [7.4, 338], [9.1, 377], [9.8, 402], [10.6, 505], [11.05, 588], [11.9, 688], [12.8, 715], [13.7, 720]]);
const brust = glatt([[2.7, 0], [4.2, 5], [5.2, 108], [5.7, 198], [6.6, 330], [7.4, 356], [9.1, 363], [9.8, 374], [10.6, 480], [11.05, 570], [11.9, 700], [12.7, 720]]);
const gegen = (t) => brust(t) - huefte(t);
/** Atem: setzt oben ein und hört vor der Landung auf. */
const atem = (t, spaeter = 0) => lies([[OBEN, 0], [RUHT + 0.4, 1], [LOEST - 0.6, 1], [LOEST + 0.4, 0]], t)[0] * Math.sin(((t - OBEN - spaeter) / ATEM) * PI2);
/** Handweg für beide Seiten: rechts wie geschrieben, links gespiegelt. */
const beide = (keys) => [keys, keys.map(([t, x, ...rest]) => [t, -x, ...rest])];
const [rechts, links] = beide([
  [0, ...RUHE_R], [0.4, -2.3, 4.6, -6.8], [0.66, -2.2, 4.4, -6.6], [0.92, -6.4, 9.4, -5], [1.2, -10.8, 7.4, -1.4], [1.56, -13, 1.4, -0.6], [1.95, -9.4, -5.8, -2], [2.22, -8.6, -4.2, -4.6], [2.6, -7.6, 2, -6.6], [RUHT, -KNIE[0], KNIE[1], KNIE[2]],
  [6.4, -KNIE[0], KNIE[1], KNIE[2]], [6.9, -9, 6.6, -5.6], [LICHT, -4.6, 5.4, -7], [8.3, -4.4, 3.2, -7.2], [SPLITTERT - 0.16, -3.8, 1.8, -7.4], [SPLITTERT + 0.24, -12, -1.6, -3.4], [9.8, -12.6, 2.4, -2.6], [10.5, -12.8, -1, -1.6], [11.2, -12.8, 1.8, -2.4], [11.9, -12.8, -0.8, -1.6],
  [LOEST, -12.2, 2.4, -2.6], [13.2, -12, 1.6, -1.6], [BODEN, -10.4, 6.6, -1.4], [AUS - 0.04, -2.3, 3.6, -6.8], [14.5, -2.3, 3.6, -6.8], [14.86, ...RUHE_R],
]);
const [rhin, lhin] = beide([[0, -0.5, 0.2, 1], [0.4, -1, 0.7, 0.2], [0.9, -1, 0.3, 0.6], [2.2, -1, 0.3, 0.4], [RUHT, 0.1, 1, 0.4], [6.4, 0.1, 1, 0.4], [LICHT, -1, 0.8, 0.3], [9.8, -0.6, 0.8, 0.5], [13.2, -0.8, 0.5, 0.6], [14.2, -1, 0.7, 0.2], [14.86, -0.5, 0.2, 1]]);
/** Oberkörper vor und zurück; die Drehung gegen die Hüfte kommt aus `gegen` dazu. */
const taille = [[0, 0, 0, 0], [0.46, 8, 0, 0], [0.9, 22, 0, 0], [1.3, -9, 0, 0], [1.9, -12, 0, 0], [SITZ, 6, 0, 0], [RUHT, 7, 0, 0], [6.6, 7, 0, 0], [LICHT, 14, 0, 0], [SPLITTERT - 0.14, 2, 0, 0], [SPLITTERT + 0.3, -12, 0, 0], [10, -2, 0, 0], [LOEST, 4, 0, 0], [13.2, -8, 0, 0], [14.05, 20, 0, 0], [14.5, 4, 0, 0], [14.86, 0, 0, 0]];
const FEDER_T = [4.5, 0.75], FEDER_H = [4.2, 0.7];
/** In der zweiten Runde legt sich der Oberkörper hin und her, die weiten Arme gehen mit. */
const legt = (t) => 9 * lies([[9.8, 0], [10.4, 1], [11.8, 1], [LOEST, 0]], t)[0] * Math.sin(((t - 9.9) / 1.4) * PI2);
const wiegt = (t) => [-3 * atem(t, 0.3), gegen(t), legt(t)];
const biegt = federt(taille, FEDER_T, ENDE);
/** Punkt an der Hüfte im Raum der Brust. */
const fest = (p, t) => { const w = wiegt(t), [x, y, z] = dreh(quer(winkel(biegt(t).map((v, i) => v + w[i]))), [p[0], p[1] - 8, p[2]]); return [x, y + 8, z]; };
/** Wie sehr die Hände auf den Knien liegen. */
const liegt = [[2.7, 0], [RUHT, 1], [6.4, 1], [6.9, 0]];
/** Die Hände formen das Licht: beide kreisen gegeneinander darum. */
const knetet = (t) => { const [a] = lies([[7.3, 0], [7.7, 1], [8.6, 1], [8.95, 0]], t), w = (t - 7.4) * 0.8 * PI2; return [0, 0.9 * a * Math.sin(w), 0.9 * a * (Math.cos(w) - 1)]; };
const hand = (s, keys) => { const frei = federt(keys, FEDER_H, ENDE); return (t) => { const [f] = lies(liegt, t), g = fest([s * KNIE[0], KNIE[1], KNIE[2]], t), k = knetet(t); return frei(t).map((v, i) => v + (g[i] - v) * f + s * k[i]); }; };
const bewegung = flug({
  dauer: ENDE,
  hoehe: [[0, 12], [0.44, 11.4], [0.9, 9.3], [AB, 9.6, "in"], [1.12, 12.6, "linear"], [1.75, 27, "hoch"], [OBEN + 0.1, 29.5], [RUHT, HOEHE], [LOEST, HOEHE], [13.1, 25.5, "fall"], [BODEN - 0.06, 12.6, "linear"], [BODEN, 11.8, "out"], [14.1, 10.5], [14.5, 11.6], [14.86, 12]],
  rumpf: [[0, 0, 0, 0], [0.5, 2, 0, 0], [0.9, 10, 0, 0], [1.2, -6, 0, 0], [1.8, -8, 0, 0], [OBEN, -4, 0, 0], [3.3, 0, 0, 0]],
  schwung: [3.6, 0.9],
  taille, rh: [[0, 0, 0, 0]], lh: [[0, 0, 0, 0]], feder: { taille: FEDER_T, rh: false, lh: false },
  kopf: [[0, 0, 0, 0], [0.5, 20, 0, 0], [0.9, 14, 0, 0], [1.3, -10, 0, 0], [1.95, -14, 0, 0], [SITZ, 8, 0, 0], [RUHT + 0.2, 12, 0, 0], [6.6, 12, 0, 0], [LICHT + 0.1, 16, 0, 0], [SPLITTERT - 0.1, -8, 0, 0], [SPLITTERT + 0.3, -20, 0, 0], [10.2, -6, 0, 0], [LOEST, 8, 0, 0], [13.2, 16, 0, 0], [14.1, 6, 0, 0], [14.3, 18, 0, 0], [14.55, 16, 0, 0], [14.9, 0, 0, 0]],
  rhin, lhin,
  boden: { r: [[0, -1.9, 0, 0]], l: [[0, 1.9, 0, 0]] },
  luft: {
    r: [[AB, -2, 12, 0.6], [1.5, -2.2, 11.6, 2.4], [1.9, -3.4, 10, 0.4], [SITZ, 1.2, 2.2, -3.4], [LOEST, 1.2, 2.2, -3.4], [13.2, -3, 10.4, -1.6], [BODEN, -1.9, 11.9, 0]],
    l: [[AB, 2, 12, 0.6], [1.5, 2.2, 11, 3.2], [1.9, 3.4, 9.2, -0.4], [SITZ + 0.12, -1, 2, -5.6], [LOEST - 0.1, -1, 2, -5.6], [13.1, 3, 10, -2.4], [BODEN, 1.9, 11.9, 0]],
  },
  frei: { r: [[0, 0], [AB + 0.1, 0], [AB + 0.22, 1], [BODEN - 0.1, 1], [BODEN, 0]], l: [[0, 0], [AB + 0.1, 0], [AB + 0.22, 1], [BODEN - 0.1, 1], [BODEN, 0]] },
  knie: { r: [[0, -0.3, 0, -1], [1.6, -0.5, 0, -1], [SITZ, -1, -0.35, 0.3], [LOEST, -1, -0.35, 0.3], [13.3, -0.5, 0, -1], [BODEN, -0.3, 0, -1]], l: [[0, 0.3, 0, -1], [1.6, 0.5, 0, -1], [SITZ, 1, -0.35, 0.3], [LOEST, 1, -0.35, 0.3], [13.3, 0.5, 0, -1], [BODEN, 0.3, 0, -1]] },
  dazu: { rumpf: (t) => [0, huefte(t), 0], hoehe: (t) => [1.5 * atem(t)], taille: wiegt, rh: hand(-1, rechts), lh: hand(1, links), kopf: (t) => [-3 * atem(t, 0.6), -0.4 * gegen(t), 0] },
  genau: { right_leg: 0.6, left_leg: 0.6 },
});
/** Das letzte Bild springt unsichtbar aufs erste zurück: zwei ganze Drehungen sind wieder null. */
for (const s of [...Object.values(bewegung.tracks), bewegung.waist, bewegung.body]) { s.cycle = ENDE; Object.assign(s.keys.at(-1), { t: 14.99, curve: "hold" }); }

const auf = (parts, dy) => parts.map((p) => ({ ...p, at: [p.at[0], rund(p.at[1] - dy), p.at[2]] }));
const levitate = {
  id: "levitate", names: { en_us: "Levitate", de_de: "Schweben" }, loop: true, icon: 3.2, reward: "mystery_levitate",
  textures, ...bewegung,
  props: [
    { on: "body", half: "lower", from: KREIS, to: BODEN - 0.14, at: [0, 24.6, 0], parts: SIEGEL },
    { on: "body", half: "lower", from: AB - 0.1, to: AB + 0.02, at: [0, 8, 0], scale: 0.5, parts: auf(KRISTALLE, 8) }, { on: "body", half: "lower", from: AB + 0.02, to: AUS, parts: KRISTALLE },
    { on: "body", from: 1.36, to: AUS - 0.14, parts: STEINE },
    { on: "body", from: LICHT - 0.2, to: LICHT + 0.1, at: [0, 4.2, -9], scale: 0.5, parts: KUGEL }, { on: "body", from: LICHT + 0.1, to: SPLITTERT, at: [0, 2, -9.4], scale: 1.25, parts: KUGEL }, { on: "body", from: SPLITTERT, to: SPLITTERT + 0.07, at: [0, 4, -11], scale: 1.3, parts: SPLITTER }, { on: "body", from: SPLITTERT + 0.07, to: SPLITTERT + 0.2, at: [0, 4, -11], scale: 2.6, parts: SPLITTER },
  ],
  particles: [
    { kind: "enchant", from: 0.1, to: 1.2, half: "lower", at: [0, 18, 0], rate: 36, spread: 10 }, { kind: "soul", from: 0.3, to: BODEN, half: "lower", at: [0, 23, 0], rate: 9, spread: 11 }, { kind: "portal", from: AB, to: AUS, at: [0, 8, 0], rate: 12, spread: 15 },
    { kind: "enchant", from: 6.8, to: SPLITTERT, at: [0, 3, -9], rate: 24, spread: 5 }, { kind: "enchant", from: SPLITTERT, to: SPLITTERT + 0.3, at: [0, 0, -9], rate: 40, spread: 16 }, { kind: "enchant", from: AUS - 0.2, to: AUS + 0.12, at: [0, 6, 0], rate: 40, spread: 24 },
  ],
  sounds: [{ t: 0.4, sound: "portal" }, { t: AB + 0.02, sound: "whoosh" }, { t: SITZ, sound: "chime" }, { t: SPLITTERT, sound: "chime" }, { t: 10.1, sound: "whoosh" }, { t: BODEN + 0.02, sound: "step" }, { t: AUS, sound: "chime" }],
};
export default [levitate];
