/**
 * Chillen: strecken, sich blind nach hinten fallen lassen – und genau da ploppt ein Salami-Sitzsack auf. Knöchel aufs Knie,
 * Sonnenbrille auf, Hände hinter den Kopf: atmen, umschauen, mit dem Fuß wippen. Am Ende mit Schwung wieder hoch.
 * Requisiten hängen an der Hüfte (`half: "lower"`): Dort steht die Figur still, während Brust und Kopf atmen.
 */
import { armspur, beinspur, kreis, leser, nachlauf, rund, spur } from "./dance.mjs";
import { biegung, dreh, glied, mal, um as gegen, winkel, winkelAus } from "./gelenk.mjs";
import { PI2, bild, figur, teil, um } from "./werkzeug.mjs";

const DAUER = 15;
/** Liegen im Sitzsack: Hüfte so weit hinten, so tief, so weit zurückgelehnt. */
const HINTEN = 8, UNTEN = -6.5, LEHNE = -38, HOCH = 7.6;
/** AUF: ausholen; danach kommt erst die Brust hoch, dann die Hüfte. */
const AUF = 12.9, BRUST = 15;
/** Sobald die Hüfte wieder hochkommt, verpufft der Sitzsack. */
const WEG = AUF + 0.5;

// ------------------------------------------------------------------ Sitzsack und Brille

/** Stoff wie eine Salamischeibe: Rot in vier Tönen mit hellen Fettstückchen. Fester Zufall, damit das Ergebnis gleich bleibt. */
function stoff(toene, stuecke) {
  let z = 7;
  const zufall = () => (z = (z * 16807) % 2147483647) / 2147483647;
  const feld = Array.from({ length: 16 }, () => Array.from({ length: 16 }, () => toene[Math.floor(zufall() * toene.length)]));
  for (const [x, y, form] of stuecke) form.forEach((reihe, j) => [...reihe].forEach((c, i) => { if (c !== ".") feld[(y + j) % 16][(x + i) % 16] = c; }));
  return feld.map((reihe) => reihe.join(""));
}
const textures = {
  salami: bild({ a: "#a5322f", b: "#b03a35", c: "#98292a", d: "#b8443c", w: "#f0d3c0", v: "#dfb3a0" },
    stoff(["a", "a", "b", "c", "d", "b"], [[2, 1, ["ww", "wv"]], [9, 3, ["w", "v"]], [13, 7, ["wwv", ".v."]], [5, 8, ["ww", "vw"]], [1, 12, ["w"]], [10, 12, ["www", "vwv"]], [6, 14, ["v"]]]), { texel: 1.3 }),
  naht: bild({ a: "#6f1c20", b: "#7d2325", c: "#8a2b2b" }, ["abacab", "bacaba", "cabbac"], { texel: 1.5 }),
  glas: bild({ a: "#15171d", b: "#20242e", c: "#3b4558", d: "#7f93b4" }, ["abbbcd", "aabbbc", "aaabbb"], { fit: true }),
};
const st = { texture: "salami" }, na = { texture: "naht" };
/** Nullpunkt = Hüftgelenk der liegenden Figur, Boden bei y 5,5. Die Lehne ist geneigt wie der Rücken. */
const SACK = {
  on: "body", half: "lower", at: [0, 12, 0], rot: [-LEHNE, 0, 0], from: 1.27, to: WEG,
  parts: [
    // Sitz: unten breit gedrückt, zu den Ecken und nach oben hin runder
    teil("#a5322f", [um(0, 4.1, 3.6, 18.4, 2.6, 14.6), um(0, 4.1, 3.6, 15.4, 2.5, 18), um(0, 2.6, 4, 16.4, 2, 13), um(0, 2.6, 4, 13.4, 1.9, 15.6), um(0, 5, 3.6, 16.6, 0.95, 16.4)], st),
    teil("#7d2325", [um(0, 4, 3.6, 18.7, 0.45, 14.9), um(0, 4, 3.6, 15.7, 0.45, 18.3)], na),
    // Lehne, geneigt wie der Rücken: in der Mitte dick, oben ein Zipfel
    teil("#a5322f", [[-6.6, -10.6, 2.3, 13.2, 11.4, 2.6], [-7.8, -8.8, 3.1, 15.6, 9.4, 3.6], [-6.4, -10, 3.2, 12.8, 10.6, 4.6], [-5, -11.8, 3, 10, 2, 3.2], [-5.4, -7.2, 7.4, 10.8, 7, 1.8]], { ...st, rot: [LEHNE, 0, 0] }),
    teil("#7d2325", [[-1.4, -12.8, 3.8, 2.8, 1.4, 1.6], [-0.25, -11.9, 4.4, 0.5, 11.8, 5]], { ...na, rot: [LEHNE, 0, 0] }),
    // Wülste links und rechts
    teil("#a5322f", [[-8.8, 0, 0, 3.4, 3.4, 9.6], [5.4, 0, 0, 3.4, 3.4, 9.6], [-8.2, -1.6, 4, 2.8, 2.4, 6], [5.4, -1.6, 4, 2.8, 2.4, 6]], st),
  ],
};
const brille = (z) => [
  teil("#15171d", [[-3.8, -4.8, z, 3.4, 2.7, 0.35], [0.4, -4.8, z, 3.4, 2.7, 0.35]], { texture: { all: "glas" } }),
  teil("#0e0f13", [[-4.7, -5.2, z - 0.1, 9.4, 0.6, 0.5], [-0.6, -4.6, z - 0.05, 1.2, 0.5, 0.4]]),
];
const BUEGEL = teil("#0e0f13", [[-4.75, -5.1, -4.6, 0.25, 0.6, 5], [4.5, -5.1, -4.6, 0.25, 0.6, 5]]);
/** Brille: aus dem Sitzsack geholt, aufgesetzt; kurz heruntergezogen und wieder hoch; am Ende abgenommen und eingesteckt. */
const GEHOLT = 2.65, AUFSETZEN = 3.2, GUCK_AB = 10.95, GUCK_AUF = 11.95, ABNEHMEN = 14.22, EINGESTECKT = 14.56;
const AM_BUEGEL = [-6.4, -2.7, -7.3];

