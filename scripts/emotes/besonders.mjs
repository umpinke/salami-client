/** Verdiente Emotes: zwei aus dem Mystery-Bundle und „Frohe Weihnachten“. Alle drei brauchen `reward`. */
import { PI2, achteck, figur, teil, um } from "./werkzeug.mjs";

const RUHE_R = [0, 0, 5], RUHE_L = [0, 0, -5];
const TIEF = "#1b1030", DUNKEL = "#2c1a52", VIOLETT = "#6a35c9", HELL = "#a77bf3", CYAN = "#4fd6e8";
const rund = (v) => Math.round(v * 100) / 100;

// ------------------------------------------------------------------ Leerenschritt

/** Umriss, der nach einem Sprung kurz stehen bleibt: erst dicht, dann nur noch Splitter. */
const UMRISS = [[-7, 3, 1.6, 8], [-5.2, 1.4, 1.5, 9.4], [-3.4, -7.4, 1.5, 28], [-1.6, -8.6, 1.5, 31], [0.2, -7.8, 1.5, 32], [2, -8.4, 1.5, 29], [3.8, 1, 1.5, 11], [5.6, 2.6, 1.5, 8.4]];
const umriss = (dicht) => [
  { color: dicht ? DUNKEL : VIOLETT, boxes: UMRISS.map(([x, y, b, h], i) => (dicht ? [x, y, -0.9, b, h, 1.8] : [x + 0.55, y + h * (i % 2 ? 0.08 : 0.3), -0.2, 0.4, h * 0.62, 0.4])) },
  { color: dicht ? HELL : CYAN, boxes: UMRISS.map(([x, y, b, h], i) => (dicht ? [x + 0.5, y + (i % 3) * 1.5 - 1, -1.05, 0.35, h * 0.7, 2.1] : [x + 0.2, y + h * (i % 2 ? 0.5 : 0.12), 0.4, 0.22, h * 0.34, 0.22])) },
];
/** Ring am Boden aus Bogenstücken. */
const ring = (color, r, n, laenge, hoch, dick, y = 0) => Array.from({ length: n }, (_, i) => { const w = (i / n) * PI2; return teil(color, [um(0, 0, 0, laenge, hoch, dick)], { at: [rund(Math.sin(w) * r), y, rund(Math.cos(w) * r)], rot: [0, rund((w * 180) / Math.PI), 0] }); });
const LINKS = 15, RECHTS = -15, HOCH = 26;
const T1 = 0.5, T2 = 0.98, T3 = 1.44, AUF = 1.92;
const nachbild = (t, at) => [{ on: "body", from: t, to: t + 0.13, at, parts: umriss(true) }, { on: "body", from: t + 0.13, to: t + 0.27, at, parts: umriss(false) }];
const void_step = {
  id: "void_step", names: { en_us: "Void step", de_de: "Leerenschritt" }, duration: 3.3, icon: 1.55, reward: "mystery_void_step",
  ...figur({
    dauer: 3.3, kopfBasis: "none",
    // vor jedem Sprung kurz zusammenziehen, danach steht der Rumpf still, solange das Nachbild zu sehen ist
    rumpf: [
      [0, 0, null, 0, 0, 0, 0], [0.34, 0, null, 0, 24, 14, 0], [T1, 0, null, 0, 30, 18, 0, "hart"],
      [T1 + 0.01, LINKS, null, 0, 16, -34, 6], [T1 + 0.28, LINKS, null, 0, 14, -30, 5, "in"], [T2, LINKS, null, 0, 26, -10, 0, "hart"],
      [T2 + 0.01, RECHTS, null, 0, 12, 38, -8], [T2 + 0.28, RECHTS, null, 0, 10, 34, -7, "in"], [T3, RECHTS, null, 0, 26, 8, 0, "hart"],
      [T3 + 0.01, 0, HOCH, 0, -14, 0, 0], [T3 + 0.27, 0, HOCH + 2, 0, -18, 0, 0, "fall"], [AUF, 0, null, 0, 34, -12, 0, "out"], [2.3, 0, null, 0, 26, -10, 0], [2.75, 0, null, 0, -8, 0, 0], [3.2, 0, null, 0, 0, 0, 0],
    ],
    rb: [[0, 0, 0, 0], [0.4, -44, 0, 3], [T1, -48, 0, 3, "hart"], [T1 + 0.01, 30, 0, 6], [T1 + 0.3, 40, 0, 8], [T2, 10, 0, 4, "hart"], [T2 + 0.01, -46, 0, 8], [T2 + 0.3, -52, 0, 12], [T3, -40, 0, 4, "hart"], [T3 + 0.01, -80, 0, 6], [T3 + 0.3, -92, 0, 6], [AUF, -96, 0, 6, "out"], [2.3, -90, 0, 6], [2.75, -4, 0, 4], [3.2, 0, 0, 0]],
    lb: [[0, 0, 0, 0], [0.4, 16, 0, -3], [T1, 18, 0, -3, "hart"], [T1 + 0.01, -58, 0, -4], [T1 + 0.3, -64, 0, -8], [T2, -40, 0, -4, "hart"], [T2 + 0.01, 24, 0, -8], [T2 + 0.3, 34, 0, -12], [T3, 10, 0, -4, "hart"], [T3 + 0.01, 24, 0, -4], [T3 + 0.3, 34, 0, -5], [AUF, 26, 0, -5, "out"], [2.3, 22, 0, -5], [2.75, 6, 0, -4], [3.2, 0, 0, 0]],
    ra: [[0, ...RUHE_R], [0.4, -62, -44, 0], [T1, -66, -48, 0, "hart"], [T1 + 0.01, 30, 0, 30], [T1 + 0.3, 58, 0, 36], [T2, -20, -20, 10, "hart"], [T2 + 0.01, -84, 20, 0], [T2 + 0.3, -98, 34, 0], [T3, -50, -30, 0, "hart"], [T3 + 0.01, -140, 0, -10], [T3 + 0.3, -186, 0, -12, "in"], [AUF, -46, -10, 0, "out"], [2.3, -48, -10, 0], [2.75, -18, 0, 42], [3.2, ...RUHE_R]],
    la: [[0, ...RUHE_L], [0.4, -62, 44, 0], [T1, -66, 48, 0, "hart"], [T1 + 0.01, -80, -20, 0], [T1 + 0.3, -100, -30, 0], [T2, -50, 30, 0, "hart"], [T2 + 0.01, 30, 0, -30], [T2 + 0.3, 58, 0, -36], [T3, -20, 20, -10, "hart"], [T3 + 0.01, 10, 0, -70], [T3 + 0.3, 20, 0, -98], [AUF, 62, 0, -52, "out"], [2.3, 56, 0, -48], [2.75, -18, 0, -42], [3.2, ...RUHE_L]],
    kopf: [[0, 0, 0, 0], [0.4, 18, 0, 0], [T1, 20, 0, 0], [T1 + 0.05, -10, 26, 0], [T2, -10, 10, 0], [T2 + 0.05, -8, -30, 0], [T3, -10, -6, 0], [T3 + 0.1, 24, 0, 0], [AUF, 10, 8, 0], [2.3, -24, 8, 0], [2.75, 2, 0, 0], [3.2, 0, 0, 0]],
    feder: { rumpf: false, ra: [6, 0.5], la: [6, 0.5], rb: [8, 0.7], lb: [8, 0.7] },
  }),
  props: [
    ...nachbild(T1, [-LINKS, 0, 0]), ...nachbild(T2, [LINKS - RECHTS, 0, 0]), ...nachbild(T3, [RECHTS, HOCH, 0]),
    { on: "body", from: AUF, to: AUF + 0.1, at: [0, 17.5, 0], rot: [-34, 0, 0], parts: ring(CYAN, 8, 12, 4, 0.8, 1.3) },
    { on: "body", from: AUF + 0.1, to: AUF + 0.26, at: [0, 17.5, 0], rot: [-33, 0, 0], parts: [...ring(HELL, 14.5, 14, 5.6, 0.5, 0.9), ...ring(VIOLETT, 12, 12, 3, 0.3, 0.5)] },
  ],
  particles: [{ kind: "portal", from: 0.1, to: 3, at: [0, 8, 0], rate: 34, spread: 6 }, { kind: "enchant", from: 0, to: 0.5, at: [0, 6, 0], rate: 30, spread: 9 }, { kind: "soul", from: AUF, to: AUF + 0.35, at: [0, 20, 0], rate: 40, spread: 10 }, { kind: "smoke", from: AUF, to: AUF + 0.25, at: [0, 20, 0], rate: 30, spread: 9 }],
  sounds: [{ t: T1, sound: "portal" }, { t: T2, sound: "whoosh" }, { t: T3, sound: "portal" }, { t: AUF, sound: "boom" }],
};

