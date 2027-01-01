/**
 * Tot stellen, wie Axolotl es tun: Schreck (Kiemen ploppen auf), Hand an die Stirn, ein Dreher, und er kippt steif nach hinten um. Ein Bein fällt
 * zu spät, auf der Brust steht plötzlich eine Seerose. Kopf hoch: schaut noch wer? Ja! Schnell wieder tot. Dann springt er auf, mit Herz.
 * Liegend zeigt er der Kamera die Seite (Drehung um y), sonst sähe man von vorn nur Schuhsohlen.
 */
import { bild, figur, teil, um } from "./werkzeug.mjs";

const DAUER = 7.4;
const SCHRECK = 0.34, FALL = 1.86, AUFPRALL = 2.3, BLUME = 3.2, LUGT = 4.1, ERTAPPT = 5.02, LIEGT = 5.16, AUF = 5.86, STEHT = 6.28;

// ------------------------------------------------------------------ Requisiten

const TON = { a: "#6db0ff", b: "#3388ff", c: "#2a7afc", d: "#1c65f1", e: "#164ad7", f: "#1332bc", g: "#0f1b95", h: "#0b0c72" };
const textures = {
  feder: bild(TON, ["..aba..", "aabcbaa", "..bcb..", "abcdcba", "..cdc..", "bcdedcb", "..efe..", "defgfed", "..ghg.."], { fit: true }),
  leer: bild({ a: "#1c65f1" }, ["."], { fit: true }),
  bluete: bild({ w: "#fff4ef", h: "#ffc8d8", m: "#ff8ab4", b: "#ff5c9a", d: "#b51f63" }, ["..w..", ".whw.", "hmhmh", "mbmbm", ".bdb.", "..d.."], { fit: true }),
};
const FEDER = { front: "feder", back: "feder", left: "leer", right: "leer", top: "leer", bottom: "leer" };
/** Drei Kiemenäste je Seite: `auf` Winkel zur Seite (0 = nach oben), `neig` nach hinten (+), `dreht` um den Stiel (damit man sie auch von der Seite sieht). */
function kiemen(from, to, auf, neig, dreht = 0) {
  const ast = [-1, 1].flatMap((seite) => [[-6.6, 6.4], [-4.5, 7.2], [-2.4, 5.6]].map(([y, lang], i) => teil("#1c65f1",
    [[-2, -lang, -0.15, 4, lang, 0.3]], { at: [seite * 4.1, y, 0.4 + 0.3 * i], rot: [-neig, seite * dreht, seite * auf[i]], texture: FEDER })));
  return { on: "head", from, to, parts: ast };
}
const ruf = (from, to) => ({ on: "head", from, to, at: [0, -16, 0], rot: [0, 0, 8], parts: [
  teil("#0f1b95", [um(0, -3.4, 0, 3.4, 5.4, 1.6), um(0, 0, 0, 2.4, 2, 1.6), um(0, 3.4, 0, 2.8, 2.6, 1.6)]),
  teil("#3388ff", [um(0, -3.6, 0, 2.2, 4.2, 2.2), um(0, -0.4, 0, 1.2, 2.2, 2.2), um(0, 3.4, 0, 1.6, 1.4, 2.2)]),
  teil("#fff4ef", [um(-0.5, -4.4, 0, 0.7, 1.8, 2.6)]),
] });
/** Seerose, wächst aus der Brust nach vorn (liegend: nach oben). */
const seerose = (from, to) => ({ on: "body", half: "upper", from, to, at: [-0.6, 4.6, -2.2], rot: [90, 0, 0], parts: [
  teil("#35a98f", [um(0, -3.2, 0, 0.7, 6.4)]),
  teil("#6fe3c4", [um(1.3, -2.6, 0, 2, 0.5, 1.2), um(-1.3, -3.8, 0, 2, 0.5, 1.2)]),
  ...[0, 45, 90, 135].map((w) => teil("#ff9dbb", [[-3, -5.4, -0.1, 6, 5.4, 0.2]], { at: [0, -5.6, 0], rot: [0, w, 0], texture: { front: "bluete", back: "bluete", left: "leer", right: "leer", top: "leer", bottom: "leer" } })),
  teil("#ffe9e0", [um(0, -7.6, 0, 1.1, 1.4)]),
] });
const FORM = [".XX.XX.", "XXXXXXX", "XXXXXXX", "XXXXXXX", ".XXXXX.", "..XXX..", "...X..."], INNEN = [".......", ".XX.XX.", ".XXXXX.", ".XXXXX.", "..XXX..", "...X...", "......."], GLANZ = [".......", ".X.....", ".X.....", ".......", ".......", ".......", "......."];
const pixel = (z, p, d) => z.flatMap((zeile, y) => [...zeile.matchAll(/X+/g)].map((m) => [(m.index - zeile.length / 2) * p, (y - z.length / 2) * p, -d / 2, m[0].length * p, p, d].map((v) => +v.toFixed(3))));
const herz = (from, to) => ({ on: "head", from, to, at: [0, -15.5, 0], parts: [teil("#b51f63", pixel(FORM, 1.15, 2)), teil("#ff5c9a", pixel(INNEN, 1.15, 2.6)), teil("#fff4ef", pixel(GLANZ, 1.15, 2.9))] });

