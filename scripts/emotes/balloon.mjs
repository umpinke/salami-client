/**
 * Ballonfahrt: Ein schlapper Ballon aus der Tasche, dreimal tief Luft geholt und gepustet – jedes Mal wird er größer –, verknotet und hoch damit. Er
 * ruckt an der Hand, zieht den Pustenden auf die Zehen und nimmt ihn mit: strampelnd, dann winkend. Er platzt; einen Augenblick hängt die Figur noch
 * in der Luft, dann plumpst sie auf den Hosenboden – und der Rest vom Ballon landet auf ihrem Kopf.
 */
import { dann, dreh, mal, punkt, taille, um as quer, winkel, winkelAus } from "./gelenk.mjs";
import { armlage, bewege } from "./guitar_solo.mjs";
import { achteck, teil, um } from "./werkzeug.mjs";

// ------------------------------------------------------------------ Zeiten

const DA = 0.2, MUND = 0.42, PUST = [0.74, 1.22, 1.76], WAECHST = [...PUST.map((t) => t + 0.06), PUST[2] + 0.19], KNOTEN = 2.14, HOCH = 2.38, STEIGT = 2.47, AB = 2.88, PENG = 3.94, FAELLT = 4.14, PLUMPS = 4.54, REST_DA = 4.92, AUF = 5.1, WEG = 5.78, DAUER = 5.95;

// ------------------------------------------------------------------ Ballon

/** Ballon, Mundstück am Nullpunkt, Bauch nach oben (y−): [Mitte y, Radius, Höhe]. */
const BAUCH = [[-1.2, 1.2, 0.9], [-2.1, 2.2, 1], [-3.2, 3.1, 1.3], [-4.8, 3.9, 2], [-6.6, 4.2, 1.8], [-8.2, 3.9, 1.5], [-9.4, 3.2, 1], [-10.2, 2.2, 0.8], [-10.75, 1.1, 0.5]];
const ROT = ["#a3141f", "#b31a26", "#c0212e", "#cc2936", "#d6323f", "#df3c49", "#e64855", "#ec5662", "#f06a75"];
const ballon = (ab = 0) => [
  ...BAUCH.flatMap(([y, r, h], i) => achteck(ROT[i], [0, y - ab, 0], r, h, "y")),
  // Glanz auf zwei Seiten, Mundstück
  ...[32, -148].map((w) => teil("#ffc4c8", [um(0, -7.2 - ab, -4.1, 0.9, 2.2, 0.3), um(0.1, -8.8 - ab, -3.75, 0.8, 0.7, 0.3)], { rot: [0, w, 0] })),
  teil("#8c0f1a", [um(0, -0.55 - ab, 0, 0.8, 0.9, 0.8), um(0, -0.1 - ab, 0, 1.3, 0.35, 1.3)]),
];
const SCHLAPP = [teil("#8c0f1a", [um(0, -0.1, 0, 1.3, 0.35, 0.9)]), teil("#b31a26", [um(0, -1, 0, 0.9, 1.6, 0.6)]), teil("#c0212e", [um(0, -1, 0, 1.9, 2.4, 0.7), um(0, -2.2, 0, 1.3, 0.7, 0.6)], { at: [0, -1.4, 0], rot: [-38, 0, 0] })];
const GARN = "#d8cfbd", schnur = (lang) => [teil(GARN, [um(0, -lang / 2 + 1, 0, 0.35, lang + 2, 0.35)]), teil(GARN, [um(0.35, 3, 0, 0.35, 2.4, 0.35)], { rot: [0, 0, 14] })];
/** Was übrig bleibt: liegt über dem Scheitel, ein Zipfel hängt in die Stirn, der Faden baumelt. */
const REST = [
  teil("#cc2936", [um(-0.4, -8.75, -0.6, 4.6, 0.5, 3.8), um(0.8, -8.7, 1.6, 2.8, 0.45, 2.4)], { rot: [0, 18, 0] }), teil("#df3c49", [um(-0.9, -9.05, -0.4, 2.6, 0.4, 2.2)], { rot: [0, 30, 0] }),
  teil("#c0212e", [um(-1.4, -7.6, -4.75, 2.2, 2.2, 0.4), um(-1.8, -6.3, -4.75, 1.1, 0.9, 0.38)]), teil(GARN, [um(2.2, -6, -4.8, 0.22, 5, 0.22), um(1.6, -8.7, -3.2, 0.22, 0.22, 3.2)]),
];

