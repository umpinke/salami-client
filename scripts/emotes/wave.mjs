/** Winken: Gewicht auf dem linken Bein, linke Hand an der Hüfte. Der rechte Ellbogen steht ruhig auf Schulterhöhe, der Unterarm winkt daraus: weit, weit, dann klein und schnell. */
import { figur } from "./werkzeug.mjs";

/** Winktakt: Unterarm außen – innen – außen …; der dritte Schwung ist kürzer und kleiner. */
const AUSSEN = [0.58, 1.06, 1.49], INNEN = [0.83, 1.29, 1.69];
/** Schlüssel für alle Umkehrpunkte in der richtigen Reihenfolge, um `spaeter` versetzt. */
const takt = (aussen, innen, spaeter = 0) => AUSSEN.flatMap((t, i) => [[t + spaeter, ...aussen(i)], [INNEN[i] + spaeter, ...innen(i)]]);
const wave = {
  id: "wave", names: { en_us: "Wave", de_de: "Winken" }, duration: 2.6, icon: 0.96,
  ...figur({
    dauer: 2.6,
    // Hüfte ohne Feder und auf denselben Zeiten wie `tief`: so stehen die Füße ruhig
    rumpf: [
      [0, 0, null, 0, 0, 0, 0], [0.2, -0.8, null, 0, 3, 5, -2], [0.42, 2, null, 0, -2, -5, -5], ...takt(() => [2.3, null, 0, -1, -4, -5], () => [1.2, null, 0, -1, -4, -3]),
      [2.12, 0.9, null, 0, 2, -3, -2], [2.55, 0, null, 0, 0, 0, 0],
    ],
    taille: [
      [0, 0, 0, 0], [0.2, 9, 10, 5], [0.44, -4, -5, 14], ...takt(() => [-2, -5, 17], (i) => [1, -1, [8, 9, 11][i]], 0.06), [2.14, 8, 1, 1], [2.55, 0, 0, 0],
    ],
    tief: [[0, 0], [0.2, 1.7], [0.42, 0.3], ...takt(() => [0.4], (i) => [[1.6, 1.4, 0.9][i]]), [2.12, 1.5], [2.55, 0]],
    fr: [[0, 0, 0], [0.14, 0, 0], [0.34, -2.4, -2], [1.98, -2.4, -2], [2.2, 0, 0]],
    hr: [[0, 0], [0.1, 0], [0.24, 1.8], [0.36, 0], [1.94, 0], [2.08, 1.6], [2.22, 0]],
    ra: [[0, 0, 0, 4], [0.18, 14, 0, 0], [0.4, -10, 0, 90], ...takt(() => [-5, 0, 83], () => [-5, 0, 88]), [1.9, -6, 0, 88], [2.32, 2, 0, 4], [2.54, 0, 0, 4]],
    re: [[0, 8, 0], [0.18, 40, 0], [0.38, 88, -80], ...takt((i) => [[22, 26, 40][i], -90], (i) => [[82, 80, 72][i], -90]), [1.92, 72, -90], [2.16, 76, -30], [2.54, 8, 0]],
    lh: [[0, 6.8, 10.8, -0.8], [0.2, 7.6, 10, -2], [0.5, 6.9, 7.4, -1.6], [1.85, 6.9, 7.4, -1.6], [2.3, 6.8, 10.8, -0.8]],
    lhin: [[0, 0, 0.2, 1], [0.4, 1, 0, 0.6], [1.9, 1, 0, 0.6], [2.3, 0, 0.2, 1]],
    kopf: [[0, 0, 0, 0], [0.22, -5, -9, -3], [0.54, -4, 5, -18], [0.88, -2, 3, -5], [1.12, -4, 5, -16], [1.35, -2, 3, -5], [1.55, -4, 5, -14], [1.74, 1, 3, -8], [1.92, -8, 4, -13], [2.2, -6, 2, -4], [2.55, 0, 0, 0]],
    feder: { taille: [5, 0.7], rumpf: false, re: [8, 0.7], ra: [7, 0.65] },
    genau: { lb: 0.3, rb: 0.3, rumpf: 0.3 },
  }),
};
export default [wave];
