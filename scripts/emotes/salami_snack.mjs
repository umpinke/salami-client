/**
 * Salami-Pause: hinter dem Rücken hervorgezaubert (dabei wirbelt sie einmal durch die Hand), stolz gezeigt, daran geschnuppert, zweimal
 * herzhaft abgebissen (Kopf und Hand ziehen auseinander), im Wiegeschritt gekaut mit der Hand auf dem Bauch – und zum Schluss ein
 * Küsschen von den Fingerspitzen, während der Rest wieder hinter dem Rücken verschwindet.
 *
 * Die Salami steckt in der rechten Faust. `beiss` rechnet aus, wo die Hand sein muss, damit ihr Anschnitt genau am Mund ist.
 */
import { dreh, winkel } from "./gelenk.mjs";
import { bewege, halte } from "./guitar_solo.mjs";
import { achteck, bild, teil, um } from "./werkzeug.mjs";

// ------------------------------------------------------------------ Zeiten

const DA = 0.22, VORN = 0.4, NASE = 0.98, BISS1 = 1.68, BISS2 = 2.7, KUSS = 3.66, AUF = 3.92, WEG = 4.46, DAUER = 4.85;

// ------------------------------------------------------------------ Salami

const textures = {
  leer: bild({ a: "#7a1a22" }, ["."], { fit: true }),
  haut: bild({ a: "#8b212b", b: "#94272f", c: "#811c26", d: "#a23a40", e: "#8f242d", w: "#b8706c" }, ["abecadbe", "cadbeabc", "beacbwad", "adbecabe", "ebcadbea", "cwabebdc"], { texel: 0.6 }),
  anschnitt: bild({ k: "#6d1520", r: "#b8353f", d: "#9a2630", h: "#c94a50", f: "#f4dfcc", g: "#e6bda9" }, ["..kkkk..", ".krrfrk.", "krfrhrdk", "krhrgfrk", "kfrdrrrk", "krgfrhfk", ".krrfrk.", "..kkkk.."], { fit: true }),
  biss: bild({ k: "#7a1a24", r: "#a92f39", d: "#8b222c", h: "#d05a5e", f: "#f4dfcc", g: "#e6bda9" }, ["..kkkk..", ".kdrdhk.", "kdfrhrfk", "krdhgrdk", "khrdrdrk", "kdfhdfrk", ".kdrgdk.", "..kkkk.."], { fit: true }),
  papier: bild({ w: "#f3ead9", v: "#e0d3bc", r: "#c4212f", d: "#9c1a26", g: "#e0a83c" }, ["ggggggg", "rrrdrrr", "wrwrwrw", "wwrrrww", "vwrwrwv", "rrrdrrr", "ggggggg"], { fit: true }),
};
const R = 1.75, FUSS = 3.3, ohne = (...weg) => Object.fromEntries(weg.map((s) => [s, "leer"]));
/** Achse y, unten (y+) die Schnur, oben der Anschnitt bei y = −l; die Faust sitzt bei 0. */
const wurst = (l, gebissen) => [
  ...achteck("#8b212b", [0, (FUSS - l) / 2, 0], R, FUSS + l, "y", { texture: { all: "haut", ...ohne("top", "bottom") } }),
  teil("#b8353f", [[-R, -l - 0.06, -R, 2 * R, 0.14, 2 * R]], { texture: { ...ohne("front", "back", "left", "right", "bottom"), top: gebissen ? "biss" : "anschnitt" } }),
  // am Rand steht nach dem Biss noch Wurst
  ...(gebissen ? [teil("#8b212b", [[-R + 0.2, -l - 0.9, 0.5, 1.2, 1, 1], [0.3, -l - 0.55, 0.9, 1.2, 0.7, 0.7], [-0.9, -l - 1.2, 0.85, 1.3, 1.3, 0.8]], { texture: { all: "haut", top: "biss" } })] : []),
  ...achteck("#f3ead9", [0, 2.35 - 5.6, 0], R + 0.08, 1.9, "y", { texture: { all: "papier", ...ohne("top", "bottom") } }),
  ...achteck("#7a1a24", [0, FUSS + 0.2, 0], 1.2, 0.5, "y"), ...achteck("#c9ced8", [0, FUSS + 0.55, 0], 0.62, 0.35, "y"),
  teil("#efe4d3", [um(0, FUSS + 1.3, 0, 0.28, 1.3, 0.28), um(0, FUSS + 1.9, 0.5, 0.28, 0.28, 1.1), um(0, FUSS + 1.4, 0.95, 0.28, 1.1, 0.28)]),
];
const KIPP = 78, HALT = { on: "right_arm", at: [-1, 8, 0], rot: [KIPP, 0, 0] };
const LANG = [8.2, 6.5, 4.9];
/** Punkt auf der Salami, `l` Pixel über der Faust, im Raum des Unterarms. */
const auf = (l) => dreh(winkel(HALT.rot), [0, -l, 0]).map((v, i) => v + HALT.at[i]);