// ------------------------------------------------------------------ Bewegung

const HINTERKOPF_R = [-3.6, -1.4, 8], HINTERKOPF_L = [3.6, -1.4, 8];
/** Fuß wippt in zwei Abschnitten, dazwischen hält er still. */
const WIPPEN = [[4.7, 4], [8.8, 4]], HALB = 0.28, HUB = 1.8;
const wippen = WIPPEN.flatMap(([t, n]) => Array.from({ length: n }, (_, i) => [[t + 2 * i * HALB, HOCH], [t + (2 * i + 1) * HALB, HOCH + HUB]]).flat().concat([[t + 2 * n * HALB, HOCH]]));

/** Ein Atemzug dauert 3,2 s; beginnt und endet im Liegen bei 0. */
const atem = (t) => (t > 4.1 && t < 13.7 - 0.96 ? Math.sin(((t - 4.1) * PI2) / 2.88) : 0);

/** Füße [Zeit, x, z] gegen den Stand, angehoben, Knierichtung; Hände im Raum der Brust, Ellbogenrichtung; Kopf in Grad. */
const FUSS_R = [[0, -0.6, 0], [1.24, -0.6, 0], [1.48, -1, -2], [1.9, -1, -1], [2.5, 3.6, 0.8], [AUF - 0.1, 3.6, 0.8], [AUF + 0.2, 1.4, -2], [AUF + 0.45, -0.8, 0]];
const HUB_R = [[0, 0], [1.24, 0], [1.48, 5], [1.9, 5], [2.2, 9.6], [2.5, HOCH], ...wippen, [AUF - 0.1, HOCH], [AUF + 0.15, 8.4], [AUF + 0.45, 0]];
const KNIE_R = [[0, -0.18, 0, -1], [1.9, -0.3, 0, -1], [2.4, -1, -0.5, -0.6], [AUF - 0.05, -1, -0.5, -0.6], [AUF + 0.35, -0.18, 0, -1]];
const FUSS_L = [[0, 0.6, 0], [1.2, 0.6, 0], [1.44, 0.8, -2], [1.7, 1, 0]];
const HUB_L = [[0, 0], [1.2, 0], [1.44, 4], [1.7, 0]];
const HAND_R = [
  [0, -6.9, 10.1, -1.4], [0.24, -7.4, 2.6, -8], [0.5, -7, -5.8, -2], [0.75, -7, -5.8, -2], [1.15, -13, -0.4, -2], [1.42, -11.6, -2.5, -4], [1.75, -9, 7, -4], [2.35, -9.5, 8, -4], [2.6, -9.5, 8, -4], [2.85, -10, 2, -7], [AUFSETZEN - 0.08, ...AM_BUEGEL], [3.36, ...AM_BUEGEL], [3.75, -9.6, -5, 0.5], [4.15, ...HINTERKOPF_R],
  [10.3, ...HINTERKOPF_R], [10.6, -9.6, -5, 0.5], [GUCK_AB - 0.12, ...AM_BUEGEL], [GUCK_AB, ...AM_BUEGEL], [GUCK_AB + 0.25, -6.4, 0.9, -7.8], [GUCK_AUF - 0.5, -6.4, 0.9, -7.8], [GUCK_AUF - 0.24, ...AM_BUEGEL], [GUCK_AUF + 0.05, ...AM_BUEGEL], [12.3, -9.6, -5, 0.5], [12.65, ...HINTERKOPF_R],
  [AUF + 0.1, ...HINTERKOPF_R], [AUF + 0.36, -9, -5, 1], [AUF + 0.66, -7, 3, -8], [AUF + 0.95, -7.4, 5, -6], [ABNEHMEN - 0.1, -6.2, -3.2, -7], [ABNEHMEN + 0.05, -6.2, -3.2, -7], [ABNEHMEN + 0.28, -3.4, 4.4, -6.4], [EINGESTECKT, -3.4, 5, -5.8], [14.84, -6.9, 10.1, -1.4],
];
const ELLBOGEN_R = [[0, -0.8, 0.7, 0.6], [0.5, -1, 0.2, 0.2], [1.75, -0.8, 0.7, 0.6], [3.2, -1, 0.7, 0.2], [3.75, -1, 0.1, -0.2], [4.15, -1, 0, -0.3], [10.3, -1, 0, -0.3], [10.6, -1, 0.1, -0.2], [GUCK_AB, -1, 0.7, 0.2], [GUCK_AUF, -1, 0.7, 0.2], [12.3, -1, 0.1, -0.2], [12.65, -1, 0, -0.3], [AUF + 0.1, -1, 0, -0.3], [AUF + 0.66, -0.8, 0.7, 0.6]];
const HAND_L = [
  [0, 6.9, 10.1, -1.4], [0.24, 7.4, 2.6, -8], [0.5, 7, -5.8, -2], [0.75, 7, -5.8, -2], [1.15, 13, -0.4, -2], [1.42, 11.6, -2.5, -4], [1.8, 9.6, 5, -4], [2.3, 9.5, -5, 0.5], [2.7, ...HINTERKOPF_L],
  [AUF + 0.1, ...HINTERKOPF_L], [AUF + 0.38, 9, -5, 1], [AUF + 0.7, 7, 3, -8], [AUF + 1, 6.8, 6.4, -6], [AUF + 1.3, 7.4, 9.8, 0.6], [AUF + 1.6, 6.9, 10.1, -1.4],
];
const ELLBOGEN_L = [[0, 0.8, 0.7, 0.6], [0.5, 1, 0.2, 0.2], [1.75, 0.8, 0.7, 0.6], [2.3, 1, 0.1, -0.2], [2.7, 1, 0, -0.3], [AUF + 0.1, 1, 0, -0.3], [AUF + 0.7, 0.8, 0.7, 0.6]];
const KOPF = [
  [0, 0, 0, 0], [0.5, -16, 0, 0], [0.85, 4, 0, 0], [1.2, 20, 0, 0], [1.42, 34, 0, 0], [1.75, 16, 0, 0], [2.4, 26, 14, 0], [2.9, 22, 4, 0], [3.3, 26, 0, 0], [3.8, 9, 0, 0], [4.3, 14, 0, 0],
  [5.6, 14, 0, 0], [6.1, 15, -25, -6], [7.4, 13, -29, -7], [8, 12, 0, 0], [8.5, 15, 25, 6], [9.8, 13, 29, 7], [10.4, 14, 0, 0], [GUCK_AB, 14, 0, 0], [GUCK_AB + 0.25, 15, -7, 0], [GUCK_AUF - 0.62, 15, 9, 0], [GUCK_AUF - 0.36, 14, 0, 0], [GUCK_AUF + 0.1, 14, 0, 0], [12.35, 20, 0, 0], [12.65, 12, 0, 0],
  [AUF, 14, 0, 0], [AUF + 0.3, 8, 0, 0], [AUF + 0.62, 18, 0, 0], [AUF + 0.95, 6, 0, 0], [AUF + 1.25, 0, 0, 0], [ABNEHMEN + 0.05, 0, 0, 0], [ABNEHMEN + 0.3, 6, -8, 0], [14.8, 0, 0, 0],
];

