/** Klatschen: zweimal weit ausholen und anerkennend zuschlagen, dann schneller Applaus, der höher und weiter wird; der letzte Schlag sitzt, die Hände bleiben zusammen, dazu ein Nicken. */
import { biegung, dreh, glied, greife, mal, um, winkel } from "./gelenk.mjs";
import { figur } from "./werkzeug.mjs";

/** Hier treffen sich die Hände. */
const GROSS = [0.44, 0.9], SCHNELL = [1.24, 1.45, 1.65, 1.84, 2.1];
const SCHLAG = [...GROSS, ...SCHNELL], LETZTER = SCHNELL.at(-1);
/** Orte der rechten Hand im Raum der Brust; die Hände sind 4 Pixel dick, bei x ∓2,2 liegen die schrägen Unterarme aneinander. */
const gross = { zu: [-2.25, 3.4, -7.5], auf: [-9.6, 1.4, -4.8] };
const schnell = (i) => ({ zu: [-2.2, 4.3 - i * 0.5, -7.4], auf: i < 4 ? [-5.6 - i * 0.6, 4.1 - i * 0.5, -6.6] : [-9, 1.6, -5.2] });

/** Dieselbe Drehung mit den Winkeln, die am nächsten an den vorigen liegen – sonst springt die Spur. */
function nah(vor, rot) {
  const fern = (r) => Math.max(...r.map((w, i) => Math.abs(w - vor[i])));
  const [a, b] = [rot, [rot[0] + 180, 180 - rot[1], rot[2] + 180]].map((r) => r.map((w, i) => w + 360 * Math.round((vor[i] - w) / 360)));
  return fern(a) <= fern(b) ? a : b;
}
const bild = (t, rot, bend, curve) => ({ t: +t.toFixed(3), rot: rot.map((w) => +w.toFixed(1) || 0), bend: +bend.toFixed(1), ...(curve ? { curve } : {}) });

/**
 * Arm als fertige Spur: Haltungen genau auf den Schlägen, statt sie durchs Werkzeug zu nähern – so treffen sich die Hände auf den Ton und
 * bleiben kurz aneinander. `s` = −1 rechts, 1 links; die rechte Hand liegt einen halben Pixel höher.
 */
function klatscht(teil, s) {
  const HAENGT = [[-6.5, 10.95, -0.5], [-0.2, 0.2, 1]], HIN = [-0.8, 1, 0.2];
  const orte = [[0, ...HAENGT]];
  for (const t of SCHLAG) {
    const i = SCHNELL.indexOf(t), { zu, auf } = i < 0 ? gross : schnell(i), ruhig = i < 0 || t === LETZTER, weg = ruhig ? 0.15 : 0.1, haelt = t === LETZTER ? 0.2 : i < 0 ? 0.06 : 0.04;
    if (t === SCHLAG[0]) orte.push([t - weg - 0.1, [-9, 5, -4], HIN]);
    // im Applaus heben sich die Ellbogen beim Öffnen von Schlag zu Schlag weiter – so sieht man den Takt auch von hinten
    // aneinander geben die Hände ein wenig nach, erst dann gehen sie auseinander
    orte.push([t - weg, auf, ruhig ? HIN : [-1, 0.85 - i * 0.12, 0.2], "in"], [t, zu, HIN, "linear"], [t + haelt, [zu[0], zu[1] + 0.3, zu[2] + 0.2], HIN, ruhig ? "sine" : "out"]);
  }
  orte.push([2.5, [-6.4, 7, -4.6], [-0.6, 0.8, 0.6]], [2.8, ...HAENGT]);
  let vor = [0, 0, 0];
  return {
    keys: orte.map(([t, [x, y, z], [hx, hy, hz], curve]) => {
      const schraeg = y > 10 ? 0 : s < 0 ? -0.25 : 0.25;
      const { rot, grad } = greife(teil, [-s * x, y + schraeg, z], [-s * hx, hy, hz]);
      return bild(t, (vor = nah(vor, rot)), grad, curve);
    }),
  };
}

/**
 * Hüfte und beide Beine aus einer Liste [Zeit, Hüfte x, tief, Drehung x, y, z, rechter Fuß x, z, angehoben]: gleiche Zeiten und gleiche Wege, darum
 * rutschen und zittern die Füße nicht.
 */
