/**
 * Jetpack: Anreißen wie ein Rasenmäher, tief in die Knie, ab. Oben kippt die Figur erst ein wenig nach rechts, dann weit nach links weg und steuert mit Armen und
 * Beinen gegen, bis sie einmal stolz ruhig hängt. Dann stottert der Antrieb, sie strampelt, ein letzter Stoß bremst den Sturz, und die Landung
 * geht in zwei Stolperschritten aus. Zum Schluss Schweiß von der Stirn, abschütteln, Gerät weg.
 *
 * `flug` (auch für levitate und rocket_ride): Füße mal am Boden der Welt, mal an der Hüfte.
 */
import { dreh, um as quer, winkel } from "./gelenk.mjs";
import { armlage, bewege } from "./guitar_solo.mjs";
import { achteck, bild, teil, um } from "./werkzeug.mjs";

// ------------------------------------------------------------------ Fliegen

const WEGE = { sine: (f) => (1 - Math.cos(Math.PI * f)) / 2, linear: (f) => f, in: (f) => f ** 3, out: (f) => 1 - (1 - f) ** 3, fall: (f) => f * f, hoch: (f) => 1 - (1 - f) ** 2 };
/** Schlüssel [[t, …Werte, Weg?]] zur Zeit t. */
export const lies = (keys, t) => {
  const zahlen = (k) => k.slice(1).filter((v) => typeof v === "number"), n = keys.findIndex((k) => k[0] > t);
  if (n < 0) return zahlen(keys.at(-1));
  if (n === 0) return zahlen(keys[0]);
  const a = keys[n - 1], b = zahlen(keys[n]), f = (WEGE[a.at(-1)] ?? WEGE.sine)((t - a[0]) / (keys[n][0] - a[0]));
  return zahlen(a).map((v, i) => v + (b[i] - v) * f);
};
/** Eine Feder (Hertz, Dämpfung) läuft den Schlüsseln nach. → Funktion der Zeit */
export const federt = (keys, [hertz, daempfung], dauer) => {
  const HZ = 480, w = 2 * Math.PI * hertz, x = lies(keys, 0), v = x.map(() => 0), liste = [[...x]], n = Math.round(dauer * HZ);
  for (let i = 1; i <= n; i++) {
    const z = lies(keys, i / HZ);
    for (let j = 0; j < x.length; j++) { v[j] += (w * w * (z[j] - x[j]) - 2 * daempfung * w * v[j]) / HZ; x[j] += v[j] / HZ; }
    liste.push([...x]);
  }
  return (t) => liste[Math.max(0, Math.min(n, Math.round(t * HZ)))];
};
/**
 * `bewege`, aber die Füße hängen in der Luft an der Hüfte. Je Bein (r, l): boden [t, x, Höhe, z] in der Welt, luft [t, x, y, z] im Raum der Figur
 * (y unter der Hüfte, 12 = gestreckt), frei [t, 0–1] = wie sehr `luft` gilt, knie [t, x, y, z] = wohin das Knie zeigt (Raum der Figur).
 */
export function flug({ dauer, rumpf, ort = [[0, 0, 0]], hoehe, boden, luft, frei, knie, schwung = [6, 0.7], dazu = {}, genau = {}, ...rest }) {
  const dreht = federt(rumpf, schwung, dauer), mehr = (name, t, w) => { const d = dazu[name]?.(t); return d ? w.map((v, i) => v + d[i]) : w; };
  const rot = (t) => mehr("rumpf", t, dreht(t)), hoch = (t) => mehr("hoehe", t, lies(hoehe, t))[0];
  const fuss = (s) => (t) => {
    const [f] = lies(frei[s], t), [x, z] = lies(ort, t), v = dreh(winkel(rot(t)), lies(luft[s], t)), b = lies(boden[s], t);
    return [x + v[0], hoch(t) - v[1], z + v[2]].map((w, i) => b[i] + (w - b[i]) * f);
  };
  const zeigt = (s) => (t) => dreh(winkel(rot(t)), lies(knie[s], t));
  const beide = (t) => Math.min(lies(frei.r, t)[0], lies(frei.l, t)[0]), steht = (s) => (t) => (lies(frei[s], t)[0] < 0.05 ? 1.7 : 0.8);
  const nichts = [[0, 0, 0, 0]];
  // knapp über dem Boden stehen die Sohlen schon so, dass keine Ecke hineinragt
  const flach = (t) => [Math.min(beide(t), Math.max(0, Math.min(1, (hoch(t) - 13) / 4)))];
  return bewege({
    dauer, ort, hoehe: [[0, 0]], rumpf: nichts, fr: nichts, fl: nichts, krhin: nichts, klhin: nichts, flach: [[0, 0]], ...rest,
    dazu: { ...dazu, rumpf: rot, hoehe: (t) => [hoch(t)], fr: fuss("r"), fl: fuss("l"), krhin: zeigt("r"), klhin: zeigt("l"), flach },
    feder: { rumpf: false, ...rest.feder }, wichtig: { right_leg: steht("r"), left_leg: steht("l"), ...rest.wichtig }, genau,
  });
}