const chill = {
  id: "chill", names: { en_us: "Chill out", de_de: "Chillen" }, loop: true, icon: 4.5,
  ...figur({
    lang: DAUER, kopfBasis: "none",
    rumpf: [
      [0, 0, 0, 0, 0, 0, 0], [0.5, 0, 0, 0, -3, 0, 0], [0.72, 0, 0, 0, 0, 0, 0, "in"], [1.1, 0, 0, 4.8, -24, 0, 0, "linear"], [1.3, 0, 0, HINTEN, LEHNE - 5, 0, 0, "out"], [1.5, 0, 0, HINTEN, LEHNE + 2, 0, 0], [1.75, 0, 0, HINTEN, LEHNE, 0, 0],
      [AUF, 0, 0, HINTEN, LEHNE, 0, 0], [AUF + 0.3, 0, 0, HINTEN + 0.3, LEHNE - 5, 0, 0], [AUF + 0.5, 0, 0, HINTEN - 0.2, LEHNE + 8, 0, 0, "linear"], [AUF + 0.72, 0, 0, HINTEN - 3.4, -8, 0, 0, "linear"], [AUF + 0.95, 0, 0, 1.6, 10, 0, 0, "out"], [AUF + 1.3, 0, 0, 0, -2, 0, 0], [AUF + 1.6, 0, 0, 0, 0, 0, 0],
    ],
    hoehe: [[0, -0.25], [0.72, -0.25, "in"], [1.1, -1.5, "linear"], [1.3, UNTEN - 0.9, "out"], [1.48, UNTEN + 0.5], [1.75, UNTEN], [AUF, UNTEN], [AUF + 0.3, UNTEN - 0.4], [AUF + 0.5, UNTEN], [AUF + 0.72, UNTEN + 2.2, "linear"], [AUF + 0.95, -2.4, "out"], [AUF + 1.2, -0.3], [AUF + 1.4, -0.9], [AUF + 1.65, -0.25]],
    tief: [[0, 14]],
    taille: [
      [0, 0, 0, 0], [0.5, -14, 0, 0], [0.8, -8, 0, 0], [1.15, 0, 0, 0], [1.4, 30, 0, 0], [1.7, BRUST - 3, 0, 0], [2.2, BRUST, 0, 0], [2.6, BRUST + 3, 10, 4], [3.1, BRUST + 4, -4, 0], [3.7, BRUST, 0, 0],
      [AUF, BRUST, 0, 0], [AUF + 0.3, BRUST - 8, 0, 0], [AUF + 0.58, 36, 0, 0], [AUF + 0.75, 34, 0, 0], [AUF + 1.0, 18, 0, 0], [AUF + 1.3, -4, 0, 0], [AUF + 1.6, 0, 0, 0],
    ],
    feder: { rumpf: false, taille: [4, 0.6] }, dazu: { taille: (t) => [4 * atem(t), 0, 0] },
  }),
  textures,
  particles: [
    { kind: "smoke", from: 1.27, to: 1.45, at: [0, 20, 2], rate: 30, spread: 9 }, { kind: "smoke", from: WEG, to: WEG + 0.15, at: [0, 16, 2], rate: 30, spread: 9 },
    { kind: "spark", on: "right_arm", from: GEHOLT, to: GEHOLT + 0.12, at: [-1, 11, -3], rate: 30, spread: 4 }, { kind: "spark", on: "right_arm", from: EINGESTECKT, to: EINGESTECKT + 0.12, at: [-1, 11, -3], rate: 30, spread: 4 },
  ],
  sounds: [{ t: 1.27, sound: "pop" }, { t: 1.3, sound: "snow" }, { t: GEHOLT, sound: "pop" }, { t: WEG, sound: "pop" }, { t: EINGESTECKT, sound: "pop" }],
};