// ------------------------------------------------------------------ Bewegung

/** Hüpfer von a bis b, h Pixel hoch. */
const bogen = (t, a, b, h) => (t <= a || t >= b ? 0 : 4 * h * ((t - a) / (b - a)) * (1 - (t - a) / (b - a)));
/** 1 zwischen a und b, mit weichen Rändern. */
const waehrend = (t, a, b) => { const f = (v) => { const c = Math.max(0, Math.min(1, v)); return c * c * (3 - 2 * c); }; return f((t - a) / 0.12) * f((b - t) / 0.12); };
/** Zeiten auf das Raster der Rechnung (120 je Sekunde): dann treffen die Schlüsselbilder genau. */
const raster = (liste) => liste.map(([t, ...rest]) => [Math.round(t * 120) / 120, ...rest]);
/** Kniebeuge mit dem Fuß unter der Hüfte: [Zeit, Grad, Spreizen, Kurve] → rechter, linker Oberschenkel und Knie. */
const hocke = (liste) => [1, -1].map((s) => liste.map(([t, g, z, k]) => [t, -g, 0, s * z, ...(k ? [k] : [])])).concat([liste.map(([t, g, , k]) => [t, 2 * g, 0, ...(k ? [k] : [])])]);
const [STANDR, STANDL, STANDK] = hocke([[0, 2, 2], [0.18, 3, 2], [SCHRECK - 0.04, 22, 2, "out"], [0.48, 14, 15], [0.66, 12, 5, "out"], [0.76, 34, 4], [0.98, 16, 3], [1.3, 6, 2], [1.66, 14, 2]]);
const [ENDR, ENDL, ENDK] = hocke([[STEHT, 14, 4, "out"], [STEHT + 0.12, 42, 4], [6.62, 8, 4, "out"], [6.76, 6, 20], [6.9, 10, 5, "out"], [7.0, 26, 4], [7.2, 3, 3], [DAUER, 2, 2]]);

