/** Versteck: Die Figur verwandelt sich in einen Karton mit Salami-Aufdruck, trippelt und späht heraus. */
import { achteck, teil, um } from "./werkzeug.mjs";

/** Salamischeibe als flacher Aufdruck. */
const SCHEIBE = [
  ...achteck("#8f1d26", [0, 14.7, -6.62], 3.7, 0.16), ...achteck("#c0333d", [0, 14.7, -6.68], 3.15, 0.16),
  teil("#f3dccd", [um(-1.2, 13.4, -6.78, 0.9, 0.7, 0.08), um(1.1, 13.1, -6.78, 0.7, 0.9, 0.08), um(1.5, 15.3, -6.78, 0.8, 0.7, 0.08), um(-0.2, 15, -6.78, 0.7, 0.7, 0.08), um(-1.6, 15.8, -6.78, 0.7, 0.8, 0.08), um(0.3, 16.8, -6.78, 0.9, 0.6, 0.08)]),
];
const AUGE = (x) => [um(x, 0, 0, 2.3, 2.7, 0.5)];
/** Vier Schritte, dann erstarrt der Karton, der Deckel geht auf, zwei Augen sehen nach links und rechts – und wieder zu. */
const SCHRITTE = [0, 0.18, 0.36, 0.54, 0.72, 0.9, 1.08];
const hide = {
  id: "hide", names: { en_us: "Hide", de_de: "Versteck" }, loop: true, icon: 0.4,
  // die Figur selbst sieht man nicht; ihre Haltung zeigt nur das Symbol im Menü
  tracks: { right_arm: { keys: [{ t: 0, rot: [-70, -30, 0] }] }, left_arm: { keys: [{ t: 0, rot: [-70, 30, 0] }] }, head: { base: "current", keys: [{ t: 0, rot: [16, 0, 0] }] } },
  body: {
    pivot: 24, cycle: 5,
    keys: [
      ...SCHRITTE.map((t, i) => ({ t, pos: [i % 2 ? 0.8 : -0.8, i % 2 ? -0.6 : 0, 0], rot: [3, 0, i % 2 ? 4 : -4] })),
      { t: 1.26, pos: [0, -2.4, 0], rot: [-4, 0, 0], curve: "in" }, { t: 1.42, pos: [0, 3.3, 0], curve: "back" }, { t: 1.7, pos: [0, 3.3, 0] },
      { t: 4.5, pos: [0, 3.3, 0], curve: "back" }, { t: 4.8, pos: [0, -0.6, 0], rot: [0, 0, -2] },
    ],
  },
  costume: {
    parts: [
      { color: "#b98a5a", boxes: [[-7, 9.6, -6.6, 14, 11, 13.2]], parts: [teil("#a87a4c", [[-7.05, 19.9, -6.65, 14.1, 0.75, 13.3], [-7.05, 9.6, -6.65, 0.6, 11, 0.6], [6.45, 9.6, -6.65, 0.6, 11, 0.6], [-7.05, 9.6, 6.05, 0.6, 11, 0.6], [6.45, 9.6, 6.05, 0.6, 11, 0.6]]), teil("#e2d2b0", [[-1.2, 17.8, 6.5, 2.4, 2.8, 0.2]]), teil("#241a14", [[-6.4, 9.3, -6, 12.8, 0.4, 12]]), ...SCHEIBE] },
      { follow: "left_arm", at: [0, 9.6, 6.6], color: "#c69a6a", boxes: [[-7.4, -1.7, -13.7, 14.8, 1.7, 14.2]], parts: [teil("#e2d2b0", [[-1.2, -1.85, -13.85, 2.4, 0.3, 14.5], [-1.2, -1.7, -13.85, 2.4, 1.2, 0.3]]), teil("#7c5834", [[-7, -0.1, -13.3, 14, 0.2, 13.4]])] },
      // die Augen sitzen an einem langen Hebel: eine kleine Drehung hebt sie fast senkrecht
      { follow: "right_arm", at: [0, 12.6, 22], color: "#17131a", boxes: [[-4.4, -4.3, -27, 8.8, 5, 4]], parts: [{ at: [0, -2.5, -27.2], color: "#fbfbfd", boxes: [...AUGE(-1.9), ...AUGE(1.9)], parts: [teil("#1c2230", [um(-1.6, 0.35, -0.25, 1.05, 1.35, 0.3), um(1.8, 0.35, -0.25, 1.05, 1.35, 0.3)])] }] },
      { follow: "right_leg", at: [-3.2, 16, 0], color: "#3a3f4b", boxes: [[-1.9, 2, -2, 3.8, 6, 4], [-2, 6, -3, 4, 2, 5.4]] },
      { follow: "left_leg", at: [3.2, 16, 0], color: "#3a3f4b", boxes: [[-1.9, 2, -2, 3.8, 6, 4], [-2, 6, -3, 4, 2, 5.4]] },
    ],
    tracks: {
      right_leg: { cycle: 5, keys: [...SCHRITTE.map((t, i) => ({ t, rot: [i % 2 ? 20 : -20, 0, 0] })), { t: 1.26, rot: [0, 0, 0] }] },
      left_leg: { cycle: 5, keys: [...SCHRITTE.map((t, i) => ({ t, rot: [i % 2 ? -20 : 20, 0, 0] })), { t: 1.26, rot: [0, 0, 0] }] },
      left_arm: { cycle: 5, keys: [...SCHRITTE.map((t, i) => ({ t, rot: [i % 2 ? -3 : 0, 0, 0] })), { t: 1.3, rot: [-9, 0, 0], curve: "in" }, { t: 1.44, rot: [0, 0, 0] }, { t: 1.9, rot: [0, 0, 0], curve: "back" }, { t: 2.3, rot: [-27, 0, 0] }, { t: 4.1, rot: [-29, 0, 0], curve: "in" }, { t: 4.26, rot: [0, 0, 0], curve: "out" }, { t: 4.34, rot: [-4, 0, 0], curve: "in" }, { t: 4.42, rot: [0, 0, 0] }] },
      right_arm: { cycle: 5, keys: [{ t: 0, rot: [4, 0, 0] }, { t: 1.95, rot: [4, 0, 0], curve: "back" }, { t: 2.35, rot: [-6, 0, 0] }, { t: 2.6, rot: [-6, 0, 0], curve: "out" }, { t: 2.75, rot: [-6, 5, 0] }, { t: 3.15, rot: [-6, 5, 0], curve: "out" }, { t: 3.35, rot: [-6, -5, 0] }, { t: 3.75, rot: [-6, -5, 0], curve: "out" }, { t: 3.9, rot: [-6, 0, 0], curve: "in" }, { t: 4.14, rot: [4, 0, 0] }] },
    },
  },
  sounds: [{ t: 0.05, sound: "pop" }, { t: 1.42, sound: "step" }],
};

export default [hide];