// Arme, Beine und Kopf bekommen die beste Folge von Schlüsselbildern: In 15 Sekunden ist mehr los, als das Werkzeug der Reihe nach unterbringt
const genau = (t) => (Math.min(Math.abs(t - GUCK_AB), Math.abs(t - GUCK_AUF)) < 0.03 ? 40 : 1); // da wechselt die Brille zwischen Kopf und Hand
const FEIN = { hertz: 40, offen: true, schwer: genau }, lies = (liste) => (t) => kreis(liste, t, DAUER), wach = (t) => (t < 10.5 ? 1 : 0);
const bein = (name, seite, fuss, hub, knie) => beinspur(name, DAUER, chill.body, (t) => { const [x, z] = lies(fuss)(t); return [seite * 1.9 + x, z, lies(hub)(t)[0]]; }, lies(knie), FEIN);
const nicken = (t) => [-1.5 * atem(t - 0.3) * wach(t), 0, 0];
chill.tracks = {
  head: spur(DAUER, nachlauf(DAUER, [3.6, 0.65], lies(KOPF), FEIN.hertz).map((w, i) => ({ w: w.map((v, j) => v + nicken(i / FEIN.hertz)[j]), schwer: genau(i / FEIN.hertz) })),
    (w) => { const r = winkel(w); return [...dreh(r, [0, -4, -8]), ...dreh(r, [8, 0, 0])]; }, (w) => ({ rot: w.map((v) => rund(v)) }), FEIN),
  right_arm: armspur("right_arm", DAUER, lies(HAND_R), lies(ELLBOGEN_R), [5, 0.7], (t) => [0, -0.6 * atem(t) * wach(t), 0], FEIN),
  left_arm: armspur("left_arm", DAUER, lies(HAND_L), lies(ELLBOGEN_L), [5, 0.7], (t) => [0, -0.6 * atem(t), 0], FEIN),
  right_leg: bein("right_leg", -1, FUSS_R, HUB_R, KNIE_R), left_leg: bein("left_leg", 1, FUSS_L, HUB_L, [[0, 0.18, 0, -1]]),
};

