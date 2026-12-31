/** Facepalm: „Ernsthaft?“ mit offenen Händen, die Hand klatscht ins Gesicht, Oberkörper und Knie sacken weg; Kopfschütteln hinter der Hand, die linke in der Hüfte; zuletzt wischt die Hand langsam übers Gesicht und fällt. */
import { biegung, dreh, glied, greife, mal, um, winkel } from "./gelenk.mjs";
import { figur } from "./werkzeug.mjs";

/** Dieselbe Drehung mit den Winkeln, die am nächsten an den vorigen liegen – sonst springt die Spur. */
function nah(vor, rot) {
  const fern = (r) => Math.max(...r.map((w, i) => Math.abs(w - vor[i])));
  const [a, b] = [rot, [rot[0] + 180, 180 - rot[1], rot[2] + 180]].map((r) => r.map((w, i) => w + 360 * Math.round((vor[i] - w) / 360)));
  return fern(a) <= fern(b) ? a : b;
}
const rund = (v, n = 1) => +v.toFixed(n) || 0;

/**
 * Hüfte und beide Beine aus einer Liste [Zeit, Hüfte x, z, tief, Drehung [x, y, z], Fuß rechts, Fuß links, Kurve]; ein Fuß ist [x, z, angehoben].
 * Alle drei Spuren haben dieselben Zeiten und Wege, darum rutschen und zittern die Füße nicht.
 */
function steht(keys) {
  const bein = (teil, s) => {
    let vor = [0, 0, 0];
    return {
      keys: keys.map(([t, x, z, tief, rot, rechts, links, curve]) => {
        const ganz = winkel(rot), [fx, fz, hub] = s < 0 ? rechts : links;
        let kippt = 0, da;
        // die Sohle steht schräg, wenn der Unterschenkel kippt: so weit anheben, dass keine Ecke sichtbar im Boden steckt (0,1 Pixel)
        for (let n = 0; n < 40; n++) {
          const v = dreh(um(ganz), [s * 1.9 + fx - x, 12 - tief - hub - kippt, fz - z]);
          da = greife(teil, [v[0], v[1] + 12, v[2]], [s * 0.18, 0, -1]);
          const quer = mal(ganz, glied(teil, da.rot, biegung(teil, da.grad)).haupt.r);
          kippt = Math.max(0, 2 * Math.abs(quer[3]) + 2 * Math.abs(quer[5]) - 0.1);
        }
        if (da.daneben > 0.3) console.warn(`  ${teil} bei ${t} s: ${da.daneben.toFixed(1)} Pixel zu kurz`);
        return { t, rot: (vor = nah(vor, da.rot)).map((w) => rund(w)), bend: rund(da.grad), ...(curve ? { curve } : {}) };
      }),
    };
  };
  return {
    body: { keys: keys.map(([t, x, z, tief, rot, , , curve]) => ({ t, pos: [x, tief, z], rot, ...(curve ? { curve } : {}) })) },
    tracks: { right_leg: bein("right_leg", -1), left_leg: bein("left_leg", 1) },
  };
}

/** Beim Schlag trifft die Hand das Gesicht; bis LOS bleibt sie daran, zuletzt wischt sie es hinunter. */
const SCHLAG = 0.74, LOS = 2.5;
/** Handfläche flach auf den Augen: Der Unterarm liegt nur dann am Gesicht an, wenn der Kopf etwa 30 Grad zur Hand gedreht ist – die Brust dreht dagegen. */
const FEST = [0.5, -4, -6.25];
/**
 * [Zeit, Kopf x, y, z, Hand im Raum des Kopfs (Gesicht bei z −4, die Hand ist 4 dick), Kurve]. Kopf und Hand haben hier dieselben Zeiten und
 * keine Feder: So bleibt die Hand beim Schütteln auf dem Gesicht liegen.
 */
const GESICHT = [
  [SCHLAG, 4, 28, -2, FEST, "out"], [0.88, 16, 32, 3, FEST], [1.06, 6, 30, 0, FEST],
  [1.3, 7, 42, 5, FEST], [1.54, 9, 23, -3, [0.5, -4, -6.4]], [1.76, 8, 40, 5, FEST], [1.94, 9, 28, 0, FEST],
  [2.08, 1, 30, 0, FEST], [LOS, 3, 27, 0, [-0.4, 0.8, -6.6], "in"],
];
const hand = GESICHT.map(([t, x, y, z, ort, kurve]) => [t, ...dreh(winkel([x, y, z]), ort), ...(kurve ? [kurve] : [])]);
const kopf = GESICHT.map(([t, x, y, z, , kurve]) => [t, x, y, z, ...(kurve ? [kurve] : [])]);

