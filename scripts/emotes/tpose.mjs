/**
 * T-Pose: Die Figur schaut sich verstohlen um, reibt sich die Hände – und schnappt in die T-Pose. Der linke Arm fällt erst einmal wieder herunter; ein
 * strenger Blick, dann sitzt auch er. Ab da ist sie ein Brett: hebt ungerührt ab, dreht sich, schlägt ein Rad, fliegt eine Runde Flugzeug. Dann geht
 * ihr der Schwung aus, sie fällt wie eine Spielfigur auf den Boden, kippelt aus, lässt die Arme fallen und tut, als wäre nichts gewesen. Nach 15 Sekunden
 * steht sie wieder wie am Anfang – die Schleife schließt sich (`cycle`).
 */
import { biegung, dreh, glied, greife, mal, um, winkel } from "./gelenk.mjs";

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

/** Arm aus Handpunkten (Raum der Brust) oder freien Drehungen: [Zeit, { hand, hin } | { rot, bend }, Kurve]. */
function arm(teil, keys) {
  let vor = [0, 0, 0];
  return {
    cycle: ENDE,
    keys: keys.map(([t, { hand, hin, rot, bend = 0 }, curve]) => {
      if (hand) { const da = greife(teil, hand, hin); [rot, bend] = [nah(vor, da.rot), da.grad]; }
      vor = rot;
      return { t, rot: rot.map((w) => rund(w)), ...(bend ? { bend: rund(bend) } : {}), ...(curve ? { curve } : {}) };
    }),
  };
}

/** Arme schnappen auf, linker Arm versucht es, sitzt, abheben, Drehung, Rad, Flugzeug, Antrieb aus, Boden, Arme fallen. */
const SNAP = 1.5, VERSUCH = 2.02, SITZT = 2.62, AB = 3.5, DREHT = 4.7, RAD = 8.5, FLUG = 10.3, AUS = 12.86, BODEN = 13.2, SCHLAFF = 14.02, ENDE = 15;
const NULL = [0, 0, 0];

// ------------------------------------------------------------------ Hüfte und Beine

const stand = steht([
  [0, 0, 0, 0, NULL, NULL, NULL], [0.3, 0.8, 0.9, 1, [2, 5, -1], NULL, NULL], [0.62, 0.8, 0.9, 1, [2, 5, -1], NULL, NULL], [0.78, -0.8, 0.9, 1, [2, -5, 1], NULL, NULL], [1.06, -0.8, 0.9, 1, [2, -5, 1], NULL, NULL],
  [1.2, 0, 0.7, 0.7, [2, 0, 0], NULL, NULL], [SNAP - 0.1, 0, 2.2, 3, [9, 0, 0], NULL, NULL, "in"], [SNAP, 0, 0, 0, NULL, NULL, NULL],
]);
/** Steif auf der Fußkante gekippt: Die Kante bleibt liegen. */
const kippt = (grad) => { const e = 3.9 * Math.sign(grad), r = winkel([0, 0, grad]), v = dreh(r, [e, 12, 0]); return { pos: [rund(e - v[0], 2), rund(12 - v[1], 2), 0], rot: [0, 0, grad] }; };
const ruht = { pos: NULL, rot: NULL };
/** In die Knie und hinauf hat die Hüfte einen eigenen Weg: Sie sinkt mit dem Quadrat der Beugung, sonst steckten die Sohlen kurz im Boden. */
const HUEFTE = { 0: "in", [SNAP - 0.1]: "linear" };
const koerper = [
  ...stand.body.keys.slice(0, -1).map((k) => (HUEFTE[k.t] ? { ...k, curve: HUEFTE[k.t] } : k)), { t: SNAP, ...ruht, curve: "out" }, { t: SNAP + 0.08, pos: [0, -1.6, 0], curve: "in" }, { t: SNAP + 0.18, ...ruht },
  { t: SITZT, ...ruht, curve: "out" }, { t: SITZT + 0.07, ...kippt(-4), curve: "in" }, { t: SITZT + 0.18, ...ruht },
  { t: AB, ...ruht }, { t: DREHT, pos: [0, -9, 0], rot: NULL, curve: "in" }, { t: RAD - 1.5, pos: [0, -8, 0], rot: [0, 720, 0], curve: "out" }, { t: RAD - 0.35, pos: [0, -10, 0], rot: [0, 1080, 0] },
  { t: RAD, pos: [0, -9, 0], rot: [0, 1080, 0], curve: "in" }, { t: RAD + 0.85, pos: [0, -13, 0], rot: [0, 1080, 180], curve: "out" }, { t: FLUG, pos: [0, -12, 0], rot: [0, 1080, 360] },
  { t: FLUG + 0.5, pos: [0, -14, 0], rot: [82, 1080, 360] }, { t: FLUG + 1.05, pos: [9, -12, 0], rot: [84, 1080, 384] }, { t: FLUG + 1.75, pos: [-9, -14, 0], rot: [84, 1080, 336] }, { t: FLUG + 2.2, pos: [0, -13, 0], rot: [40, 1080, 360] },
  { t: AUS, pos: [0, -13.4, 0], rot: [0, 1080, 360], curve: "in" }, { t: BODEN, rot: [0, 1080, 360], pos: NULL, curve: "out" },
];
const dreher = ({ t, pos, rot }, curve) => ({ t, pos, rot: [rot[0], 1080, 360 + rot[2]], ...(curve ? { curve } : {}) });
koerper.push(
  dreher({ t: BODEN + 0.17, ...kippt(9) }, "in"), dreher({ t: BODEN + 0.34, ...ruht }, "out"), dreher({ t: BODEN + 0.46, ...kippt(-5) }, "in"), dreher({ t: BODEN + 0.58, ...ruht }),
  dreher({ t: SCHLAFF, ...ruht }), dreher({ t: 14.99, ...ruht }, "hold"),
);