const RB = raster([...STANDR, [FALL, -4, 0, 2], [2.14, -14, 0, 3], [AUFPRALL, 2, 0, 5], [5.5, 2, 0, 6], [5.78, -96, 0, 4], [6.04, -40, 0, 2], ...ENDR]);
const RK = raster([...STANDK, [FALL, 6, 0], [2.14, 14, 0], [AUFPRALL, 2, 0], [5.5, 2, 0], [5.78, 96, 0], [6.04, 76, 0], ...ENDK]);
const LB = raster([...STANDL, [FALL, -6, 0, -2], [2.16, -44, 0, -4], [AUFPRALL + 0.04, -66, 0, -6], [2.56, -62, 0, -7, "in"], [2.8, 1, 0, -9], [3.55, 1, 0, -9, "out"], [3.63, -13, 0, -9, "in"], [3.72, 1, 0, -9], [5.5, 1, 0, -9], [5.78, -92, 0, -5], [6.04, -36, 0, -2], ...ENDL]);
const LK = raster([...STANDK, [FALL, 8, 0], [2.16, 12, 0], [AUFPRALL + 0.04, 16, 0], [2.56, 10, 0, "in"], [2.8, 2, 0], [3.55, 2, 0, "out"], [3.63, 14, 0, "in"], [3.72, 2, 0], [5.5, 2, 0], [5.78, 90, 0], [6.04, 70, 0], ...ENDK]);
/** Die Beine federn nicht: ihre Schlüsselbilder gehen unverändert in den Katalog (genauer als nachträglich angelegte). */
const spur = (bein, knie) => ({ keys: bein.map(([t, x, y, z, curve], i) => ({ t: +t.toFixed(3), rot: [x, y, z], bend: knie[i][1], ...(curve ? { curve } : {}) })) });

const plan = figur({
  dauer: DAUER, boden: "alles",
  rumpf: [
    [0, 0, null, 0, 0, 0, 0], [1.1, 0, null, 0, 0, 0, 0], [1.6, 0, null, 0, 2, 22, 0], [FALL - 0.06, 0, null, 0, 5, 26, 0, "in"],
    [AUFPRALL, 4, null, 3, -88, 64, 0], [5.5, 4, null, 3, -88, 64, 0], [5.74, 4, null, 3, -94, 64, 0, "out"],
    [STEHT - 0.06, 0, null, 0, 6, 0, 0], [DAUER, 0, null, 0, 0, 0, 0],
  ],
  taille: [
    [0, 0, 0, 0], [0.22, 5, 0, 0, "out"], [0.44, -14, 0, 0], [0.74, 16, 0, 0], [1.0, 8, 0, 0], [1.35, -20, 6, -5], [1.72, -14, 10, -8], [FALL, -4, 0, 0], [AUFPRALL, 0, 0, 0],
    [LUGT, 0, 0, 0], [LUGT + 0.4, 20, 0, 0], [ERTAPPT, 22, 0, 0, "in"], [LIEGT, 0, 0, 0], [5.5, 0, 0, 0], [5.78, 34, 0, 0], [6.05, 6, 0, 0], [STEHT + 0.12, 20, 0, 0], [6.6, -8, 0, 0], [7.1, 2, 0, 0], [DAUER, 0, 0, 0],
  ],
  kopf: [
    [0, 0, 0, 0], [0.16, 2, 14, 0], [0.3, 6, 16, 0, "out"], [0.46, -14, 0, 0], [0.78, 8, 0, 0], [1.0, 2, 0, 0], [1.35, -18, -14, 10], [1.75, -14, -16, 14], [FALL + 0.2, 16, 0, 0], [AUFPRALL, -2, 0, 0],
    [2.7, 0, -20, 0], [LUGT, 0, -20, 0], [LUGT + 0.3, 34, 4, 0], [4.54, 36, 6, 0], [4.72, 32, -44, 0], [ERTAPPT, 32, -44, 0, "in"], [LIEGT, 0, -20, 0], [5.5, 0, -20, 0], [5.8, 30, 0, 0], [STEHT + 0.1, 2, 0, 0], [6.6, -8, 0, -6], [6.95, -6, 0, 7], [DAUER, 0, 0, 0],
  ],
  // Hände immer außen herum, nie dicht an der Schulter vorbei: dort schlägt der Ellbogen um
  rh: [
    [0, -6, 11, -1], [0.24, -7.4, 9.6, -2], [0.36, -12.6, 4, -2], [0.5, -12, -3, -2], [0.66, -9, -1, -6], [0.84, -3.6, 0.4, -6.4], [1.04, -3.4, 0.6, -6.4], [1.34, -2, -6, -5.8], [1.8, -2, -6.2, -5.8], [2.04, -8, -5, -4],
    [AUFPRALL + 0.06, -12.4, 0, 0.5], [2.76, -12.4, 1, 0.6], [2.98, -9, 5, -5], [3.14, -3.2, 5.4, -4.4], [5.5, -3.2, 5.4, -4.4], [5.84, -7, 8, -5], [STEHT, -9, 8.6, -1], [6.44, -13, 3, -2], [6.64, -10.4, -5.2, -2], [6.98, -10, -5.4, -2], [7.14, -13, 3, -2], [7.32, -6, 11, -1], [DAUER, -6, 11, -1],
  ],
  lh: [
    [0, 6, 11, -1], [0.26, 7.4, 9.6, -2], [0.38, 12.6, 4, -2], [0.52, 12, -3, -2], [0.68, 9, -1, -6], [0.86, 3.6, 0.4, -6.4], [1.04, 3.4, 0.6, -6.4], [1.22, 9, 3, -6], [1.4, 12.6, 4, -2], [1.8, 12.8, 1, -1.4], [2.08, 11.4, -3, -3],
    [AUFPRALL + 0.04, 12.8, 2.4, 0.5], [2.6, 12.6, 4, 1.4], [5.5, 12.6, 4, 1.4], [5.84, 8, 8, -5], [STEHT, 9, 8.6, -1], [6.47, 13, 3, -2], [6.67, 10.4, -5.2, -2], [7.0, 10, -5.4, -2], [7.16, 13, 3, -2], [7.34, 6, 11, -1], [DAUER, 6, 11, -1],
  ],
  rb: RB, rk: RK, lb: LB, lk: LK,
  feder: { rumpf: false, rb: false, lb: false, rk: false, lk: false, taille: [6, 0.6], kopf: [5, 0.6], rh: [5.2, 0.6], lh: [5, 0.58] },
  genau: { rb: 20, lb: 20 },
  dazu: {
    hoehe: (t) => bogen(t, SCHRECK, 0.66, 5) + bogen(t, AUFPRALL, AUFPRALL + 0.17, 2.4) + bogen(t, AUFPRALL + 0.17, AUFPRALL + 0.27, 0.7) + bogen(t, AUF, STEHT, 9) + bogen(t, 6.62, 6.9, 4) + 0.9 * waehrend(t, AUFPRALL - 0.15, AUF),
  },
});

