/** Emote aus dem Silvester-Bundle. Braucht `reward`, sonst hat es jeder gratis. */
import { achteck, figur, teil, um, zeig } from "./werkzeug.mjs";

// ------------------------------------------------------------------ Raketenritt

/** Salami-Rakete: liegt unter der Figur, Spitze nach vorn (z−). Käseflossen, Basilikumring, Lenker. */
const HOCH = 14.6;
const fett = [[-2, -2.6, -4.6], [2, -2.6, -2.2], [-3.05, 0.3, -2.6], [3.05, -0.3, -4.4], [-3.05, -0.6, 3.6], [3.05, 0.5, 1.6], [-3.05, 0.7, 0.6], [3.05, -0.8, 4.2], [-2.3, 2.4, -3.4], [2.3, 2.4, 0], [-2.3, -2.4, 1.8], [2.3, -2.4, 3]];
const RAKETE = [{ at: [0, HOCH, 0], parts: [
  ...achteck("#a02830", [0, 0, 0], 3, 17, "z"),
  ...achteck("#f6e3cf", [0, 0, -6.6], 3.12, 1.2, "z"), ...achteck("#4f9d4a", [0, 0, 6.6], 3.12, 1.4, "z"),
  ...achteck("#c8303a", [0, 0, -9.4], 2.6, 2, "z"), ...achteck("#c8303a", [0, 0, -11.2], 1.8, 1.8, "z"), teil("#ffb35c", [um(0, 0, -12.8, 1.6, 1.6, 1.6)]),
  ...achteck("#3b2147", [0, 0, 9.3], 2.1, 1.8, "z"),
  teil("#f7ddd0", fett.map(([x, y, z]) => um(x, y, z, Math.abs(x) > 3 ? 0.3 : 1.2, 1.3, 1.5))),
  teil("#f0a23c", [um(0, -4.2, 7.4, 0.7, 3.4, 4), um(-4.4, 1.4, 7.4, 3.4, 0.7, 4), um(4.4, 1.4, 7.4, 3.4, 0.7, 4)]),
  teil("#ffc870", [um(0, -5.6, 8.8, 0.8, 1.4, 2.4), um(-5.8, 1.4, 8.8, 1.4, 0.8, 2.4), um(5.8, 1.4, 8.8, 1.4, 0.8, 2.4)]),
  teil("#5b2a22", [um(0, -4.4, -5, 0.7, 3, 0.7), um(0, -5.8, -5, 7, 0.8, 0.8)]), teil("#f6e3cf", [um(-3.6, -5.8, -5, 1.4, 1.1, 1.1), um(3.6, -5.8, -5, 1.4, 1.1, 1.1)]),
] }];
const flamme = (l) => [{ at: [0, HOCH, 10], parts: [teil("#ff6a2b", [um(0, 0, l * 0.4, 3.2, 3.2, l * 0.8)]), teil("#ffc45c", [um(0, 0, l * 0.32, 3.5, 2, l * 0.64), um(0, 0, l * 0.32, 2, 3.5, l * 0.64)]), teil("#fff0c0", [um(0, 0, l * 0.2, 1.4, 3.8, l * 0.4)]), teil("#e2453c", [um(0, 0, l * 0.92, 1.6, 1.6, l * 0.3)])] }];