// ------------------------------------------------------------------ Arme, Kopf, Taille

const HAENGT = [6.8, 10.8, -0.8], LOCKER = [0.3, 0.2, 1], REIBT = [1, 0.6, 0.3];
const seite = (s) => {
  const h = ([x, y, z], [a, b, c] = LOCKER) => ({ hand: [s * x, y, z], hin: [s * a, b, c] }), t = (grad) => ({ rot: [-2, 0, -s * grad] }); // 2 Grad nach vorn: genau in der Ebene der Brust würde die Schulter flimmern
  const reiben = [0.44, 0.58, 0.76, 0.9, 1.04].map((zeit, i) => [zeit, h([2.5, 5.6 + (i % 2 ? 0.9 : -0.9) * s, -6.9 + (i % 2 ? 0.8 : -0.8) * s], REIBT)]);
  return { h, t, anfang: [[0, h(HAENGT)], [0.28, h([2.5, 5.6, -6.9], REIBT)], ...reiben, [1.2, h([3, 6, -6.7], REIBT)], [SNAP - 0.1, h([7.6, 9.4, 3.6]), "in"]] };
};
const R = seite(-1), L = seite(1);
const ende = ({ h, t }, spaeter) => [[SCHLAFF + spaeter, t(90), "in"], [SCHLAFF + spaeter + 0.2, h([7, 10.9, 0.6]), "out"], [SCHLAFF + spaeter + 0.36, h([7.2, 10.5, -2.4])], [SCHLAFF + spaeter + 0.6, h(HAENGT)], [14.99, h(HAENGT), "hold"]];
const schnappt = ({ t }, ab) => [[ab + 0.02, t(104)], [ab + 0.09, t(83)], [ab + 0.17, t(93)], [ab + 0.25, t(90)]];
const rechts = arm("right_arm", [...R.anfang, ...schnappt(R, SNAP), ...ende(R, 0)]);
const links = arm("left_arm", [
  ...L.anfang, [SNAP + 0.06, L.h([8.4, 9.6, -3]), "in"], [SNAP + 0.22, L.h([7, 10.9, 0.8])], [SNAP + 0.38, L.h(HAENGT)], [VERSUCH, L.h(HAENGT), "out"], [VERSUCH + 0.14, { rot: [-14, 0, -62], bend: 46 }, "in"], [VERSUCH + 0.3, L.h([6.8, 11, 0.6]), "out"], [VERSUCH + 0.4, L.h([7.2, 10.6, -1.8])], [SITZT - 0.06, L.h([7, 10.7, -0.4]), "in"],
  ...schnappt(L, SITZT), ...ende(L, 0.05),
]);
const kopf = [
  [0, 0, 0, 0], [0.26, 8, 38, 0], [0.56, 6, 40, 3], [0.76, 8, -38, 0], [1.04, 6, -40, -3], [1.2, 4, 0, 0], [SNAP - 0.1, 16, 0, 0, "in"], [SNAP + 0.03, -5, 0, 0], [SNAP + 0.2, 0, 0, 0, "linear"], [SNAP + 0.3, 0, 0, 0], [SNAP + 0.44, 12, -48, 0],
  [VERSUCH + 0.02, 12, -48, 0], [VERSUCH + 0.12, 4, -46, 0], [VERSUCH + 0.3, 18, -48, 0], [SITZT - 0.08, 18, -48, 4, "in"], [SITZT + 0.04, 0, -46, 0], [SITZT + 0.3, 0, -46, 0, "in"], [SITZT + 0.4, 0, 0, 0],
  [SCHLAFF, 0, 0, 0], [SCHLAFF + 0.22, 16, 0, 0], [SCHLAFF + 0.42, 4, 26, 0], [SCHLAFF + 0.62, 2, -20, 0], [SCHLAFF + 0.86, 0, 0, 0], [14.99, 0, 0, 0, "hold"],
];
const taille = [
  [0, 0, 0, 0], [0.3, 12, 14, 0], [0.6, 12, 15, 0], [0.8, 12, -14, 0], [1.06, 12, -15, 0], [1.2, 8, 0, 0], [SNAP - 0.1, 26, 0, 0, "in"], [SNAP + 0.02, -5, 0, 0], [SNAP + 0.16, 0, 0, 0],
  [VERSUCH, 0, 0, 0], [VERSUCH + 0.12, 0, 0, -6], [VERSUCH + 0.32, 3, 0, 5], [SITZT - 0.06, 3, 0, 5, "in"], [SITZT + 0.04, 0, 0, -3], [SITZT + 0.16, 0, 0, 0],
  [SCHLAFF + 0.04, 0, 0, 0], [SCHLAFF + 0.24, 13, 0, 0], [SCHLAFF + 0.6, 3, 0, 0], [14.9, 0, 0, 0], [14.99, 0, 0, 0, "hold"],
];
const spur = (keys) => ({ cycle: ENDE, keys: keys.map(([t, x, y, z, curve]) => ({ t, rot: [x, y, z], ...(curve ? { curve } : {}) })) });
const bein = ({ keys }) => ({ cycle: ENDE, keys: [...keys, { t: 14.99, rot: NULL, curve: "hold" }] });

const tpose = {
  id: "tpose", names: { en_us: "T-pose", de_de: "T-Pose" }, loop: true, icon: 3.2,
  waist: spur(taille), body: { cycle: ENDE, keys: koerper },
  tracks: { head: spur(kopf), right_arm: rechts, left_arm: links, right_leg: bein(stand.tracks.right_leg), left_leg: bein(stand.tracks.left_leg) },
  particles: [{ kind: "enchant", from: AB, to: AUS, half: "lower", at: [0, 22, 0], rate: 8, spread: 8 }],
  sounds: [
    { t: SNAP, sound: "pop" }, { t: VERSUCH + 0.3, sound: "snowball" }, { t: SITZT, sound: "pop" }, { t: AB, sound: "chime" }, { t: RAD + 0.55, sound: "whoosh" }, { t: FLUG + 0.3, sound: "whoosh" }, { t: BODEN, sound: "step" }, { t: SCHLAFF + 0.2, sound: "snowball" },
  ],
};
export default [tpose];