const NULL = [0, 0, 0], WEIT = [-1.6, 0, 0];
/** Beim Schlag sackt die Hüfte nach hinten unten (die Schienbeine bleiben fast senkrecht), zum Seufzer hebt sie sich noch einmal. */
const stand = steht([
  [0, 0, 0, 0, NULL, NULL, NULL], [0.1, 0.3, 0.3, 0.2, [-1, 0, 0], NULL, NULL], [0.2, 0.4, 0.5, 0.4, [-2, 0, 0], [-0.8, 0, 1.2], NULL], [0.32, 0.3, 0.5, 0.3, [-3, 0, 0], WEIT, NULL],
  [0.56, 0.4, 0.4, 0, [-5, 3, 0], WEIT, NULL, "in"], [0.74, 0, 1.2, 0.6, [1, -4, 0], WEIT, NULL, "out"], [0.88, -0.7, 2.4, 2, [7, -10, 1], WEIT, NULL], [1.1, -0.6, 1.9, 1, [4, -9, 1], WEIT, NULL],
  [1.42, -1, 1.9, 1.1, [4, -10, 1.5], WEIT, NULL], [1.65, -0.4, 1.9, 1, [4, -8, 0.5], WEIT, NULL], [1.9, -0.8, 2, 1.2, [5, -9, 1], WEIT, NULL], [2.12, -0.5, 1.2, 0.3, [2, -8, 1], WEIT, NULL],
  [2.5, -0.3, 1.5, 0.7, [3, -5, 0], WEIT, NULL], [2.72, 0.1, 1.9, 1.3, [5, 0, 0], WEIT, NULL], [2.85, 0.4, 1.2, 0.8, [3, 0, 0], [-0.8, 0, 1.2], NULL], [2.97, 0.2, 0.5, 0.3, [1, 0, 0], NULL, NULL], [3.2, 0, 0, 0, NULL, NULL, NULL],
]);
const bewegung = figur({
  dauer: 3.25, kopfBasis: "none",
  taille: [
    [0, 0, 0, 0], [0.32, -8, 0, 0], [0.56, -12, 14, 0, "in"], [0.86, 24, -24, 2], [1.1, 14, -18, 2], [1.32, 14, -13, 3], [1.56, 16, -25, 0], [1.78, 15, -14, 3], [1.96, 16, -18, 2], [2.12, 5, -18, 1], [2.5, 10, -12, 0], [2.74, 16, 0, 0], [3.2, 0, 0, 0],
  ],
  kopf: [[0, 0, 0, 0], [0.32, -14, 0, 6], [0.56, -18, 6, 8, "in"], ...kopf, [2.76, 18, 5, 0], [3.2, 0, 0, 0]],
  rh: [[0, -6.8, 10.8, -0.8], [0.32, -10.4, 7, -4.6], [0.56, -10.6, 1, -5.6, "in"], ...hand, [2.64, -6, 7.2, -6], [2.8, -7, 10.4, -2.6], [2.96, -6.8, 10.9, -0.2], [3.2, -6.8, 10.8, -0.8]],
  rhin: [[0, -0.2, 0.2, 1], [0.32, -0.8, 1, 0.2], [0.56, -0.6, 0.8, 0.1], [0.8, -0.7, 0.7, 0.1], [2.1, -0.7, 0.7, 0.1], [LOS, -0.6, 1, 0.2], [2.78, -0.4, 0.4, 1], [2.96, -0.2, 0.2, 1]],
  // die linke Hand stützt sich nach dem Schlag in die Hüfte
  lh: [[0, 6.8, 10.8, -0.8], [0.32, 10.4, 7, -4.6], [0.56, 10.4, 6.6, -4.4, "in"], [0.86, 8.6, 9.6, -4.4], [1.14, 6.7, 7.7, -1], [2.5, 6.7, 7.7, -1], [2.8, 7.2, 10.5, -1.8], [3.2, 6.8, 10.8, -0.8]],
  lhin: [[0, 0.2, 0.2, 1], [0.32, 0.8, 1, 0.2], [0.6, 0.8, 1, 0.2], [0.9, 0.8, 0.3, 0.8], [1.12, 1, 0, 0.6], [2.5, 1, 0, 0.6], [2.8, 0.2, 0.2, 1]],
  feder: { taille: [7, 0.8], kopf: false, rh: false },
});
const facepalm = {
  id: "facepalm", names: { en_us: "Facepalm", de_de: "Facepalm" }, duration: 3.25, icon: 1.08,
  waist: bewegung.waist, body: stand.body, tracks: { ...bewegung.tracks, ...stand.tracks },
  sounds: [{ t: SCHLAG, sound: "step" }],
};
export default [facepalm];