// ------------------------------------------------------------------ Haltungen

const RUHE_R = [-6.1, 10.7, -1], RUHE_L = [6.1, 10.7, -1];
const am = (kopf, p) => dreh(winkel(kopf), p);
/** Luft holen und pusten: Kopf, dazu die Hände in seinem Raum – links am Mundstück, rechts stützt den Bauch des Ballons. */
const EIN = [-14, 0, 0], AUS = [9, 0, 0], KNIFF = [2.6, 1, -7.4], STUETZT = [[-2.3, 0.9, -7.3], [-2.5, 1.7, -7.4], [-3.3, 2.2, -7.8], [-4, 2.6, -8.2]];
const PUSTEN = [0, 1, 2].map((i) => ({ ein: PUST[i] - 0.1, aus: PUST[i] + 0.1, halt: PUST[i] + (i === 2 ? 0.26 : 0.18) }));
const blas = (ein, aus, weg = "in") => PUSTEN.flatMap((p, i) => [[p.ein, ...ein(i), weg], [p.aus, ...aus(i)], [p.halt, ...aus(i)]]);
const LUFT_ELLE = [1, 0.1, 0.1], DRUCK_ELLE = [0.9, 0.7, 0.1], PRALL_ELLE = [0.16, 0.13, 0.98];
const HAELT = [8.1, -5.75, -0.7], HAELT_ELLE = [0.86, 0.4, -0.3], KNOTET = [3.2, 0.4, -7.2], KNOTET_ELLE = [0.3, 0.4, 0.86];
const rund = (w, n) => w.map((v) => +v.toFixed(n) || 0);
/** Etwas in der linken Hand, das in der Welt aufrecht steht (gekippt um `rot`), solange Hüfte, Taille und Arm so stehen; `griff`: Punkt daran, der in der Faust sitzt. */
const inHand = (rumpf, brust, hand, elle, rot, griff = [0, 0, 0]) => {
  const oben = dann({ r: winkel(rumpf), p: [0, 0, 0] }, taille(brust).haupt), r = mal(quer(armlage("left_arm", hand, elle).r), mal(quer(oben.r), winkel(rot)));
  return { on: "left_arm", at: rund(punkt({ r, p: [1, 9.6, 0] }, griff.map((v) => -v)), 2), rot: rund(winkelAus(r), 1) };
};

/**
 * Der pralle Ballon am Faden – und davor schon genauso gedreht in der linken Hand: Am Mund liegt der Unterarm so, dass er nach vorn zeigt; hebt sich der Arm,
 * richtet er sich von selbst auf.
 */
const ABNEHMEN = [-6, 0, 0], AM_MUND = [0, -1.4, -4.8], AM_FADEN = inHand([0, 0, -4], [-4, 0, -10], HAELT, HAELT_ELLE, [0, 0, 0]);
const PRALL = (() => { const arm = armlage("left_arm", am(AUS, KNIFF), PRALL_ELLE); return { ...AM_FADEN, at: rund(dreh(quer(arm.r), am(AUS, AM_MUND).map((v, i) => v - arm.p[i])), 2) }; })();

/** Schlapp hängt er zwischen Hand und Mund nach vorn. */
const SCHLAFF = (() => { const arm = armlage("left_arm", am(EIN, KNIFF), LUFT_ELLE), mund = am(EIN, AM_MUND), zu = quer(arm.r); return { on: "left_arm", at: rund(dreh(zu, mund.map((v, i) => v * 0.7 + am(EIN, KNIFF)[i] * 0.3 - arm.p[i])), 2), rot: rund(winkelAus(mal(zu, winkel([95, 0, 0]))), 1) }; })();