// ------------------------------------------------------------------ Schweben

/** Splitter: dunkler Kristall mit hellem Kern. */
const splitter = (w, r, y, g, kipp) => ({ at: [rund(Math.sin(w) * r), y, rund(Math.cos(w) * r)], rot: [kipp, rund((w * 180) / Math.PI), kipp / 2], color: DUNKEL, boxes: [um(0, 0, 0, 1.5 * g, 4.4 * g, 1.1 * g), um(0, 0, 0, 0.9 * g, 6.4 * g, 0.7 * g)], parts: [teil(CYAN, [um(0, 0, 0, 0.45 * g, 3 * g, 1.3 * g)]), teil(VIOLETT, [um(0, 0, 0, 1.7 * g, 1 * g, 0.7 * g)])] });
const KREIS = [0, 1, 2, 3, 4, 5, 6].map((i) => splitter((i / 7) * PI2 + 0.45, 12.5, [6, 14, 2, 11, 5, 15, 9][i], [1, 0.75, 0.8, 1.05, 0.7, 0.9, 0.8][i], [14, -12, 9, -16, 12, -8, 16][i]));
const RUNEN = [...ring(VIOLETT, 8.4, 12, 3.4, 0.25, 0.45), ...ring(CYAN, 5.6, 6, 2.6, 0.22, 0.35), ...ring(HELL, 7, 6, 0.6, 0.24, 1.6)];
const WIEGE = (t, tempo, versatz = 0) => (t < 1.4 ? 0 : Math.min(1, (t - 1.4) / 1.2) * Math.sin(((t - 1.4) / tempo + versatz) * PI2));
const levitate = {
  id: "levitate", names: { en_us: "Levitate", de_de: "Schweben" }, loop: true, icon: 2.4, reward: "mystery_levitate",
  ...figur({
    lang: 15, kopfBasis: "none",
    // die Brust zieht nach oben, Kopf, Arme und Beine hängen hinterher
    rumpf: [[0, 0, 0, 0, 0, 0, 0], [0.5, 0, 0, 0, 20, 0, 0], [1.05, 0, 0, 0, -24, 0, 0], [1.9, 0, 0, 0, -9, 14, 0], [2.6, 0, 0, 0, -6, 34, 0, "linear"], [15, 0, 0, 0, -6, 405, 0]],
    hoehe: [[0, null], [0.62, null], [1.8, 14.5], [2.6, 13], [15, 13]],
    rb: [[0, 0, 0, 0], [0.5, -34, 0, 3], [0.9, 24, 0, 2], [1.5, 30, 0, 3], [2.4, 6, 0, 4], [15, 6, 0, 4]],
    lb: [[0, 0, 0, 0], [0.5, 8, 0, -3], [0.9, 28, 0, -2], [1.5, 34, 0, -3], [2.4, 24, 0, -4], [15, 24, 0, -4]],
    ra: [[0, ...RUHE_R], [0.5, -56, -34, 0], [1, 30, 0, 14], [1.6, 14, 0, 34], [2.4, -14, 0, 56], [15, -14, 0, 56]],
    la: [[0, ...RUHE_L], [0.5, -56, 34, 0], [1, 30, 0, -14], [1.6, 14, 0, -34], [2.4, -14, 0, -56], [15, -14, 0, -56]],
    kopf: [[0, 0, 0, 0], [0.5, 26, 0, 0], [1.1, -28, 0, 0], [2, -16, 0, 0], [2.8, -8, 0, 0], [15, -8, 0, 0]],
    feder: { rumpf: [2.6, 0.7], ra: [2.4, 0.5], la: [2.4, 0.5], rb: [2.4, 0.5], lb: [2.4, 0.5], kopf: [3, 0.6] },
    dazu: {
      hoehe: (t) => 1.5 * WIEGE(t, 3.4), ra: (t) => [4 * WIEGE(t, 3.4, -0.2), 0, 7 * WIEGE(t, 3.4, -0.25)], la: (t) => [4 * WIEGE(t, 3.4, -0.28), 0, -7 * WIEGE(t, 3.4, -0.32)],
      rb: (t) => [5 * WIEGE(t, 3.4, -0.3), 0, 0], lb: (t) => [5 * WIEGE(t, 3.4, -0.42), 0, 0], kopf: (t) => [3 * WIEGE(t, 3.4, -0.15), 5 * WIEGE(t, 6.8), 0],
    },
    genau: { ra: 1.1, la: 1.1, rb: 0.8, lb: 0.8, kopf: 0.8, rumpf: 1.2 },
  }),
  props: [
    { on: "body", from: 0.7, to: 0.84, at: [0, 9, 0], scale: 0.35, parts: KREIS.map((p) => ({ ...p, at: [p.at[0], p.at[1] - 9, p.at[2]] })) },
    { on: "body", from: 0.84, to: 0.98, at: [0, 9, 0], scale: 0.7, parts: KREIS.map((p) => ({ ...p, at: [p.at[0], p.at[1] - 9, p.at[2]] })) },
    { on: "body", from: 0.98, parts: KREIS },
    { on: "body", from: 1.05, to: 1.2, at: [0, 29, 0], scale: 0.5, parts: RUNEN },
    { on: "body", from: 1.2, at: [0, 29, 0], parts: RUNEN },
  ],
  particles: [{ kind: "enchant", from: 0, to: 0.8, at: [0, 8, 0], rate: 36, spread: 9 }, { kind: "portal", from: 0.6, at: [0, 12, 0], rate: 16, spread: 9 }, { kind: "soul", from: 1.1, at: [0, 28, 0], rate: 7, spread: 6 }],
  sounds: [{ t: 0.55, sound: "portal" }, { t: 1.1, sound: "chime" }],
};

