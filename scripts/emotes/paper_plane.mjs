/**
 * Papierflieger: Ein Blatt mit roter Fünf – kurz überflogen, dann vor der Brust gefaltet: zusammenklappen, Falz glatt streichen, Flügel ausziehen. Die Linke
 * hebt ihn prüfend vor die Augen, die Rechte übernimmt. Gezielt wird wie beim Dart mit ausgestrecktem linken Arm und zwei Probeschwüngen; der Wurf geht vom
 * hinteren Bein über Hüfte, Brust und Ellbogen in die Hand. Zum Schluss schaut er ihm mit der Hand über den Augen nach und reißt die Faust herunter: fliegt!
 *
 * Ab dem Falzen hängt das Papier an einer Hand und bleibt darin fest: Handpunkte und Ellbogen sind so gewählt, dass die Nase trotzdem nach vorn zeigt.
 */
import { dreh, mal, punkt, um as quer, winkel, winkelAus } from "./gelenk.mjs";
import { armlage, bewege } from "./guitar_solo.mjs";
import { bild, teil, um } from "./werkzeug.mjs";

// ------------------------------------------------------------------ Zeiten

const DA = 0.24, KLAPP = 0.7, ZU = 0.78, FALZ = [0.98, 1.17], FLUEGEL = 1.32, FERTIG = 1.4, GREIFT = 1.65, HAND = 1.8, HOLT = 2.43, LOS = 2.65, DAUER = 4.5;

// ------------------------------------------------------------------ Papier

const textures = {
  // Mathearbeit: vorn Rechenzeilen mit roten Haken, hinten groß die Fünf – die sehen die anderen
  arbeit: bild({ w: "#f7f9fc", v: "#e9eef5", b: "#7f93b5", c: "#a9b8d0", r: "#d3202e" }, ["wwwwwwwwww", "wbbbcbbwww", "wwwwwwwwrw", "wbcbbwwrww", "wwwwwrwrww", "wbbcbbrwww", "wwwwwwwwww", "wbcbbbwrwr", "wwwwwwwwrw", "wcbbcwwrwr", "wwwwwwwwww", "vwwwwwwwwv"], { fit: true }),
  note: bild({ w: "#f7f9fc", v: "#e9eef5", b: "#c3d0e4", r: "#d3202e", d: "#a81823" }, ["vwwwwwwwwv", "wbbbbbbbbw", "wwrrrrrrww", "wwrrwwwwww", "wbrrbbbbbw", "wwrrrrrwww", "wwwwwwrrww", "wbbbbbrrbw", "wwrrwwrrww", "wwwdrrdwww", "wbbbbbbbbw", "vwwwwwwwwv"], { fit: true }),
  papier: bild({ w: "#f7f9fc", v: "#eef2f8", u: "#e3e9f2" }, ["wvwwuvww", "vwwvwwvw", "wwuwvwwv", "vwwwwuww"], { texel: 0.8 }),
  schatten: bild({ a: "#e2e8f1", b: "#d5dde9", c: "#eaeff6" }, ["abca", "cabb", "baca"], { texel: 0.8 }),
};
const PAPIER = "#f5f7fb", SCHATTEN = "#dfe5ee", ROT = "#c4212f";
/** Eine Blatthälfte (s = −1 rechts, 1 links), am Falz um `winkel` Grad hochgeklappt; lange Achse z, Schrift oben. */
const haelfte = (s, winkel) => ({ at: [0, 0, 0], rot: [0, 0, -s * winkel], parts: [teil(PAPIER, [[s < 0 ? -3.3 : 0, -0.09, -4.3, 3.3, 0.18, 8.6]], { texture: "papier" })] });
const BLATT = [teil(PAPIER, [[-3.3, -0.09, -4.3, 6.6, 0.18, 8.6]], { texture: { all: "papier", top: "arbeit", bottom: "note" } })];
/** Flieger, Spitze nach vorn (−z), Kiel unten; `hoch`: so steil stehen die Flügel (Grad). */
const streifen = (s, winkel, lang, hoch, farbe, i) => ({ at: [0, 0, -4.8], rot: [0, s * winkel, -s * hoch], color: farbe, boxes: [[-0.75, -0.08 - i * 0.004, 0.2, 1.5, 0.16 + i * 0.008, lang]] });
const flieger = (hoch) => [
  teil(SCHATTEN, [[-0.12, -0.1, -3.6, 0.24, 0.8, 7.6], [-0.12, 0.6, -2, 0.24, 0.6, 5.9], [-0.12, 1.1, -0.2, 0.24, 0.55, 4]], { texture: "schatten" }),
  ...[-1, 1].flatMap((s) => [streifen(s, 4, 8.8, hoch, PAPIER, 0), streifen(s, 11, 8.9, hoch, "#eceff6", 1), streifen(s, 18, 9, hoch, PAPIER, 2), streifen(s, 25, 9.1, hoch, "#e6ebf4", 3), { at: [0, 0, -4.8], rot: [0, s * 25, -s * hoch], color: ROT, boxes: [[-0.77, -0.12, 6.9, 1.54, 0.24, 0.8]] }, { at: [0, 0, -4.8], rot: [0, s * 11, -s * hoch], color: "#c9d3e2", boxes: [[-0.8, -0.11, 1.2, 0.12, 0.22, 7.6]] }]),
];