Object.assign(plan.tracks, { right_leg: spur(RB, RK), left_leg: spur(LB, LK) });

const play_dead = {
  id: "play_dead", names: { en_us: "Play dead", de_de: "Tot stellen" }, duration: DAUER, icon: 3.6, reward: "axolotl_play_dead",
  ...plan, textures,
  props: [
    kiemen(SCHRECK, 1.9, [28, 62, 96], 12, 32), kiemen(1.9, LUGT + 0.14, [66, 94, 120], 9), kiemen(LUGT + 0.14, LIEGT, [34, 66, 98], 4, 28), kiemen(LIEGT, AUF, [70, 98, 124], 7), kiemen(AUF, DAUER, [24, 58, 92], 12, 32),
    ruf(SCHRECK, 1.0), seerose(BLUME, AUF), herz(6.5, 7.3),
  ],
  sounds: [{ t: SCHRECK, sound: "pop" }, { t: 1.96, sound: "whoosh" }, { t: AUFPRALL, sound: "snow" }, { t: 2.8, sound: "step" }, { t: BLUME, sound: "pop" }, { t: LIEGT, sound: "step" }, { t: AUF, sound: "whoosh" }, { t: 6.5, sound: "chime" }],
  particles: [{ kind: "smoke", from: AUFPRALL, to: AUFPRALL + 0.12, at: [0, 6, 2], rate: 30, spread: 9 }, { kind: "heart", from: 6.45, to: 7.1, on: "head", at: [0, -10, 0], rate: 9, spread: 9 }],
};
export default [play_dead];