/** Lage der Brille am rechten Unterarm: genau dort, wo sie zum Zeitpunkt `t` am Kopf sitzt. So wechselt sie ohne Sprung. */
function inDerHand(t) {
  const arm = leser(chill.tracks.right_arm, (k) => [...k.rot, ...biegung("right_arm", k.bend)])(t), hand = glied("right_arm", arm.slice(0, 3), arm.slice(3)).haupt;
  const kopf = winkel(leser(chill.tracks.head, (k) => k.rot)(t)), zu = gegen(hand.r);
  return { at: dreh(zu, hand.p).map((v) => Math.round(-v * 100) / 100), rot: winkelAus(mal(zu, kopf)).map((v) => Math.round(v * 10) / 10) };
}
const gestell = [...brille(-5), BUEGEL];
const amKopf = (from, to) => ({ on: "head", from, to, parts: gestell }), amArm = (from, to, griff) => ({ on: "right_arm", ...inDerHand(griff), from, to, parts: gestell });
chill.props = [
  SACK, amArm(GEHOLT, AUFSETZEN, AUFSETZEN), amKopf(AUFSETZEN, GUCK_AB), amArm(GUCK_AB, GUCK_AUF, GUCK_AB), amKopf(GUCK_AUF, ABNEHMEN), amArm(ABNEHMEN, EINGESTECKT, ABNEHMEN),
];
export default [chill];
