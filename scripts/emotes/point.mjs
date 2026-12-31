/** Zeigen: weit ausholen wie mit einem Bogen, Ausfallschritt, der gestreckte Arm schnellt dorthin, wohin man schaut, die linke Hand sitzt in der Hüfte; dann tippt er zweimal nach. */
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

const NULL = [0, 0, 0], HINTEN = [-1.4, 3.6, 0], VORN = [0.8, -5.6, 0];
/**
 * Rechter Fuß zurück, Gewicht nach hinten, dann Ausfallschritt links: Das hintere Bein ist lang (tief ist dafür genau auf die Hüfte z abgestimmt),
 * das vordere Knie gibt bei jedem Tippen nach.
 */
const stand = steht([
  [0, 0, 0, 0, NULL, NULL, NULL], [0.06, 0.3, 0.2, 0.2, [0, 2, 0], NULL, NULL], [0.15, 0.3, 1.2, 0.6, [-2, 7, 0], [-0.7, 1.8, 1.4], NULL], [0.25, -0.2, 2.6, 0.9, [-3, 12, 0], HINTEN, NULL], [0.36, -0.5, 3.2, 1.2, [-4, 16, 0], HINTEN, [0, -0.6, 1.2], "in"],
  [0.43, -0.3, 1.2, 0.8, [0, 7, 0], HINTEN, [0.4, -2.6, 2.2], "linear"], [0.48, -0.1, -0.8, 0.7, [3, -4, 0], HINTEN, [0.7, -4.6, 1.4], "linear"], [0.53, 0, -3, 1.05, [6, -13, 0], HINTEN, VORN], [0.7, 0, -2.4, 0.7, [4, -12, 0], HINTEN, VORN], [0.98, 0, -2.2, 0.6, [3, -11, 0], HINTEN, VORN],
  [1.14, 0, -2.8, 0.95, [5, -13, 0], HINTEN, VORN], [1.28, 0, -1.9, 0.5, [2, -11, 0], HINTEN, VORN], [1.44, 0, -3.2, 1.2, [6, -14, 0], HINTEN, VORN], [1.64, 0, -2.2, 0.6, [3, -11, 0], HINTEN, VORN], [1.7, -0.1, -1.6, 0.5, [3, -9, 0], HINTEN, [0.7, -4.8, 0.9]], [1.77, -0.3, -0.6, 0.5, [2, -6, 0], HINTEN, [0.4, -3, 1.7]],
  [1.9, -0.1, 1.2, 0.8, [2, -2, 0], HINTEN, NULL], [2.02, 0.3, 0.8, 0.7, [2, 0, 0], [-0.7, 1.8, 1.4], NULL], [2.14, 0.1, 0.3, 0.3, [1, 0, 0], NULL, NULL], [2.35, 0, 0, 0, NULL, NULL, NULL],
]);
const bewegung = figur({
  dauer: 2.4, armBasis: "head",
  // Brust nach links gedreht (rechte Schulter vor); Arm und Kopf gleichen das aus und zeigen geradeaus
  taille: [
    [0, 0, 0, 0], [0.36, -6, 20, -5, "in"], [0.57, 7, -22, 3], [0.74, 3, -18, 2], [1, 1, -17, 2], [1.15, 5, -20, 2], [1.29, 0, -16, 2], [1.45, 7, -21, 2], [1.64, 2, -17, 2], [2.02, 7, 0, 0], [2.35, 0, 0, 0],
  ],
  // aus dem gespannten Ellbogen: erst kommt der Ellbogen nach vorn, dann streckt sich der Unterarm; getippt wird nur aus dem Ellbogen
  ra: [
    [0, 0, 0, 4], [0.2, 40, 4, 44, "linear"], [0.38, 40, 8, 86, "in"], [0.46, -55, 22, 14, "linear"], [0.55, -97, 32, 0], [0.72, -91, 28, 0], [0.98, -90, 28, 0], [1.08, -80, 27, 0, "in"], [1.15, -90, 30, 0], [1.29, -76, 26, 0, "in"], [1.43, -92, 31, 0], [1.64, -90, 28, 0], [1.78, -80, 24, 0, "in"], [2.07, 4, 0, 11], [2.35, 0, 0, 4],
  ],
  re: [[0, 8, 0], [0.2, 84, 0, "linear"], [0.38, 118, 0, "in"], [0.46, 95, 0, "linear"], [0.55, 2, 0], [0.98, 3, 0], [1.07, 38, 0, "in"], [1.15, 0, 0], [1.29, 48, 0, "in"], [1.43, 0, 0], [1.64, 3, 0], [1.82, 50, 0], [2.07, 16, 0], [2.35, 8, 0]],
  lh: [[0, 6.8, 10.8, -0.8], [0.18, 8.4, 9.6, -2], [0.46, 6.5, 7.9, -0.7], [1.76, 6.5, 7.9, -0.7], [2.12, 6.8, 10.8, -0.8]],
  lhin: [[0, 0, 0.2, 1], [0.36, 1, -0.1, 0.5], [1.8, 1, -0.1, 0.5], [2.12, 0, 0.2, 1]],
  kopf: [[0, 0, 0, 0], [0.34, 4, -30, 5], [0.6, -8, 36, 0], [0.78, -4, 30, 0], [1, -4, 29, 0], [1.1, -7, 29, 0], [1.2, 1, 32, 0], [1.33, -7, 28, 0], [1.49, 3, 34, 0], [1.68, -4, 29, 4], [2.06, -6, 2, 0], [2.35, 0, 0, 0]],
  feder: { taille: [7, 0.7], ra: [10, 0.65], re: [11, 0.75], kopf: [7, 0.75] },
});
const point = {
  id: "point", names: { en_us: "Point", de_de: "Zeigen" }, duration: 2.4, icon: 0.82,
  waist: bewegung.waist, body: stand.body, tracks: { ...bewegung.tracks, ...stand.tracks },
  sounds: [{ t: 0.42, sound: "whoosh" }, { t: 0.53, sound: "step" }],
};
export default [point];