// ------------------------------------------------------------------ Haltungen

const RUHE_R = [-6.1, 10.7, -1], RUHE_L = [6.1, 10.7, -1], ELLE_R = [-1, 0.7, 0.3], ELLE_L = [1, 0.7, 0.3];
const plus = (a, b) => a.map((v, i) => v + b[i]), minus = (a, b) => a.map((v, i) => v - b[i]), rund = (w, n) => w.map((v) => +v.toFixed(n) || 0);
/** Punkt am Papier in Lage { r, p }: x quer, h über dem Falz, l den Falz entlang nach vorn. */
const am = ({ r, p }, x, h, l) => plus(dreh(r, [x, -h, -l]), p);
/** Das offene Blatt vor der Brust und halb geklappt, im Raum der Brust. */
const OFFEN = { r: winkel([-42, -12, -2]), p: [0.1, 4.6, -7.4] }, HALB = { r: winkel([-42, -24, -9]), p: [0.4, 4, -7.3] };

/** Die Linke hält das Papier an der Seite. Hand und Ellbogen, mit denen es zum Flieger wird – alles andere folgt daraus. */
const SEITE = [3.41, 0.6, 0.03], L_FLUEGEL = [[3.07, 3.27, -5.75], [0.45, 0.77, 0.46]], L_FALZ = [[3.9, 2.7, -5.5], [0.58, 0.73, 0.36]], L_ZEIGT = [[2.26, -0.75, -8.18], [0.32, 0.41, 0.86]];
const LINKS = (() => { const r = winkel([-33.9, -30.1, -15.1]), arm = armlage("left_arm", ...L_FLUEGEL), zu = quer(arm.r); return { r: mal(zu, r), p: dreh(zu, minus(minus(L_FLUEGEL[0], dreh(r, SEITE)), arm.p)) }; })();
const inLinks = ([hand, elle]) => { const arm = armlage("left_arm", hand, elle); return { r: mal(arm.r, LINKS.r), p: punkt(arm, LINKS.p) }; };
const FALZT = inLinks(L_FALZ), OFFEN_FLUEGEL = inLinks(L_FLUEGEL);

/** In der rechten Hand sitzt er vom Übernehmen bis zum Wurf gleich. Beim Zielen zeigt der Ellbogen nach unten, beim Ausholen nach außen, beim Wurf hebt er sich. */
const RECHTS = winkel([-68.8, 41.4, -182.8]), GRIFF = [0, 1.1, 0.6], HANDTELLER = [-1, 10.4, 0];
const R_NIMMT = [[-1.55, -1.59, -7.24], [-0.52, -0.58, 0.62]], ZIEL = [-6.7, -4.03, -3.7], ZIEL_ELLE = [-0.51, 0.53, 0.68], AUSGEHOLT = [-8, -4.2, -0.5], AUSGEHOLT_ELLE = [-0.62, 0.48, 0.58], OBEN = [-7.8, -5.2, -3], OBEN_ELLE = [-0.8, 0.15, 0.5], WURF = [-6.39, -4.96, -5.63], WURF_ELLE = [-0.65, -0.25, 0.65];
const HUEFTE = [-7.1, 8.2, -0.8], HUEFTE_ELLE = [-1, 0, 0.5], JA_ELLE = [-1, 0.5, 0.3];
/** Die Hand liegt als Schirm über den Brauen und geht mit dem Kopf mit; die linke Schulter kommt dafür vor. */
const SCHAUT = [[0, -26, 14], [-14, -28, 15]], braue = (kopf) => dreh(winkel(kopf), [2.5, -5.6, -7]), BRAUE_ELLE = [1, 0.6, -1];
const RUMPF_ZIEL = [0, 12, 0], TAILLE_ZIEL = [0, 16, 0];