// ------------------------------------------------------------------ Zeiten

/** Rucksack da, Reißleine, Zündung, Abheben, kleiner Kipper, großer Kipper, Nachschwinger, ruhig, Stottern, Aus, letzter Stoß, Boden, zweiter Fuß, Gerät weg. */
const DA = 0.12, RISS = 0.5, ZUEND = 0.62, AB = 1.08, RECHTS = 1.54, LINKS = 2.06, NACH = 2.44, STOLZ = 2.76, STOTTER = 3, AUS = 3.24, STOSS = 3.64, BODEN = 3.92, FUSS2 = 4.1, WEG = 5.28, DAUER = 5.74;

// ------------------------------------------------------------------ Gerät

const textures = {
  tank: bild({ a: "#d9dee7", b: "#c2c8d4", c: "#f1f4f9", d: "#a5acbb", r: "#c4212f", s: "#8f1721" }, ["cabd", "cabd", "crrs", "crrs", "cabd", "cabd", "cabd", "dabd"], { fit: true }),
  warn: bild({ y: "#f2b63c", k: "#23262e" }, ["yykk", "kyyk"], { fit: true }),
  gurt: bild({ a: "#2b2e37", b: "#363a46", c: "#23262e" }, ["ab", "bc", "ab"], { texel: 0.7 }),
  leer: bild({ a: "#c2c8d4" }, ["."], { fit: true }),
};
const MANTEL = { all: "tank", top: "leer", bottom: "leer" };
/** Mitte der Tanks: seitlich so weit außen, dass man sie auch von vorn neben Rumpf und Schultern sieht. */
const TX = 4.8, TZ = 5.2;
const tank = (x) => [...achteck("#cdd3dd", [x, 2.8, TZ], 2.15, 7.8, "y", { texture: MANTEL }), ...achteck("#c4212f", [x, -1.6, TZ], 1.75, 1.1, "y"), ...achteck("#23262e", [x, 8.1, TZ], 1.95, 1.2, "y")];
const beide = (...w) => [-TX, TX].map((x) => um(x, w[0], TZ, ...w.slice(1)));
const JETPACK = [
  ...tank(-TX), ...tank(TX), teil("#e0525d", beide(-2.6, 1.9, 1, 1.9)), teil("#f3ead9", beide(-3.4, 0.8, 0.8, 0.8)), teil("#3a3f4b", beide(7.1, 2.4, 0.9, 2.4)), teil("#6b7280", beide(7.45, 3.4, 0.35, 3.4)),
  teil("#4a505d", [um(0, 4.6, 3.6, 6.2, 5.4, 2.6)]), teil("#f2b63c", [um(0, 6.6, 5, 2.6, 1, 0.4)], { texture: "warn" }), teil("#23262e", [um(0, 3.7, 4.95, 2.1, 2.1, 0.3)]), teil("#7fe3e8", [um(0, 3.7, 5.1, 1.5, 1.5, 0.3)]),
  // Flossen, Gurte, Schnalle
  teil("#c4212f", [um(0, 0, 0, 2.6, 2.6, 0.9)], { at: [-7.5, 5.8, TZ + 0.6], rot: [0, 0, 24] }), teil("#c4212f", [um(0, 0, 0, 2.6, 2.6, 0.9)], { at: [7.5, 5.8, TZ + 0.6], rot: [0, 0, -24] }),
  teil("#2b2e37", [um(-2.7, 3.9, -2.2, 1.1, 8.2, 0.4), um(2.7, 3.9, -2.2, 1.1, 8.2, 0.4), um(-2.7, -0.15, 0.1, 1.1, 0.4, 4.8), um(2.7, -0.15, 0.1, 1.1, 0.4, 4.8), um(0, 5.4, -2.25, 4.4, 0.9, 0.35)], { texture: "gurt" }), teil("#d9dee7", [um(0, 5.4, -2.4, 1.3, 1.3, 0.4)]),
];
/** Zwei Feuerstrahlen: heller Kern, gelb, orange, unten Zungen. */
const strahl = (l, breit = 1) => [-TX, TX].flatMap((x) => [
  teil("#ff8a2b", [um(x, 10.5 + l * 0.36, TZ, 2.7 * breit, l * 0.72, 1.9 * breit), um(x, 10.5 + l * 0.36, TZ, 1.9 * breit, l * 0.71, 2.7 * breit)]),
  teil("#ffd05e", [um(x, 10.5 + l * 0.24, TZ, 2.9 * breit, l * 0.48, 1.4 * breit), um(x, 10.5 + l * 0.24, TZ, 1.4 * breit, l * 0.47, 2.9 * breit)]),
  teil("#fff3c9", [um(x, 10.5 + l * 0.12, TZ, 2.4 * breit, l * 0.24, 2.4 * breit)]), teil("#ee4d1c", [um(x, 10.5 + l * 0.82, TZ, 1.3 * breit, l * 0.36, 1.3 * breit), um(x + 0.6, 10.5 + l * 0.7, TZ + 0.3, 0.9, l * 0.3, 0.9)]),
]);
/** Griff in der Faust, das Seil läuft von dort in das Gerät: ausgerichtet für den Augenblick, in dem der Arm zieht. Danach schnellt es zurück. */
const ZUG = [-9.2, 3.8, 2.2], ZUG_HIN = [-0.8, 0.2, 0.8], SEIL = 7;
const zum = (() => {
  const arm = armlage("right_arm", ZUG, ZUG_HIN), [x, y, z] = dreh(quer(arm.r), [-1.5 - ZUG[0], 5.4 - ZUG[1], TZ - ZUG[2]]);
  return [Math.asin(-y / Math.hypot(x, y, z)) * (180 / Math.PI), Math.atan2(x, z) * (180 / Math.PI), 0].map((v) => Math.round(v * 10) / 10);
})();
const LEINE = [teil("#c4212f", [um(-1, 10.4, 0, 4.8, 1, 1)]), teil("#23262e", [um(-1, 10.4, 0, 0.9, 1.3, 1.3)], { parts: [teil("#3a3f4b", [um(0, 0, SEIL / 2, 0.4, 0.4, SEIL)], { at: [-1, 10.4, 0], rot: zum })] })];