/** Der Flug: [t, Hüfte x, Höhe, z, Fuß rechts, Fuß links]; Füße gegenüber der Hüfte [x, tiefer, vor]. */
const FLUG = [
  [AB + 0.14, 0.3, 14, 0, [-2.2, 11.8, 1.6], [2.2, 11.4, 1.2]],
  [3.18, 1.1, 18, -0.3, [-2.4, 7.4, -5.6], [2.6, 10.4, 5]],
  [3.36, 0.9, 22, -0.4, [-2.6, 10.4, 5], [2.4, 7.4, -5.6]],
  [3.54, 0, 25.2, -0.4, [-2.4, 7.4, -5.8], [2.6, 10.2, 5.2]],
  [3.74, -0.9, 27.6, -0.2, [-2.6, 10.6, 4.4], [2.6, 8.2, -5]],
  [PENG, -0.4, 29, 0, [-2.4, 11.8, -0.4], [2.4, 11.5, 1]],
  [FAELLT, 0, 29.2, 0.2, [-3.4, 10.6, -3], [3.4, 10.6, -3]],
];
const fuss = (i) => FLUG.map(([t, x, h, z, ...f]) => [t, x + f[i][0], h - f[i][1], z + f[i][2]]);

/** Im Sitzen und beim Aufstehen zeigen die Knie nach oben, nie durch den Boden. */
const KNIE_R = [-0.3, -1, -0.3], KNIE_L = [0.3, -1, -0.3];
/** Auf dem Boden müssen die Füße sitzen, in der Luft nicht. */
const STEHT = (t) => (t > AB && t < PLUMPS ? 0.5 : t > AUF ? 2.6 : 1.3);

/** Jeder Stoß Luft drückt die Hände auseinander, dann federn sie zurück. */
const GIBT_NACH = (t) => WAECHST.reduce((n, w) => { const d = t - w; return n + (d > 0 && d < 0.3 ? 1.3 * Math.sin((Math.min(d, 0.3) / 0.3) * Math.PI * 1.5) * (1 - d / 0.3) ** 0.6 * 1.3 : 0); }, 0);

const huelle = (t, von, bis) => Math.max(0, Math.min(1, (t - von) * 14, (bis - t) * 14));
/** Beim Knoten hält die Linke fast still, die Rechte läuft darum herum. */
const KREISEL = (t, s) => { const f = huelle(t, KNOTEN + 0.02, HOCH - 0.08), w = (t - KNOTEN) * 2 * Math.PI * 4.4; const weit = s > 0 ? 0.25 : 1.4; return [0, s * weit * f * Math.sin(w), s * weit * f * Math.cos(w)]; };