// ------------------------------------------------------------------ Haltungen

const RUHE_R = [-6.1, 10.7, -1], RUHE_L = [6.1, 10.7, -1];
const ELLBOGEN = [-1, 0.45, -0.15];
/** Hinter dem Rücken: Hand neben dem Kreuz, Ellbogen nach außen. */
const HINTEN = [-2.6, 8.2, 5.4], HINTEN_ELLE = [-1, 0, 0.4], SEITE = [-9.8, 7, 0];
const mund = (kopf, vor = 4) => dreh(winkel(kopf), [0, -1.5, -vor]);
const beiss = (kopf, l, vor) => halte("right_arm", mund(kopf, vor), auf(l), ELLBOGEN);
const K_NASE = [4, 6, -4], K_NASE2 = [2, -14, 3], K1 = [-2, -14, 2], K2 = [0, -12, 6];
const NASE_ELLE = [-1, 0.12, -0.15], nase = (kopf, l) => halte("right_arm", dreh(winkel(kopf), [0, 0.2, -6.1]), auf(l), NASE_ELLE);
/** Geschnuppert wird wie an einer Zigarre: die Salami zieht der Länge nach unter der Nase vorbei, der Kopf folgt ihr. */
const NASEN = nase(K_NASE, 5), NASEN2 = nase(K_NASE2, 8.6), B1 = beiss(K1, LANG[0] - 0.7), B2 = beiss(K2, LANG[1] - 0.7);
const ZEIGT = [-8.8, 6, -6.2], ZEIGT_ELLE = [0.4, 0.8, 0.9], KAUT = [-8.9, 6.6, -5.9], BAUCH = [1, 7.2, -6.5];
/** Küsschen: Die Fingerspitzen (Innenkante der Hand) liegen an den Lippen, der Unterarm kommt von unten vorn, das Gesicht bleibt frei. */
const K_KUSS = [-4, 8, -3], KUSS_ELLE = [0.7, 0.8, -0.6], kuss = (vor) => halte("left_arm", dreh(winkel(K_KUSS), [0.4, -1.1, -4.3 - vor]), [1, 10, -1.6], KUSS_ELLE), LIPPEN = kuss(0.35);
const neben = (p, d) => p.map((v, i) => v + d[i]);
/** Beide Male wird gekaut: der Kopf kreist, die Hüfte wiegt von einem Bein aufs andere. */
const KAUZEIT = [[1.94, 2.5], [2.96, 3.5]], KAUHZ = 2.6;
const kauen = (hz, amp, art = Math.sin) => (t) => { const z = KAUZEIT.find(([a, b]) => t > a && t < b); if (!z) return amp.map(() => 0); const f = Math.min(1, (t - z[0]) * 8, (z[1] - t) * 8), w = (t - z[0]) * 2 * Math.PI * hz; return amp.map((v, i) => v * f * (i ? Math.sin(w / 2) : art(w))); };
/** Die Hand reibt den Bauch im Kreis. */
const reiben = (t) => { const f = Math.max(0, Math.min(1, (t - 2.02) * 6, (2.5 - t) * 8)), g = Math.max(0, Math.min(1, (t - 3.02) * 6, (3.42 - t) * 8)), w = (t - 2.02) * Math.PI * 2 * 1.9; return [1.5 * (f + g) * Math.cos(w), 1.1 * (f + g) * Math.sin(w), 0]; };