const RUHE_R = [0, 0, 5], RUHE_L = [0, 0, -5];
const LENK_R = zeig(1.4, 6.4, -6.2), LENK_L = zeig(-1.4, 6.4, -6.2), JUBEL = [-172, 0, 18];
const SITZ_R = [-24, 0, 30], SITZ_L = [-24, 0, -30];
/** Aufsitzen, zünden, hochziehen, ein ganzer Looping, dann zerplatzt die Rakete als Feuerwerk und die Figur landet. */
const rocket_ride = {
  id: "rocket_ride", names: { en_us: "Rocket ride", de_de: "Raketenritt" }, duration: 5.6, icon: 1.7, reward: "silvester_rocket_ride",
  ...figur({
    dauer: 5.6,
    rumpf: [
      [0, 0, 0, 0, 0, 0, 0], [0.3, 0, 0, 0, 12, 0, 0], [0.6, 0, 0, 0, 4, 0, 0], [1.05, 0, 0, 1.5, -6, 0, 0, "in"], [1.6, 0, 0, -3, -34, 0, 0], [2.1, 2, 0, -5, -14, 0, 14], [2.5, 0, 0, -4, -8, 0, 0, "in"],
      [3, 0, 0, -4, -188, 0, 0, "linear"], [3.45, 0, 0, -4, -360, 0, 0, "out"], [3.8, -2, 0, -3, -372, 0, -12], [4.15, 0, 0, -1, -352, 0, 0], [4.7, 0, 0, 0, -338, 0, 0], [5.05, 0, 0, 0, -364, 0, 0], [5.5, 0, 0, 0, -360, 0, 0],
    ],
    hoehe: [[0, null], [0.36, null, "out"], [0.62, 8, "in"], [0.8, 5.6], [1.05, 6.4, "in"], [1.6, 18], [2.1, 22], [2.5, 19], [3, 32], [3.5, 20], [3.85, 24], [4.12, 23, "fall"], [4.62, 0, "linear"], [4.7, null], [5.6, null]],
    rb: [[0, 0, 0, 0], [0.3, -14, 0, 2], [0.55, ...SITZ_R], [2.5, -30, 0, 30], [4.05, ...SITZ_R], [4.3, 24, 0, 12], [4.62, -30, 0, 4], [5.1, -4, 0, 2], [5.5, 0, 0, 0]],
    lb: [[0, 0, 0, 0], [0.3, -14, 0, -2], [0.55, ...SITZ_L], [2.5, -30, 0, -30], [4.05, ...SITZ_L], [4.3, -20, 0, -12], [4.62, 10, 0, -4], [5.1, 3, 0, -2], [5.5, 0, 0, 0]],
    ra: [[0, ...RUHE_R], [0.3, 30, 0, 14], [0.62, ...LENK_R], [1.5, ...LENK_R], [1.8, ...JUBEL], [2.3, ...JUBEL], [2.55, ...LENK_R], [4, ...LENK_R], [4.25, -60, 0, 100], [4.62, 20, 0, 40], [4.95, ...JUBEL], [5.2, ...JUBEL], [5.6, ...RUHE_R]],
    la: [[0, ...RUHE_L], [0.3, 30, 0, -14], [0.62, ...LENK_L], [4, ...LENK_L], [4.25, -60, 0, -100], [4.62, 20, 0, -40], [5.1, -10, 0, -14], [5.6, ...RUHE_L]],
    kopf: [[0, 0, 0, 0], [0.3, 14, 0, 0], [0.7, 4, -12, 0], [1.05, 4, 0, 0], [1.6, 22, 0, 0], [2.1, 6, 14, 4], [2.5, 0, 0, 0], [3.5, 0, 0, 0], [4.15, -20, 0, 0], [4.7, 22, 0, 0], [5.05, -8, 0, 0], [5.5, 0, 0, 0]],
    feder: { rumpf: [5, 0.75], rb: [5, 0.6], lb: [5, 0.6] },
  }),
  props: [
    { on: "body", from: 0.42, to: 4.1, parts: RAKETE },
    { on: "body", from: 0.9, to: 1.1, parts: flamme(2.4) }, { on: "body", from: 1.1, to: 1.75, parts: flamme(11) }, { on: "body", from: 1.75, to: 2.5, parts: flamme(7) }, { on: "body", from: 2.5, to: 3.5, parts: flamme(12) }, { on: "body", from: 3.5, to: 4, parts: flamme(4) },
  ],
  particles: [
    { kind: "smoke", from: 0.9, to: 1.4, at: [0, 18, 14], rate: 40, spread: 5 }, { kind: "flame", from: 1.1, to: 3.9, on: "body", at: [0, 14.6, 19], rate: 26, spread: 1.6 },
    { kind: "spark", from: 1.1, to: 3.9, on: "body", at: [0, 14.6, 24], rate: 30, spread: 2.5 }, { kind: "spark", from: 4.08, to: 4.5, at: [0, -4, 0], rate: 40, spread: 14 },
  ],
  sounds: [{ t: 0.42, sound: "pop" }, { t: 1.08, sound: "whoosh" }, { t: 2.5, sound: "whoosh" }, { t: 4.08, sound: "boom" }, { t: 4.3, sound: "chime" }, { t: 4.64, sound: "step" }],
};

export default [rocket_ride];