// ------------------------------------------------------------------ Bewegung

const RUHE_R = [-6.1, 10.7, -1], RUHE_L = [6.1, 10.7, -1];
const jetpack = {
  id: "jetpack", names: { en_us: "Jetpack", de_de: "Jetpack" }, duration: DAUER, icon: 2.8,
  textures,
  ...flug({
    dauer: DAUER,
    ort: [[0, 0, 0], [0.3, 0.6, 0], [RISS + 0.1, -0.4, 0.4], [0.9, 0, 0.8], [AB, 0, 0], [RECHTS - 0.08, -2.6, 0], [LINKS - 0.06, 5.4, 0], [NACH, -0.8, 0], [STOLZ, 0, -1], [AUS, 0, 0], [BODEN, 0, -1], [FUSS2, -0.6, -4.6], [FUSS2 + 0.24, 0.2, -6.6], [4.76, 0, -5.4], [5.1, -0.2, -3], [5.54, 0, 0]],
    hoehe: [
      [0, 12], [0.24, 11.3], [0.4, 10.6], [RISS + 0.08, 11.6], [0.7, 11.2], [0.94, 7], [AB - 0.06, 7.2, "in"], [AB + 0.04, 12.6, "linear"], [1.42, 30.5, "hoch"], [RECHTS, 33.5], [1.82, 32.4], [LINKS, 35], [LINKS + 0.12, 34.4], [NACH, 33], [STOLZ, 36.5], [STOLZ + 0.14, 35], [STOTTER, 36, "fall"], [AUS + 0.02, 33.5], [AUS + 0.12, 33, "fall"], [STOSS, 23], [STOSS + 0.1, 21, "fall"],
      [BODEN, 11.4, "out"], [BODEN + 0.12, 8.4], [FUSS2 + 0.03, 9.8], [FUSS2 + 0.24, 7.6], [4.7, 10.7], [4.94, 11.1], [5.16, 11.3], [5.3, 10.9], [5.56, 12],
    ],
    rumpf: [
      [0, 0, 0, 0], [0.26, 2, 14, 2], [0.4, 8, 22, 0], [RISS + 0.08, -4, -14, -2], [0.72, 2, 0, 0], [0.94, 20, 0, 0], [AB - 0.04, 16, 0, 0], [AB + 0.1, -7, 0, 0], [1.34, 4, -4, -4], [RECHTS, 6, -8, -20], [1.72, 6, -4, -12], [LINKS - 0.02, 5, 14, 38], [LINKS + 0.08, 5, 14, 38], [NACH, 4, 2, -10], [STOLZ, 8, 6, 2], [STOTTER, 6, 6, -2],
      [AUS, -14, 10, 10], [AUS + 0.18, 16, -8, -12], [STOSS + 0.08, -12, 0, -4], [BODEN, 8, 0, 4], [BODEN + 0.12, 20, -4, 7], [FUSS2 + 0.02, 14, 0, -4], [FUSS2 + 0.24, 24, 2, -5], [4.74, -2, 6, 0], [5.1, -5, -6, 2], [5.3, 1, -3, 0], [5.56, 0, 0, 0],
    ],
    taille: [
      [0, 0, 0, 0], [0.28, 6, 16, 4], [0.42, 12, 22, 4], [RISS + 0.08, -6, -26, -4], [0.74, 4, 0, 0], [0.96, 26, 0, 0], [AB + 0.12, -5, 0, 0], [1.34, 6, 4, 2], [RECHTS + 0.04, 8, 6, 6], [LINKS + 0.02, 10, -10, -16], [LINKS + 0.1, 10, -10, -17], [NACH + 0.04, 6, 0, 5], [STOLZ, -14, 8, -3], [STOTTER, -10, 10, 2], [AUS + 0.04, 18, -6, -10], [AUS + 0.2, -16, 4, 12], [STOSS + 0.1, 10, 0, 0],
      [BODEN + 0.04, 18, 0, -6], [BODEN + 0.16, 34, 4, -10], [FUSS2 + 0.06, 14, 0, 6], [FUSS2 + 0.28, 34, -4, 6], [4.74, -4, 10, 3], [4.9, -5, 10, 3], [5.06, -9, -12, -4], [5.16, -6, -10, -3], [5.32, 9, -3, 0], [5.56, 0, 0, 0],
    ],
    kopf: [
      [0, 0, 0, 0], [0.26, 8, -34, 0], [0.42, 12, -30, 0], [RISS + 0.12, -4, 12, 0], [0.74, 4, 0, 0], [0.98, -30, 0, 0], [AB + 0.16, 18, 0, 0], [1.38, -8, 0, 0], [RECHTS + 0.06, -4, -6, 14], [LINKS + 0.04, -10, 12, -24], [LINKS + 0.12, -10, 12, -24], [NACH + 0.06, 6, 0, 6], [STOLZ + 0.04, -12, -8, 0], [STOTTER + 0.02, 14, 34, 0], [AUS + 0.08, 20, 10, 0], [STOSS, 26, 0, 0],
      [BODEN + 0.06, 12, 0, 0], [BODEN + 0.18, -18, 0, 4], [FUSS2 + 0.08, 6, 0, -4], [FUSS2 + 0.3, -20, 0, 0], [4.66, -10, 10, 6], [4.94, -14, -12, -8], [5.08, -8, 12, 8], [5.18, -4, 12, 8], [5.34, 16, 4, 0], [5.6, 0, 0, 0],
    ],
    rh: [
      [0, ...RUHE_R], [0.3, -6.6, 9.4, 2.4], [0.42, -7, 8.8, 3], [RISS + 0.06, -11.6, -1.4, 0.6], [RISS + 0.16, -11.8, -1.8, 0.4], [0.78, -11, 1.4, -1], [0.95, -8.4, 9, 2.6], [AB, -8.6, 8.8, 3], [AB + 0.16, -10, 7.8, 3.4], [1.36, -11.4, 6.4, -1], [RECHTS, -10.6, 8.6, -1.6], [LINKS - 0.02, -11.6, -4, -1], [LINKS + 0.1, -11.4, -4.2, -0.6], [NACH, -12, 4, -3], [STOLZ, -8.4, -5.2, -3], [STOLZ + 0.14, -9, -4.2, -3], [STOTTER - 0.06, -8.8, -4.9, -2.8], [STOTTER + 0.06, -10.6, 2, -3],
      [AUS + 0.06, -12, -2.6, -3], [AUS + 0.22, -11, 7, -5], [STOSS, -11.6, -3, 1.6], [BODEN, -12.6, 0.6, -2], [BODEN + 0.14, -11.4, 5.8, -5], [FUSS2 + 0.02, -12.8, -1, 0], [FUSS2 + 0.26, -10.4, 7, -4.4], [4.62, -2.6, -5, -5.9], [4.7, -2.6, -5.3, -5.9], [4.94, -7.4, -5.6, -4.4], [5.03, -12, -0.6, -5], [5.12, -12.4, 1.4, -4.4], [5.28, -9.4, 6.4, -4.4], [5.56, ...RUHE_R],
    ],
    lh: [
      [0, ...RUHE_L], [0.3, 7.4, 8.6, -3.4], [0.42, 7.8, 7.6, -4], [RISS + 0.08, 8.4, 8.6, 0.6], [0.72, 9, 5.6, -4.6], [0.95, 8.4, 9, 2.6], [AB, 8.6, 8.8, 3], [AB + 0.16, 10, 7.8, 3.4], [1.36, 12, 3, -1], [RECHTS, 12.8, 0, -1.4], [LINKS - 0.02, 9.4, 9, -2.6], [LINKS + 0.1, 9.2, 9.2, -2.8], [NACH, 12.4, 1, -1], [STOLZ, 7, 7.6, -0.6], [STOTTER, 7.4, 7.6, -0.8],
      [AUS + 0.06, 11, 7, -5], [AUS + 0.22, 12, -2.6, -3], [STOSS, 11.6, -1, 1.6], [BODEN, 12.6, -1.4, -2], [BODEN + 0.14, 12.4, 0.8, -4], [FUSS2 + 0.02, 11.4, 6.6, -4], [FUSS2 + 0.26, 11, 6.6, -3.6], [4.72, 7.2, 8, -1.6], [5.16, 7.2, 8, -1.8], [5.56, ...RUHE_L],
    ],
    rhin: [[0, -0.5, 0.2, 1], [0.3, -0.8, 0.1, 0.8], [RISS + 0.1, -0.7, 0.5, 0.7], [0.9, -0.8, 0.2, 0.9], [AB + 0.2, -0.8, 0.5, 0.6], [FUSS2 + 0.26, -0.9, 0.5, 0.4], [4.68, -1, 0.2, -0.2], [5.1, -1, 0.5, 0.1], [5.56, -0.5, 0.2, 1]], lhin: [[0, 0.5, 0.2, 1], [0.9, 1, 0.1, 0.9], [AB + 0.2, 0.8, 0.5, 0.6], [4.72, 1, 0.3, 0.6], [5.56, 0.5, 0.2, 1]],
    boden: {
      r: [[0, -1.9, 0, 0], [0.24, -1.9, 0, 0], [0.33, -2.8, 1.4, 0.4], [0.42, -3.5, 0, 0.8], [BODEN, -3.4, 0, -4], [FUSS2, -3.4, 0, -4], [FUSS2 + 0.1, -3.6, 2.4, -6.6], [FUSS2 + 0.2, -3.7, 0, -8.4], [4.76, -3.7, 0, -8.4], [4.88, -2.9, 1.8, -5.8], [5, -2.4, 0, -3.6], [5.32, -2.4, 0, -3.6], [5.44, -2.1, 1.4, -1.6], [5.56, -1.9, 0, 0]],
      l: [[0, 1.9, 0, 0], [0.64, 1.9, 0, 0], [0.73, 2.8, 1.2, 0], [0.82, 3.5, 0, 0], [BODEN + 0.02, 3.4, 4.4, 1], [FUSS2 - 0.09, 3.5, 3, -5], [FUSS2 - 0.01, 3.6, 0, -9], [5.02, 3.6, 0, -9], [5.17, 2.7, 1.8, -5], [5.32, 1.9, 0, 0]],
    },
    luft: {
      r: [[AB, -2.4, 12, 1], [AB + 0.2, -2.4, 11.6, 1.8], [1.36, -2.4, 10.8, 0], [RECHTS, -1.8, 9.8, -3.4], [LINKS, -5.6, 10.6, 1], [LINKS + 0.1, -5.8, 10.4, 1], [NACH, -2, 9.4, -3], [STOLZ, -2.6, 11.2, 0.8], [STOTTER, -2.6, 10.4, 2], [AUS + 0.1, -3, 8, -5], [AUS + 0.21, -3, 10.4, 4.6], [AUS + 0.31, -3, 8, -5], [STOSS, -3.2, 8.4, -4], [BODEN, -3, 11, -2.6]],
      l: [[AB, 2.4, 12, 1], [AB + 0.2, 2.4, 9.6, -2.4], [1.36, 2.4, 11.2, -0.8], [RECHTS, 3.8, 11, 0.8], [LINKS, 1.6, 8, -5], [LINKS + 0.1, 1.8, 7.8, -5], [NACH, 3.4, 11, 1], [STOLZ, 2.6, 6.8, -3.4], [STOLZ + 0.18, 2.6, 8, -3.4], [STOTTER, 2.6, 7.4, -2.8], [AUS + 0.1, 3, 10.4, 4.6], [AUS + 0.21, 3, 8, -5], [AUS + 0.31, 3, 10.4, 4.2], [STOSS, 3.4, 10.4, -0.4], [BODEN, 3.4, 9, 1]],
    },
    frei: { r: [[0, 0], [AB + 0.03, 0], [AB + 0.12, 1], [BODEN - 0.12, 1], [BODEN, 0]], l: [[0, 0], [AB + 0.03, 0], [AB + 0.12, 1], [BODEN - 0.04, 1], [BODEN + 0.1, 0]] },
    knie: { r: [[0, -0.2, 0, -1], [0.95, -0.55, 0, -1], [1.5, -0.3, 0, -1], [5.34, -0.2, 0, -1]], l: [[0, 0.2, 0, -1], [0.95, 0.55, 0, -1], [1.5, 0.3, 0, -1], [5.34, 0.2, 0, -1]] },
  }),
  props: [
    { on: "body", from: DA, to: WEG, parts: JETPACK }, { on: "right_arm", from: 0.32, to: RISS + 0.12, parts: LEINE },
    { on: "body", from: ZUEND, to: AB + 0.02, parts: strahl(2.8, 0.9) }, { on: "body", from: AB + 0.02, to: 1.4, parts: strahl(12, 1.05) }, { on: "body", from: 1.4, to: 2.4, parts: strahl(9.5) }, { on: "body", from: 2.4, to: STOTTER, parts: strahl(10, 1.15) },
    { on: "body", from: STOTTER + 0.07, to: AUS, parts: strahl(3, 0.8) }, { on: "body", from: STOSS - 0.03, to: STOSS + 0.13, parts: strahl(9, 1.1) },
  ],
  particles: [
    { kind: "smoke", from: RISS, to: 0.7, at: [0, 11, 6], rate: 40, spread: 3 }, { kind: "smoke", from: 0.95, to: 1.3, half: "lower", at: [0, 22, 3], rate: 40, spread: 9 },
    ...[-TX, TX].map((x) => ({ kind: "flame", from: AB, to: STOTTER, at: [x, 18, TZ], rate: 22, spread: 2 })), { kind: "smoke", from: STOTTER, to: WEG + 0.1, at: [0, 7, 7], rate: 26, spread: 3 }, { kind: "smoke", from: BODEN, to: BODEN + 0.16, half: "lower", at: [0, 23, 0], rate: 40, spread: 9 },
  ],
  sounds: [{ t: DA, sound: "pop" }, { t: RISS, sound: "whoosh" }, { t: AB, sound: "boom" }, { t: STOTTER, sound: "pop" }, { t: STOSS - 0.03, sound: "whoosh" }, { t: BODEN, sound: "step" }, { t: FUSS2, sound: "step" }, { t: WEG, sound: "pop" }],
};
export default [jetpack];