const paper_plane = {
  id: "paper_plane", names: { en_us: "Paper plane", de_de: "Papierflieger" }, duration: DAUER, icon: 1.76,
  textures,
  ...bewege({
    dauer: DAUER,
    ort: [[0, 0, 0], [0.3, 0.4, 0.2], [0.66, -0.4, 0.2], [FERTIG, 0, 0], [HAND, 0, 1], [2.17, 0, 0.8], [HOLT, -0.8, 2.8, "in"], [LOS, 0, -2.6, "out"], [2.83, 0.2, -4.4], [3.12, 0, -4.4], [3.8, 0, -4.8], [4, 0, -3.6], [4.34, 0, 0]],
    hoehe: [[0, 12], [0.16, 11.5], [0.34, 12], [0.62, 12.1], [ZU + 0.03, 11.3], [1.06, 11.8], [FLUEGEL - 0.04, 11.6], [GREIFT - 0.05, 12], [HAND, 11.8], [2.17, 11.7], [HOLT, 11.2, "in"], [LOS, 10.6, "out"], [2.81, 10], [3.12, 11.7], [3.56, 12], [3.7, 12.4, "in"], [3.8, 10.8], [3.96, 11], [4.12, 11.8], [4.38, 12]],
    rumpf: [[0, 0, 0, 0], [0.32, 0, -2, 1], [0.62, 0, 3, -1], [FERTIG, 0, 0, 0], [GREIFT - 0.06, -5, 0, 0], [GREIFT, -5, 1, 0], [HAND, ...RUMPF_ZIEL], [2.19, ...RUMPF_ZIEL], [HOLT, -2, 20, 0, "in"], [LOS - 0.02, 6, -14, 0, "out"], [2.83, 12, -24, 0], [3.12, 5, 6, 0], [3.8, 5, 4, 0], [4.05, 2, 0, 0], [4.38, 0, 0, 0]],
    taille: [[0, 0, 0, 0], [0.34, 8, -5, 3], [0.6, 3, 6, -3], [KLAPP - 0.02, 1, 3, -2], [ZU + 0.05, 13, -8, 0], [FALZ[0], 11, -10, 0], [FALZ[0] + 0.1, 13, -9, 0], [FALZ[1], 11, -10, 0], [FLUEGEL, 13, -6, 0], [GREIFT - 0.08, -12, 0, -13], [GREIFT, -12, 2, -13], [HAND, ...TAILLE_ZIEL], [2.19, ...TAILLE_ZIEL], [HOLT + 0.04, -3, 20, 4, "in"], [LOS, 12, -18, 0, "out"], [2.87, 26, -30, 0], [3.17, 4, 14, 0], [3.54, 2, 16, 2], [3.69, -4, 10, 4, "in"], [3.8, 16, -4, -4], [3.96, 13, -2, -3], [4.18, 2, 0, 0], [4.38, 0, 0, 0]],
    kopf: [[0, 0, 0, 0], [0.32, 18, -8, 3], [0.46, 17, 8, 3], [0.62, 2, 2, -9], [0.7, 3, 0, -8], [ZU + 0.04, 20, -10, 0], [FALZ[0], 19, -12, 0], [FALZ[0] + 0.08, 23, -12, 0], [FALZ[1], 19, -12, 0], [FALZ[1] + 0.08, 23, -12, 0], [FLUEGEL, 20, -10, 0], [GREIFT - 0.08, 10, 4, 4], [GREIFT, 10, 4, 4], [GREIFT + 0.04, 8, 5, 2], [HAND + 0.1, 0, -24, -8], [2.19, 0, -27, -9], [HOLT, 4, -34, -5], [LOS - 0.02, -10, 8, 0], [2.85, -28, 46, 0], [3.19, ...SCHAUT[0]], [3.54, ...SCHAUT[1]], [3.7, -8, -6, 6], [3.81, 12, 0, -3], [3.94, 9, 2, -2], [4.18, -3, 0, 0], [4.4, 0, 0, 0]],
    rh: [
      [0, ...RUHE_R], [0.12, -7, 9, -3.4], [DA, ...am(OFFEN, -4.9, 0, -0.6)], [0.54, ...am(OFFEN, -4.6, 0, -0.6)], [0.64, ...am(OFFEN, -5.1, -0.4, -0.4)], [0.74, ...am(HALB, -3.9, 2.6, -0.4)], [ZU + 0.05, ...am(FALZT, -2.35, 1.4, -1.6)],
      [FALZ[0] - 0.06, ...am(FALZT, -2.35, 1.2, -2.4)], [FALZ[0] + 0.06, ...am(FALZT, -2.35, 1.2, 2.8)], [FALZ[1] - 0.06, ...am(FALZT, -2.35, 1.2, -2.4)], [FALZ[1] + 0.06, ...am(FALZT, -2.35, 1.2, 2.8)], [FLUEGEL - 0.04, ...am(OFFEN_FLUEGEL, -2.2, 3.6, -1), "in"], [FERTIG, ...am(OFFEN_FLUEGEL, -5, 0.6, -1)],
      [1.5, -5, 3.4, -6.6], [GREIFT - 0.02, ...R_NIMMT[0]], [GREIFT + 0.02, ...R_NIMMT[0]], [GREIFT + 0.05, -4, -2, -7.8], [GREIFT + 0.1, -6.8, -2.6, -6.6], [HAND + 0.03, ...ZIEL], [1.86, -6.8, -4.2, -2.8], [1.97, -6.2, -3.4, -7.2], [2.08, -6.8, -4.2, -2.8], [2.19, -6.2, -3.4, -7.2], [HOLT + 0.02, ...AUSGEHOLT], [2.5, ...AUSGEHOLT, "in"], [2.58, ...OBEN, "linear"], [LOS - 0.01, ...WURF, "linear"], [2.73, -2.2, 3.4, -8.2, "out"], [2.87, 1.2, 8, -6.8], [2.99, -4.5, 8.4, -6], [3.09, -8, 8, -3], [3.21, ...HUEFTE], [3.34, ...HUEFTE], [3.56, -9.6, 2.4, -4], [3.65, -7.4, -5, -4], [3.7, -7.4, -5.2, -3.8, "in"], [3.79, -6.6, 4.6, -5], [3.96, -6.6, 4.4, -5], [4.38, ...RUHE_R],
    ],
    rhin: [[0, -0.4, 0.2, 1], [DA, ...ELLE_R], [ZU, ...ELLE_R], [FERTIG, ...ELLE_R], [GREIFT - 0.04, ...R_NIMMT[1]], [GREIFT + 0.02, ...R_NIMMT[1]], [HAND + 0.02, ...ZIEL_ELLE], [2.21, ...ZIEL_ELLE], [HOLT, ...AUSGEHOLT_ELLE], [2.5, ...AUSGEHOLT_ELLE], [2.58, ...OBEN_ELLE], [LOS - 0.01, ...WURF_ELLE], [2.87, -1, 0.4, -0.2], [3.17, ...HUEFTE_ELLE], [3.35, ...HUEFTE_ELLE], [3.64, ...JA_ELLE], [4, ...JA_ELLE], [4.36, -0.4, 0.2, 1]],
    lh: [
      [0, ...RUHE_L], [0.12, 7, 9, -3.4], [DA, ...am(OFFEN, 4.9, 0, -0.6)], [0.54, ...am(OFFEN, 4.6, 0, -0.6)], [0.64, ...am(OFFEN, 5.1, -0.4, -0.4)], [0.73, ...am(HALB, 4.4, 1.4, 0.4)], [ZU + 0.05, ...L_FALZ[0]], [FALZ[1] + 0.06, ...L_FALZ[0]], [FLUEGEL - 0.04, ...L_FLUEGEL[0]], [FERTIG, ...L_FLUEGEL[0]],
      [GREIFT - 0.1, ...L_ZEIGT[0]], [GREIFT + 0.01, ...L_ZEIGT[0]], [HAND + 0.1, 9, 1.9, -7.8], [2.21, 9, 1.9, -7.8], [HOLT, 12, 0, -5.2], [2.54, 11.6, 0.4, -5.8, "in"], [LOS + 0.02, 9, 7.4, -1], [2.85, 8.6, 6, 4.2], [3.03, 9.8, 2.6, -4], [3.21, ...braue(SCHAUT[0])], [3.53, ...braue(SCHAUT[1])], [3.7, 7.6, 3, -6.6], [3.8, 7.4, 6.4, -4.4], [3.98, 7.2, 6.6, -4], [4.4, ...RUHE_L],
    ],
    lhin: [[0, 0.4, 0.2, 1], [DA, ...ELLE_L], [KLAPP, ...ELLE_L], [ZU + 0.04, ...L_FALZ[1]], [FALZ[1] + 0.06, ...L_FALZ[1]], [FLUEGEL - 0.03, ...L_FLUEGEL[1]], [FERTIG, ...L_FLUEGEL[1]], [GREIFT - 0.1, ...L_ZEIGT[1]], [GREIFT + 0.01, ...L_ZEIGT[1]], [HAND, 1, 0.8, 0], [2.55, 1, 0.8, 0], [LOS, 0.8, 0.4, 0.8], [2.85, 0.8, 0.4, 0.8], [3.01, 1, 0.8, 0.2], [3.17, ...BRAUE_ELLE], [3.54, ...BRAUE_ELLE], [3.72, 1, 0.5, 0.2], [4.38, 0.4, 0.2, 1]],
    fr: [[0, -1.9, 0, 0], [0.12, -1.9, 0, 0], [0.22, -2.4, 0.8, 0.2], [0.32, -2.8, 0, 0.4], [1.5, -2.8, 0, 0.4], [1.6, -3, 1.2, 1.8], [1.7, -3.2, 0, 3], [2.69, -3.2, 0, 3], [2.83, -2.6, 3.4, 4.4], [2.99, -2.6, 1.6, -1.6], [3.11, -2.6, 0, -4.4], [3.96, -2.6, 0, -4.4], [4.07, -2.3, 1.4, -2], [4.18, -1.9, 0, 0]],
    fl: [[0, 1.9, 0, 0], [0.22, 1.9, 0, 0], [0.31, 2.4, 0.7, -0.2], [0.4, 2.7, 0, -0.4], [2.21, 2.7, 0, -0.4], [HOLT, 2.4, 3.6, -1.2], [2.51, 2.2, 3.4, -3.4], [LOS - 0.03, 2, 0, -6.6], [4.1, 2, 0, -6.6], [4.22, 2, 1.4, -3], [4.34, 1.9, 0, 0]],
    // wo das Papier in der Hand liegt, müssen die Arme genau sitzen
    wichtig: { right_arm: (t) => (t > GREIFT - 0.06 && t < LOS + 0.02 ? 2 : 0.8), left_arm: (t) => (t > ZU - 0.02 && t < GREIFT + 0.02 ? 1.8 : 0.8), left_leg: (t) => (t > LOS - 0.06 && t < LOS + 0.1 ? 2.5 : 1) },
    feder: { rh: [11, 0.85], lh: [11, 0.85], rumpf: [7, 0.7], taille: [7, 0.7] },
  }),
  props: [
    { on: "body", from: DA, to: KLAPP, at: OFFEN.p, rot: rund(winkelAus(OFFEN.r), 1), parts: BLATT },
    { on: "body", from: KLAPP, to: ZU, at: HALB.p, rot: rund(winkelAus(HALB.r), 1), parts: [haelfte(-1, 48), haelfte(1, 48)] },
    ...[[ZU, FLUEGEL, [haelfte(-1, 87), haelfte(1, 87)]], [FLUEGEL, FERTIG - 0.02, flieger(55)], [FERTIG - 0.02, GREIFT, flieger(9)]].map(([from, to, parts]) => ({ on: "left_arm", from, to, at: rund(LINKS.p, 2), rot: rund(winkelAus(LINKS.r), 1), parts })),
    { on: "right_arm", from: GREIFT, to: LOS, at: rund(punkt({ r: RECHTS, p: HANDTELLER }, GRIFF.map((v) => -v)), 2), rot: rund(winkelAus(RECHTS), 1), parts: flieger(9) },
  ],
  throw: { t: LOS, speed: 0.55, up: 0.12, gravity: 0.006, impact: "poof", parts: flieger(9) },
  sounds: [{ t: DA, sound: "snow" }, { t: ZU, sound: "snow" }, { t: FALZ[0], sound: "snow" }, { t: FALZ[1], sound: "snow" }, { t: FLUEGEL, sound: "snow" }, { t: LOS - 0.05, sound: "step" }, { t: LOS - 0.04, sound: "whoosh" }],
};

export default [paper_plane];