const salami_snack = {
  id: "salami_snack", names: { en_us: "Salami break", de_de: "Salami-Pause" }, duration: DAUER, icon: BISS1 - 0.08,
  textures,
  ...bewege({
    dauer: DAUER,
    ort: [[0, 0, 0], [0.18, 0.7, 0.3], [0.46, -0.8, -0.2], [0.8, -0.8, 0], [NASE, -0.2, 0.2], [1.42, 0, 0.7], [BISS1, 0, -0.6], [1.86, 0.9, 0.3], [2.04, 2, 0], [2.3, -1.9, 0.1], [2.5, -0.4, 0.5], [BISS2, 0, -0.7], [2.88, 0.6, 0.4], [3.06, -2, 0], [3.44, -1.8, 0.2], [KUSS, 0.2, 0.3], [AUF, -0.6, -0.3], [4.2, -0.6, -0.2], [WEG, 0.5, 0.2], [4.74, 0, 0]],
    hoehe: [[0, 12.0], [0.17, 11.1], [0.46, 12.0], [0.8, 12.04], [NASE + 0.08, 12.0], [1.42, 12.05], [BISS1, 10.6, "out"], [1.88, 12.1], [2.04, 11.6], [2.17, 12.1], [2.3, 11.6], [2.5, 12.1], [BISS2, 10.3, "out"], [2.9, 12.1], [3.06, 11.6], [3.44, 12.1], [KUSS, 10.9], [KUSS + 0.1, 10.8], [AUF + 0.06, 12.0], [4.2, 12.05], [WEG, 11.35], [4.74, 12.0]],
    rumpf: [[0, 0, 0, 0], [0.18, 3, -16, 0], [0.46, -3, 12, 0], [0.8, -2, 10, -2], [NASE, 0, 6, 0], [1.42, -5, 4, 0], [BISS1, 6, -2, 0, "out"], [1.86, -4, 6, 2], [2.04, -2, 6, 5], [2.3, -2, 6, -5], [2.5, -5, 4, -1], [BISS2, 8, 1, 0, "out"], [2.88, -5, 8, 1], [3.06, -3, 6, -5], [3.44, -3, 4, -5], [KUSS, 5, 8, 0], [AUF, -5, -6, 0], [4.2, -4, -5, 0], [WEG, 1, -12, 0], [4.76, 0, 0, 0]],
    taille: [[0, 0, 0, 0], [0.2, 6, -20, -4], [0.48, -6, 12, 3], [0.82, -3, 8, 4], [NASE + 0.04, 3, 4, 0], [1.24, 1, 4, 0], [1.44, -10, 4, 0], [BISS1 + 0.01, 10, -6, 0, "out"], [1.92, -6, 10, -3], [2.08, 0, 6, -9], [2.34, 1, 5, 9], [2.52, -8, 4, 1], [BISS2 + 0.01, 12, -3, 0, "out"], [2.94, -9, 12, -3], [3.1, -6, 6, 10], [3.46, -7, 4, 8], [KUSS + 0.01, 13, 10, 0], [AUF + 0.03, -12, -10, -2], [4.2, -10, -9, -2], [WEG + 0.02, 3, -16, -3], [4.78, 0, 0, 0]],
    kopf: [[0, 0, 0, 0], [0.2, 8, -22, 0], [0.48, -2, -18, 6], [0.62, -5, -12, 8], [0.8, 0, -16, 5], [NASE - 0.04, ...K_NASE], [NASE + 0.02, ...K_NASE], [NASE + 0.28, ...K_NASE2], [1.42, -17, -5, 4], [1.5, -14, -6, 2], [BISS1 - 0.03, ...K1], [BISS1 + 0.04, ...K1, "out"], [1.92, -8, 12, 5], [2.2, 0, 4, 2], [2.5, -12, -4, 0], [BISS2 - 0.03, ...K2], [BISS2 + 0.04, ...K2, "out"], [2.92, -14, 14, 6], [3.2, -13, 5, 6], [3.44, -13, 0, -5], [KUSS - 0.02, ...K_KUSS], [KUSS + 0.12, ...K_KUSS, "out"], [AUF + 0.06, -14, 12, -6], [4.22, -10, 10, -6], [WEG, 2, 2, 0], [4.76, 0, 0, 0]],
    rh: [
      [0, ...RUHE_R], [0.09, -8.4, 9.4, 2.4, "linear"], [0.18, ...HINTEN], [0.22, ...HINTEN], [0.35, ...SEITE, "linear"], [0.52, ...neben(ZEIGT, [0, -1.8, -0.4])], [0.66, ...neben(ZEIGT, [0, 0.6, 0.2])], [0.82, ...ZEIGT], [NASE - 0.04, ...NASEN], [NASE + 0.04, ...NASEN], [NASE + 0.3, ...NASEN2], [1.46, -6.6, 3.6, -7.6], [BISS1 - 0.03, ...B1], [BISS1 + 0.04, ...B1, "out"],
      [1.9, ...neben(KAUT, [-0.2, -2.4, -0.7])], [2.1, ...neben(KAUT, [0, 0.4, 0])], [2.32, ...neben(KAUT, [-0.2, -0.5, 0])], [2.54, -6.8, 3.4, -7.4], [BISS2 - 0.03, ...B2], [BISS2 + 0.04, ...B2, "out"], [2.92, ...neben(KAUT, [-0.2, -2, -0.6])], [3.12, ...neben(KAUT, [0, 0.4, 0])], [3.46, ...neben(KAUT, [0, -0.3, 0])], [KUSS, -8.6, 7, -5.8], [AUF + 0.04, -9.4, 4.4, -6.2], [4.18, -9.3, 4.9, -6], [4.33, ...SEITE], [WEG, ...HINTEN], [WEG + 0.08, ...HINTEN], [4.68, -8.2, 9.6, 1.6], [DAUER, ...RUHE_R],
    ],
    rhin: [[0, -0.2, 0, 1], [0.16, ...HINTEN_ELLE], [DA, ...HINTEN_ELLE], [0.34, -1, 0.3, 0.6], [0.48, ...ZEIGT_ELLE], [0.8, ...ZEIGT_ELLE], [NASE - 0.02, ...NASE_ELLE], [NASE + 0.3, ...NASE_ELLE], [1.5, ...ELLBOGEN], [BISS1 + 0.05, ...ELLBOGEN], [1.9, ...ZEIGT_ELLE], [2.34, ...ZEIGT_ELLE], [2.54, ...ELLBOGEN], [BISS2 + 0.05, ...ELLBOGEN], [2.92, ...ZEIGT_ELLE], [4.18, ...ZEIGT_ELLE], [4.33, -1, 0.3, 0.6], [WEG - 0.02, ...HINTEN_ELLE], [WEG + 0.08, ...HINTEN_ELLE], [4.8, -0.2, 0, 1]],
    lh: [
      [0, ...RUHE_L], [0.18, 7, 9.6, -2.8], [0.5, 7, 8.2, 0.8], [0.84, 7.1, 8.8, 0], [NASE + 0.1, 7.2, 8.2, -1], [1.42, 7.2, 7, -2], [BISS1 + 0.02, 7, 8.6, -3], [1.86, 6.4, 7.2, -4.6], [2.04, ...BAUCH], [2.5, ...BAUCH], [BISS2, 6.6, 7, -4.6], [2.86, 6, 7, -5], [3.04, ...BAUCH], [3.38, ...BAUCH],
      [KUSS - 0.16, ...kuss(2.6)], [KUSS - 0.02, ...LIPPEN], [KUSS + 0.12, ...LIPPEN, "out"], [AUF - 0.02, 5.4, 0.4, -8.6], [AUF + 0.08, 9.8, -3.4, -6.4], [4.2, 9.6, -2.4, -6], [4.5, 7.4, 7.4, -3], [4.8, ...RUHE_L],
    ],
    lhin: [[0, 0.2, 0, 1], [0.4, 0.8, 0.3, 0.6], [1.66, 0.9, 0.3, 0.4], [3.38, 0.9, 0.4, 0.3], [KUSS - 0.16, ...KUSS_ELLE], [KUSS + 0.12, ...KUSS_ELLE], [AUF + 0.02, 0.8, 0.8, 0.1], [4.2, 0.7, 0.8, 0.2], [4.76, 0.2, 0, 1]],
    fr: [[0, -1.9, 0, 0], [0.18, -1.9, 0, 0], [0.28, -2.6, 1, 0.5], [0.38, -3.3, 0, 0.8], [4.4, -3.3, 0, 0.8], [4.52, -2.6, 1, 0.7], [4.64, -1.9, 0, 0]],
    fl: [[0, 1.9, 0, 0], [0.3, 1.9, 0, 0], [0.4, 2.6, 1, -0.4], [0.5, 3.2, 0, -0.7], [3.06, 3.2, 0, -0.7], [3.14, 3.2, 0.9, -0.7], [3.24, 3.2, 0, -0.7], [4.5, 3.2, 0, -0.7], [4.62, 2.6, 1, -0.4], [4.74, 1.9, 0, 0]],
    dazu: { kopf: (t) => { const k = kauen(KAUHZ, [8, 4, 5])(t), s = t > NASE && t < 1.26 ? 2.5 * Math.abs(Math.sin(((t - NASE) * Math.PI) / 0.14)) : 0; return [k[0] - s, k[1], k[2]]; }, lh: reiben, taille: kauen(KAUHZ, [2, 0, 0]), rh: (t) => (t > 2.9 ? kauen(KAUHZ, [0, 0.8, 0])(t) : [0, 0, 0]) },
    feder: { rh: [9, 0.85], kopf: [6, 0.75] }, wichtig: { left_leg: (t) => (t > 2.5 && t < 3 ? 2 : 1), right_leg: (t) => (t > 3.74 && t < 3.98 ? 1.8 : 1), right_arm: (t) => (t < 0.45 ? 1.6 : 1) },
  }),
  props: [
    // hervor und wieder weg: die Salami liegt erst am Unterarm entlang und dreht sich dann in der Faust
    ...[[168, DA, 0.34], [138, 0.34, 0.37], [108, 0.37, VORN]].map(([g, from, to]) => ({ ...HALT, rot: [g, 0, 0], from, to, parts: wurst(LANG[0]) })),
    { ...HALT, from: VORN, to: BISS1, parts: wurst(LANG[0]) }, { ...HALT, from: BISS1, to: BISS2, parts: wurst(LANG[1], true) }, { ...HALT, from: BISS2, to: 4.32, parts: wurst(LANG[2], true) },
    ...[[122, 4.32, 4.37], [168, 4.37, WEG + 0.04]].map(([g, from, to]) => ({ ...HALT, rot: [g, 0, 0], from, to, parts: wurst(LANG[2], true) })),
  ],
  particles: [
    { kind: "spark", from: DA, to: 0.52, on: "right_arm", at: [-1, 8, -3], rate: 28, spread: 4 }, { kind: "spark", from: WEG - 0.02, to: WEG + 0.1, on: "right_arm", at: [-1, 8, 0], rate: 40, spread: 3 },
    { kind: "heart", from: 3.06, to: 3.48, on: "head", at: [0, -9, 0], rate: 7, spread: 4 }, { kind: "heart", from: AUF - 0.08, to: AUF + 0.1, on: "left_arm", at: [1, 10, 0], rate: 30, spread: 4 },
  ],
  sounds: [{ t: DA, sound: "pop" }, { t: BISS1, sound: "eat" }, { t: 2.12, sound: "eat" }, { t: BISS2, sound: "eat" }, { t: 3.12, sound: "eat" }, { t: AUF - 0.06, sound: "chime" }, { t: WEG - 0.12, sound: "whoosh" }],
};

export default [salami_snack];