// ------------------------------------------------------------------ Frohe Weihnachten

const SCHRIFT = {
  M: ["101", "111", "111", "101", "101"], E: ["111", "100", "110", "100", "111"], R: ["110", "101", "110", "101", "101"], Y: ["101", "101", "010", "010", "010"], C: ["011", "100", "100", "100", "011"],
  H: ["101", "101", "111", "101", "101"], I: ["111", "010", "010", "010", "111"], S: ["011", "100", "010", "001", "110"], T: ["111", "010", "010", "010", "010"], A: ["010", "101", "111", "101", "101"],
};
/** Wort aus Würfeln: Reihen und Spalten zu möglichst wenigen Rechtecken zusammengefasst. */
function wort(text, oben, z, p, hinten) {
  const zeilen = Array.from({ length: 5 }, (_, y) => [...text].map((c) => SCHRIFT[c][y]).join("0").split(""));
  const breite = zeilen[0].length, boxen = [];
  for (;;) {
    let beste = null;
    for (let y = 0; y < 5; y++) for (let x = 0; x < breite; x++) {
      if (zeilen[y][x] !== "1") continue;
      for (const [b, h] of [[1, 5], [1, 4], [1, 3], [1, 2], [3, 1], [2, 1], [1, 1]]) {
        const frei = Array.from({ length: h }, (_, j) => Array.from({ length: b }, (_, i) => zeilen[y + j]?.[x + i])).flat().every((v) => v === "1");
        if (frei && (!beste || b * h > beste[2] * beste[3])) beste = [x, y, b, h];
      }
    }
    if (!beste) break;
    const [x, y, b, h] = beste;
    for (let j = 0; j < h; j++) for (let i = 0; i < b; i++) zeilen[y + j][x + i] = "0";
    const links = -((breite * p) / 2) + x * p;
    boxen.push([hinten ? -(links + b * p) : links, oben + y * p, z, b * p, h * p, 0.35].map((v) => Math.round(v * 1000) / 1000));
  }
  return boxen;
}
const VORN = -1.4, HINTEN = 1.05;
const TAFEL = [
  teil("#8a5a34", [um(-6.6, -12, 0, 1.1, 9.6, 1.1), um(6.6, -12, 0, 1.1, 9.6, 1.1)]),
  teil("#14472c", [um(0, -21.4, 0, 24.6, 11, 1.9)]),
  teil("#c4212f", [um(0, -16.2, 0, 25.8, 1, 2.4), um(0, -26.6, 0, 25.8, 1, 2.4), um(-12.5, -21.4, 0, 1, 11.4, 2.4), um(12.5, -21.4, 0, 1, 11.4, 2.4)]),
  teil("#f6f9ff", [um(0, -27.4, 0, 26.4, 0.9, 2.9), um(-7.4, -28, 0, 7, 0.7, 2.4), um(5.6, -28, 0, 9.4, 0.7, 2.4), um(6.4, -28.5, 0, 4, 0.5, 1.8), um(-10.4, -26.5, -0.2, 1.6, 1.4, 2.6), um(3.4, -26.6, -0.2, 1.3, 1.1, 2.6), um(10.2, -26.4, -0.2, 1.8, 1.7, 2.6), um(-3, -26.6, 0.2, 1.4, 1.2, 2.6)]),
  teil("#ff5a66", [-10.8, -3.6, 3.6, 10.8].map((x) => um(x, -16.2, 0, 0.9, 1.3, 3))), teil("#7be0f0", [-7.2, 0, 7.2].map((x) => um(x, -16.2, 0, 0.9, 1.3, 3))),
];
const seite = (z, hinten) => [teil("#fdf6ea", wort("MERRY", -25.3, z, 0.74, hinten)), teil("#ffffff", wort("CHRISTMAS", -20.9, z, 0.64, hinten))];
const merry_christmas = {
  id: "merry_christmas", names: { en_us: "Merry Christmas", de_de: "Frohe Weihnachten" }, loop: true, icon: 0.6, reward: "xmas2026",
  ...figur({
    takt: 2.4,
    // zwei Seitkicks, dann zwei Sprünge auf der Stelle
    rumpf: [
      [0, 2, null, 0, 3, 0, 5, "out"], [0.3, 1.6, 2.2, 0, -3, -8, 8, "in"], [0.6, -2, null, 0, 3, 0, -5, "out"], [0.9, -1.6, 2.2, 0, -3, 8, -8, "in"],
      [1.2, 0, null, 0, 9, 0, 0, "hoch"], [1.48, 0, 7, 0, -5, 0, 0, "fall"], [1.76, 0, null, 0, 8, 0, 0, "hoch"], [2.02, 0, 5, 0, -5, 0, 0, "fall"], [2.26, 0, null, 0, 6, 0, 2],
    ],
    rb: [[0, 0, 0, 8], [0.3, -8, 0, 42], [0.6, 0, 0, 0], [0.9, 0, 0, -8], [1.2, -34, 0, 3], [1.48, 16, 0, 16], [1.76, 24, 0, 3], [2.02, -20, 0, 14], [2.26, -10, 0, 4]],
    lb: [[0, 0, 0, 0], [0.3, 0, 0, 8], [0.6, 0, 0, -8], [0.9, -8, 0, -42], [1.2, 24, 0, -3], [1.48, -20, 0, -16], [1.76, -34, 0, -3], [2.02, 16, 0, -14], [2.26, 6, 0, -4]],
    ra: [[0, -178, 0, -8], [1.2, -174, 0, -8], [1.48, -182, 0, -8], [1.76, -174, 0, -8], [2.02, -182, 0, -8]],
    la: [[0, -178, 0, 8], [1.2, -174, 0, 8], [1.48, -182, 0, 8], [1.76, -174, 0, 8], [2.02, -182, 0, 8]],
    kopf: [[0, 6, 0, -8], [0.3, -6, 10, -12], [0.6, 6, 0, 8], [0.9, -6, -10, 12], [1.2, 12, 0, 0], [1.48, -14, 0, 0], [1.76, 10, 0, 0], [2.02, -12, 0, 0], [2.26, 6, 0, -4]],
    feder: { ra: [6, 0.8], la: [6, 0.8], rb: [7, 0.6], lb: [7, 0.6] },
  }),
  props: [{ on: "body", parts: TAFEL }, { on: "body", parts: seite(VORN, false) }, { on: "body", parts: seite(HINTEN, true) }],
  particles: [{ kind: "snow", at: [0, -30, 0], rate: 26, spread: 15 }],
  sounds: [{ t: 0.1, sound: "bell" }, { t: 1.2, sound: "bell" }, { t: 2.5, sound: "bell" }, { t: 3.6, sound: "bell" }],
};

export default [void_step, levitate, merry_christmas];