function steht(keys) {
  const bein = (teil, s) => {
    let vor = [0, 0, 0];
    return {
      keys: keys.map(([t, x, tief, rx, ry, rz, fx, fz, hub]) => {
        const ganz = winkel([rx, ry, rz]), fuss = s < 0 ? [s * 1.9 + fx - x, 12 - tief - hub, fz] : [s * 1.9 - x, 12 - tief, 0];
        let kippt = 0, da;
        // die Sohle steht schräg, wenn der Unterschenkel kippt: so weit anheben, dass keine Ecke im Boden steckt
        for (let n = 0; n < 5; n++) {
          const v = dreh(um(ganz), [fuss[0], fuss[1] - kippt, fuss[2]]);
          da = greife(teil, [v[0], v[1] + 12, v[2]], [s * 0.18, 0, -1]);
          const quer = mal(ganz, glied(teil, da.rot, biegung(teil, da.grad)).haupt.r);
          kippt = 2 * Math.abs(quer[3]) + 2 * Math.abs(quer[5]);
        }
        return bild(t, (vor = nah(vor, da.rot)), da.grad);
      }),
    };
  };
  return {
    body: { keys: keys.map(([t, x, tief, rx, ry, rz]) => ({ t, pos: [x, tief, 0], rot: [rx, ry, rz] })) },
    tracks: { right_leg: bein("right_leg", -1), left_leg: bein("left_leg", 1) },
  };
}

/** Im Applaus wechselt das Gewicht auf jeden zweiten Schlag die Seite. */
const stand = steht([
  [0, 0, 0, 0, 0, 0, 0, 0, 0], [0.08, -0.2, 0.3, -1, -1, 0, 0, 0, 0], [0.17, -0.4, 0.7, -3, -2, 1, -1.2, 0.4, 1.4], [0.26, -0.4, 0.5, -4, -3, 1, -2.4, 0.8, 0],
  [0.46, 0.9, 2.6, 4, 2, -2, -2.4, 0.8, 0], [0.72, 0.5, 0.6, -4, 3, -1, -2.4, 0.8, 0], [0.92, -0.9, 2.8, 5, -2, 2, -2.4, 0.8, 0], [1.1, 0.6, 0.7, 1, -3, -1, -2.4, 0.8, 0],
  [1.24, 1.8, 2.3, 0, -4, -4, -2.4, 0.8, 0], [1.45, 0, 0.7, 0, 0, 0, -2.4, 0.8, 0], [1.65, -1.8, 2.3, 0, 4, 4, -2.4, 0.8, 0], [1.84, 0, 0.7, 0, 0, 0, -2.4, 0.8, 0],
  [1.95, 0.4, 0.3, -4, 0, 0, -2.4, 0.8, 0], [2.12, 0.8, 2.8, 4, 0, -2, -2.4, 0.8, 0], [2.3, 0.5, 1.4, 1, 0, -1, -2.4, 0.8, 0], [2.42, 0.4, 1.6, 2, 0, 0, -2.4, 0.8, 0], [2.54, 0.2, 1.1, 2, 0, 0, -1.2, 0.4, 1.3],
  [2.66, 0, 0.5, 0, 0, 0, 0, 0, 0], [2.82, 0, 0, 0, 0, 0, 0, 0, 0],
]);
const bewegung = figur({
  dauer: 2.9,
  taille: [
    [0, 0, 0, 0], [0.26, -12, 0, 1, "in"], [0.46, 14, 0, 3], [0.72, -11, 0, 0, "in"], [0.92, 16, 0, -3],
    ...SCHNELL.slice(0, 4).flatMap((t, i) => { const w = [1, 0, -1, 0][i]; return [[t - 0.1, 0, 7 * w, 9 * w], [t + 0.02, 8, 9 * w, 9 * w]]; }),
    [1.95, -11, 0, 0, "in"], [2.12, 12, 0, 2], [2.32, 5, 0, 1], [2.48, 8, 0, 0], [2.82, 0, 0, 0],
  ],
  // der Blick bleibt beim Gegenüber, während die Brust in den Schlag geht; am Ende ein Nicken
  kopf: [
    [0, 0, 0, 0], [0.28, 4, 0, 0], [0.48, -10, 0, 4], [0.74, 4, 0, 3], [0.95, -12, 0, -5], [1.26, -8, 5, 6], [1.47, -8, 0, 0], [1.67, -8, -5, -6], [1.86, -8, 0, 0], [1.97, 3, 0, 0],
    [2.12, -14, 0, 3], [2.26, 7, 0, 5], [2.44, -11, 0, 3], [2.82, 0, 0, 0],
  ],
  feder: { taille: [8, 0.75], kopf: [6, 0.6] },
});
const clap = {
  id: "clap", names: { en_us: "Clap", de_de: "Klatschen" }, duration: 2.9, icon: 1.67,
  waist: bewegung.waist, body: stand.body, tracks: { head: bewegung.tracks.head, ...stand.tracks, right_arm: klatscht("right_arm", -1), left_arm: klatscht("left_arm", 1) },
  sounds: SCHLAG.map((t) => ({ t, sound: "step" })),
};
export default [clap];
