/** Schulterzucken: kurz in die Knie, dann fliegen Ellbogen und Hände auf, der Kopf sinkt schief zwischen die Schultern und alles hebt sich im Halten noch einmal nach; einmal kleiner und schneller zur anderen Seite, mit Kopfschütteln, dann fallen die Arme. */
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

/** Hand und Ellbogenrichtung rechts; links gespiegelt. Unterarme flach nach außen, Handflächen offen. */
const HAENGT = [6.8, 10.8, -0.8], TIEF = [6.4, 9.4, -4.4], HOCH = [11, 0.6, -4.2], HALT = [11, 2.6, -4.4], ATMET = [10.9, 0.5, -4.3];
const SENKT = [10.8, 5.6, -4.6], HOCH2 = [11, 1.6, -4], HALT2 = [10.7, 3.6, -4.5], WIPPT = [11, 2.1, -4.3];
const arm = (s, weg) => weg.map(([t, [x, y, z], ...kurve]) => [t, s * x, y, z, ...kurve]);
const hin = (s) => [[0, s * 0.2, 0.2, 1], [0.24, s * 0.7, 0.4, 0.8], [0.4, s * 0.5, 1, 0.4], [1.7, s * 0.5, 1, 0.4], [2, s * 0.2, 0.2, 1]];
const NULL = [0, 0, 0], WEIT = [-2.2, 0, 0];
/** Kurve MITTE: auf halbem Weg ein eigenes Schlüsselbild (anziehen, abbremsen – kein Halt dazwischen), damit die Sohlen auch bei fast gestreckten Knien nicht einsinken. */
const MITTE = "mitte", halb = (a, b) => (Array.isArray(a) ? a.map((w, i) => (w + b[i]) / 2) : (a + b) / 2);
const mitten = (keys) => keys.flatMap((k, i) => (k[7] === MITTE ? [[...k.slice(0, 7), "in"], [...k.slice(0, 7).map((w, j) => halb(w, keys[i + 1][j])), "out"]] : [k]));
/** Zwei weiche Knie (die Hüfte geht dabei nach hinten, die Schienbeine bleiben fast senkrecht), dazwischen wandert das Gewicht nach links und nach rechts. */
const stand = steht(mitten([
  [0, 0, 0, 0, NULL, NULL, NULL, MITTE], [0.1, 0.2, 0.6, 0.4, [1, 0, 0], NULL, NULL], [0.2, 0.5, 1.7, 1.3, [4, 0, 0], [-1.1, 0, 1.2], NULL], [0.3, 0.5, 1.8, 1.4, [3, 0, -1], WEIT, NULL, MITTE],
  [0.46, 1.2, 0.6, 0.2, [-3, 0, -3], WEIT, NULL, MITTE], [0.63, 1.2, 1.1, 0.8, [-1, 0, -2.5], WEIT, NULL], [0.78, 1.3, 0.5, 0.1, [-3, 0, -3], WEIT, NULL], [0.94, 0.9, 1, 0.5, [-1, 0, -2], WEIT, NULL], [1.1, 0.1, 1.5, 1.1, [2, 0, 0], WEIT, NULL, MITTE],
  [1.26, -1.5, 0.7, 0.25, [-2, 0, 3], WEIT, NULL, MITTE], [1.42, -1.5, 1, 0.4, [-1, 0, 2.5], WEIT, NULL], [1.7, -1.3, 0.9, 0.3, [-1, 0, 2], WEIT, NULL, MITTE], [1.9, 0.2, 1.6, 1.2, [3, 0, 0], WEIT, NULL],
  [2.02, 0.4, 1, 0.7, [2, 0, 0], [-1.1, 0, 1.2], NULL], [2.14, 0.2, 0.4, 0.3, [1, 0, 0], NULL, NULL, MITTE], [2.35, 0, 0, 0, NULL, NULL, NULL],
]));
const bewegung = figur({
  dauer: 2.4,
  taille: [
    [0, 0, 0, 0], [0.24, 15, 0, 0], [0.47, -8, 4, 6], [0.62, -3, 4, 5], [0.79, -8, 4, 7], [0.96, -3, 3, 4], [1.1, 6, 0, 0], [1.28, -4, -4, -6], [1.68, -1, -3, -5], [1.94, 12, 0, 0], [2.35, 0, 0, 0],
  ],
  rh: arm(-1, [[0, HAENGT], [0.24, TIEF, "in"], [0.44, HOCH], [0.62, HALT], [0.78, ATMET], [0.95, HALT], [1.09, SENKT, "in"], [1.24, HOCH2], [1.38, HALT2], [1.52, WIPPT], [1.68, HALT2, "in"], [1.94, [7.2, 10.6, 0.4]], [2.12, [7.4, 10.3, -2.2]], [2.35, HAENGT]]),
  lh: arm(1, [[0, HAENGT], [0.25, TIEF, "in"], [0.455, HOCH], [0.63, HALT], [0.8, ATMET], [0.97, HALT], [1.1, SENKT, "in"], [1.255, HOCH2], [1.4, HALT2], [1.54, WIPPT], [1.7, HALT2, "in"], [1.97, [7.2, 10.6, 0.4]], [2.14, [7.4, 10.3, -2.2]], [2.35, HAENGT]]),
  rhin: hin(-1), lhin: hin(1),
  // erst schief zur einen Seite, beim zweiten Mal stärker zur anderen und dabei ein kurzes Kopfschütteln
  kopf: [
    [0, 0, 0, 0], [0.22, 10, 0, 0], [0.5, 2, -7, 17], [0.64, 3, -7, 16], [0.8, -4, -13, 21], [0.96, 1, -6, 13], [1.1, 8, 0, 2], [1.3, 3, 14, -20], [1.42, 3, -8, -18], [1.54, 3, 12, -18], [1.7, 4, 2, -14], [1.96, 10, 1, -2], [2.35, 0, 0, 0],
  ],
  feder: { taille: [7, 0.7], rh: [6, 0.6], lh: [6, 0.6], kopf: [7, 0.7] },
});
const shrug = {
  id: "shrug", names: { en_us: "Shrug", de_de: "Schulterzucken" }, duration: 2.4, icon: 0.8,
  waist: bewegung.waist, body: stand.body, tracks: { ...bewegung.tracks, ...stand.tracks },
};
export default [shrug];