const balloon = {
  id: "balloon", names: { en_us: "Balloon ride", de_de: "Ballonfahrt" }, duration: DAUER, icon: 3.75,
  ...bewege({
    dauer: DAUER,
    ort: [[0, 0, 0], [0.16, -0.5, 0], [MUND, 0, 0], ...blas(() => [0, 0.9], () => [0, -0.5]), [KNOTEN + 0.1, 0, 0.2], [HOCH, 0.6, 0.2], [AB, 0.4, 0], ...FLUG.map(([t, x, , z]) => [t, x, z]), [PLUMPS, 0, 5], [AUF, 0, 5], [5.24, 0, 4.9], [5.38, 0, 3.4], [5.52, 0, 1.4], [5.68, 0, 0.1], [5.84, 0, 0]],
    hoehe: [
      [0, 12], [0.16, 11.5], [MUND, 12], ...blas(() => [12.2], (i) => [11.4 - i * 0.5]), [KNOTEN, 11.8], [HOCH - 0.1, 11.3, "in"], [HOCH + 0.04, 12.15], [2.52, 11.5, "in"], [2.64, 14.6], [2.78, 10.9, "in"], [AB, 12.4], ...FLUG.map(([t, , h], i) => [t, h, ...(i === FLUG.length - 1 ? ["fall"] : [])]),
      [PLUMPS, 2.3, "hoch"], [PLUMPS + 0.1, 4.6, "fall"], [PLUMPS + 0.2, 2.4], [AUF, 2.4], [5.24, 3.2], [5.38, 5.6], [5.52, 8.8], [5.68, 11.5], [5.84, 12],
    ],
    rumpf: [[0, 0, 0, 0], [MUND, 0, 0, 0], ...blas(() => [-4, 0, 0], () => [5, 0, 0]), [HOCH, 0, 0, -2], [AB, -2, 0, -4], [3.18, 6, 8, -9], [3.54, 2, -8, 3], [3.78, 0, 4, -5], [PENG, 0, 0, -2], [FAELLT, 0, 0, 0], [PLUMPS - 0.06, -20, 0, 0], [PLUMPS + 0.08, -6, 0, 0], [PLUMPS + 0.24, -14, 0, 0], [AUF, -12, 0, 0], [5.38, 14, 0, 0], [5.54, 12, -2, 0], [5.72, 2, -3, 0], [5.88, 0, 0, 0]],
    taille: [[0, 0, 0, 0], [0.18, 6, -12, -4], [MUND, 2, 0, 0], ...blas((i) => [-12 - i * 4, 0, 0], (i) => [15 + i * 5, 0, 0]), [KNOTEN - 0.03, 0, 0, 0], [KNOTEN + 0.04, 0, 0, 0], [HOCH - 0.1, 12, 6, 0], [HOCH + 0.06, -8, -4, -8], [2.64, -4, -4, -10], [2.76, -8, -4, -6], [AB, -2, -4, -12], [3.22, 4, 6, -8], [3.58, 2, -6, -12], [PENG, -4, 0, -8], [FAELLT, 4, 0, 0], [PLUMPS - 0.06, 24, 0, 0], [PLUMPS + 0.06, 34, 0, 0, "out"], [PLUMPS + 0.26, 4, 0, 0], [AUF, 6, 0, 0], [5.24, 24, 8, -12], [5.38, 28, 6, -6], [5.54, 24, -4, 0], [5.7, 10, -10, 0], [5.9, 0, 0, 0]],
    kopf: [
      [0, 0, 0, 0], [0.2, 16, -16, 0], [MUND, 0, 0, 0], ...blas(() => EIN, () => AUS), [KNOTEN - 0.03, ...ABNEHMEN], [KNOTEN + 0.02, ...ABNEHMEN], [KNOTEN + 0.13, 14, 6, 0], [HOCH - 0.1, 8, 6, 0], [HOCH + 0.12, -26, -12, 0], [2.76, -22, -10, 0], [AB + 0.02, -14, -4, 0], [AB + 0.2, 14, 8, 0], [AB + 0.3, 13, 4, 0], [3.34, 0, -12, 3], [3.6, -6, 14, 6], [3.82, -8, 14, 8], [PENG, -24, -10, 0], [PENG + 0.08, -20, -8, 0], [FAELLT - 0.01, 6, 6, 0], [PLUMPS - 0.08, -10, 0, 0], [PLUMPS + 0.08, 20, 0, 0], [4.7, -4, 14, 8], [4.8, 0, -12, -8], [REST_DA - 0.02, -5, 0, 0], [REST_DA + 0.06, 15, 0, 4], [REST_DA + 0.17, -16, 6, 0], [AUF, -14, 0, 0], [5.28, -8, -6, 0], [5.42, -14, 0, 0], [5.62, -4, 6, 0], [5.7, 0, 4, 14], [5.77, 0, 0, -14], [5.92, 0, 0, 0],
    ],
    lh: [
      [0, ...RUHE_L], [0.13, 7.6, 9, 1], [0.24, 7.2, 7.4, -3], [MUND, ...am([0, 0, 0], KNIFF)], ...blas(() => am(EIN, KNIFF), () => am(AUS, KNIFF)), [KNOTEN - 0.03, ...am(ABNEHMEN, KNIFF)], [KNOTEN + 0.02, ...am(ABNEHMEN, KNIFF)], [KNOTEN + 0.11, ...KNOTET], [HOCH - 0.08, 3.6, 1, -7.2, "in"], [HOCH + 0.06, ...HAELT], [PENG + 0.02, ...HAELT], [FAELLT, 6.4, -6, -2.6], [PLUMPS - 0.14, 10.4, -4.4, -2], [PLUMPS + 0.04, 9.4, 7.4, 3], [AUF, 8, 8, 4.6], [5.28, 8.4, 3.2, -6.4], [5.42, 7.2, 5.4, -6.4], [5.56, 6.8, 7.2, -5.4], [5.72, 6.8, 9, -3], [5.92, ...RUHE_L],
    ],
    lhin: [[0, 0.4, 0.2, 1], [0.3, 1, 0.6, 0.2], ...blas(() => LUFT_ELLE, (i) => (i < 2 ? DRUCK_ELLE : PRALL_ELLE)), [KNOTEN + 0.02, ...PRALL_ELLE], [HOCH - 0.08, ...KNOTET_ELLE], [HOCH + 0.06, ...HAELT_ELLE], [FAELLT, ...HAELT_ELLE], [PLUMPS, 0.8, 0.2, 0.6], [AUF, 0.6, -0.2, 0.8], [5.28, 1, 0.4, 0.2], [5.92, 0.4, 0.2, 1]],
    rh: [
      [0, ...RUHE_R], [0.24, -6.6, 8.6, -3], [MUND, ...am([0, 0, 0], STUETZT[0])], ...PUSTEN.flatMap((p, i) => [[p.ein, ...am(EIN, STUETZT[i]), "in"], [p.aus, ...am(AUS, STUETZT[i + 1])], [p.halt, ...am(AUS, STUETZT[i + 1])]]), [KNOTEN, -1.6, 1.8, -7.4], [HOCH - 0.1, -1, 3.6, -7.6], [HOCH + 0.12, -7.4, 7.6, -2.6], [2.76, -7.8, 7.4, -2],
      [AB + 0.12, -11, 5.4, -1], [3.18, -12.4, 0.4, -2], [3.32, -12, 5, -1], [3.5, -12.4, -3.6, -1.8], [3.61, -7.6, -6.6, -2], [3.72, -12.4, -3.6, -1.8], [3.83, -7.6, -6.6, -2], [3.92, -12, -4, -1.8], [PENG + 0.04, -11, 1, -3], [FAELLT, -8, 6, -5], [PLUMPS - 0.14, -10.4, -4.4, -2], [PLUMPS + 0.04, -9.4, 7.4, 3], [AUF, -8, 8, 4.6], [5.24, -9, 9, 1], [5.4, -8.6, 8.4, 0], [5.56, -5.4, 9.7, 4.5], [5.74, -5.6, 9.9, 4.3], [5.85, -8.7, 9.6, 1.6], [DAUER, ...RUHE_R],
    ],
    // beim Aufstehen stützt die rechte Hand auf dem Boden
    rwan: [[0, 0], [AUF - 0.02, 0], [AUF + 0.05, 1], [5.27, 1], [5.38, 0]], rw: [[0, -7.6, 1.9, 6.4]],
    rhin: [[0, -0.4, 0.2, 1], [0.3, -1, 0.6, 0.2], ...blas(() => LUFT_ELLE.map((v, i) => (i ? v : -v)), () => DRUCK_ELLE.map((v, i) => (i ? v : -v))), [KNOTEN, -1, 0.5, 0], [HOCH, -1, 0.2, 0.6], [3.22, -0.4, 1, 0.3], [FAELLT, -0.6, 0.8, 0.4], [PLUMPS, -0.8, 0.2, 0.6], [AUF, -0.6, -0.2, 0.8], [5.26, -1, 0, 0.5], [5.74, -1, 0, 0.4], [DAUER, -0.4, 0.2, 1]],
    fr: [[0, -1.9, 0, 0], [0.22, -1.9, 0, 0], [0.31, -2.4, 0.9, 0.2], [0.4, -2.8, 0, 0.4], [2.56, -2.8, 0, 0.4], [2.65, -2.8, 2.8, 1], [2.75, -2.8, 0, 0.4], [AB, -2.8, 0, 0.4], ...fuss(0), [PLUMPS - 0.12, -3.4, 6, -5.6], [PLUMPS, -3.4, 2.4, -6.8], [PLUMPS + 0.09, -3.6, 7, -6.2], [PLUMPS + 0.2, -3.6, 2.4, -6.9], [AUF, -3.6, 2.4, -6.9], [AUF + 0.08, -3.4, 2.8, -5], [AUF + 0.18, -3.2, 0, -2.4], [5.62, -3.2, 0, -2.4], [5.7, -2.5, 1, -1.2], [5.79, -1.9, 0, 0]],
    fl: [[0, 1.9, 0, 0], [0.3, 1.9, 0, 0], [0.39, 2.3, 0.8, -0.2], [0.48, 2.7, 0, -0.4], [2.58, 2.7, 0, -0.4], [2.66, 2.7, 2.4, 0.4], [2.74, 2.7, 0, -0.4], [AB + 0.04, 2.7, 0, -0.4], ...fuss(1), [PLUMPS - 0.12, 3.4, 6, -5.6], [PLUMPS, 3.4, 2.4, -6.8], [PLUMPS + 0.09, 3.6, 6.4, -6.2], [PLUMPS + 0.2, 3.6, 2.4, -6.9], [AUF + 0.1, 3.6, 2.4, -6.9], [AUF + 0.18, 3.4, 2.8, -5], [AUF + 0.28, 3.2, 0, -2], [5.7, 3.2, 0, -2], [5.79, 2.5, 1, -1], [5.88, 1.9, 0, 0]],
    krhin: [[0, -0.2, 0, -1], [PLUMPS - 0.1, -0.2, 0, -1], [PLUMPS + 0.02, ...KNIE_R], [5.3, ...KNIE_R], [5.46, -0.3, -0.2, -1]],
    klhin: [[0, 0.2, 0, -1], [PLUMPS - 0.1, 0.2, 0, -1], [PLUMPS + 0.02, ...KNIE_L], [5.3, ...KNIE_L], [5.46, 0.3, -0.2, -1]],
    flach: [[0, 0], [PLUMPS - 0.2, 0], [PLUMPS - 0.06, 1], [AUF, 1], [AUF + 0.14, 0]],
    wichtig: { right_leg: STEHT, left_leg: STEHT, right_arm: (t) => (t > 3.5 && t < 3.98 ? 3 : 0.8) },
    dazu: {
      // beim dritten Mal zittert er vor Anstrengung; geknotet wird mit beiden Händen; am Ende reibt er sich den Hosenboden
      taille: (t) => [0, 0, 2.6 * huelle(t, PUST[2] + 0.06, PUST[2] + 0.3) * Math.sin(t * 2 * Math.PI * 12)],
      lh: (t) => (t < KNOTEN ? [0, 0.3 * GIBT_NACH(t), 0] : KREISEL(t, 1)), rh: (t) => (t < KNOTEN ? (t > WAECHST[2] ? [-GIBT_NACH(t), 0.6 * GIBT_NACH(t), 0] : [0, 0, 0]) : t > 5.56 && t < 5.78 ? [0, 0.9 * Math.sin(((t - 5.56) / 0.11) * Math.PI), 0] : KREISEL(t, -1)),
    },
    feder: { kopf: [8, 0.8], rh: [8, 0.8], lh: [8, 0.8] },
  }),
  props: [
    // schlapp steckt er schon in der linken Hand, so gedreht, dass er am Mund nach vorn hängt
    { ...SCHLAFF, from: DA, to: WAECHST[0], parts: SCHLAPP },
    ...[0.42, 0.64, 0.84].map((scale, i) => ({ on: "head", from: WAECHST[i], to: WAECHST[i + 1], at: AM_MUND, rot: [82, 0, 0], scale, parts: ballon() })),
    // prall hält ihn die linke Hand; beim Steigen läuft der Faden durch die Finger
    { ...PRALL, from: WAECHST[3], to: STEIGT, parts: ballon() },
    { ...AM_FADEN, from: STEIGT, to: PENG, parts: [...ballon(13), ...schnur(13)] },
    // der Rest fällt von oben und wird am Ende abgeschüttelt
    { on: "head", from: REST_DA - 0.12, to: REST_DA, at: [0, -8, 0], rot: [0, 40, 12], parts: REST }, { on: "head", from: REST_DA, to: WEG, parts: REST },
  ],
  particles: [{ kind: "spark", from: PENG, to: PENG + 0.14, on: "left_arm", at: [1, 28, 0], rate: 40, spread: 7 }, { kind: "heart", from: PENG, to: PENG + 0.1, on: "left_arm", at: [1, 27, 0], rate: 40, spread: 8 }, { kind: "smoke", from: PENG, to: PENG + 0.08, on: "left_arm", at: [1, 28, 0], rate: 30, spread: 6 }, { kind: "smoke", from: PLUMPS, to: PLUMPS + 0.14, on: "body", half: "lower", at: [0, 13, 0], rate: 40, spread: 8 }, { kind: "spark", from: REST_DA, to: REST_DA + 0.08, on: "head", at: [0, -9.5, 0], rate: 30, spread: 5 }, { kind: "smoke", from: WEG, to: WEG + 0.08, on: "head", at: [0, -9.5, 0], rate: 30, spread: 3 }],
  sounds: [...PUST.map((t) => ({ t: t + 0.02, sound: "whoosh" })), { t: KNOTEN, sound: "snow" }, { t: STEIGT - 0.01, sound: "whoosh" }, { t: PENG, sound: "pop" }, { t: PLUMPS, sound: "step" }, { t: REST_DA, sound: "snowball" }],
};

export default [balloon];
