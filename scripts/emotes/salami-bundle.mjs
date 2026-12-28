/** Emotes aus dem Salami-Bundle: Liegestütz, Twerk und Handherz. Alle brauchen `reward`, sonst hat sie jeder gratis. */
import { figur, teil, zeig } from "./werkzeug.mjs";

const RAD = Math.PI / 180;
const rund = (v) => Math.round(v * 10) / 10;

// ------------------------------------------------------------------ Liegestütz

/**
 * Die Figur kippt um die Füße nach vorn ins Brett, die Hände stehen breit auf dem Boden. Arme knicken im Modell nicht,
 * also kommt die Bewegung aus dem Rumpf: oben steiler, unten fast flach, und die Arme spreizen sich dabei zur Seite.
 * Schulter 22 px über den Füßen, Arm 10 px lang.
 */
const SCHULTER = 22, ARM = 10;
/** Brett-Winkel und Arm, so dass die Hand `seite` Pixel neben der Schulter am Boden steht. */
function stuetz(winkel) {
  const hoehe = SCHULTER * Math.cos(winkel * RAD);
  const seite = Math.sqrt(Math.max(0, ARM * ARM - hoehe * hoehe));
  // Richtung in der Welt (y+ unten), zurück in den gekippten Rumpf
  const [x, y, z] = [seite, hoehe, 0];
  const c = Math.cos(winkel * RAD), s = Math.sin(winkel * RAD);
  const imRumpf = [x, y * c + z * s, -y * s + z * c];
  const r = zeig(-imRumpf[0], imRumpf[1], imRumpf[2]).map(rund), l = zeig(imRumpf[0], imRumpf[1], imRumpf[2]).map(rund);
  return { r, l };
}
const OBEN = 72, UNTEN = 83;
const so = stuetz(OBEN), su = stuetz(UNTEN);
const pushups = {
  id: "pushups", names: { en_us: "Push-ups", de_de: "Liegestütz" }, loop: true, icon: 0.2, reward: "salami_pushups",
  ...figur({
    takt: 1.4, pivot: 24, boden: false, kopfBasis: "none",
    rumpf: [[0, 0, 0, 0, OBEN, 0, 0, "in"], [0.55, 0, 0, 0, UNTEN, 0, 0], [0.75, 0, 0, 0, UNTEN, 0, 0, "out"], [1.15, 0, 0, 0, OBEN, 0, 0]],
    ra: [[0, ...so.r, "in"], [0.55, ...su.r], [0.75, ...su.r, "out"], [1.15, ...so.r]],
    la: [[0, ...so.l, "in"], [0.55, ...su.l], [0.75, ...su.l, "out"], [1.15, ...so.l]],
    rb: [[0, 0, 0, 1]], lb: [[0, 0, 0, -1]],
    kopf: [[0, -OBEN + 18, 0, 0, "in"], [0.55, -UNTEN + 22, 0, 0], [0.75, -UNTEN + 22, 0, 0, "out"], [1.15, -OBEN + 18, 0, 0]],
    feder: { rumpf: false, ra: false, la: false, kopf: [5, 0.7] },
  }),
};

// ------------------------------------------------------------------ Twerk

/** Rücken zum Gegenüber, breit in der Hocke, vorgebeugt, Hände auf den Knien; die Hüfte wippt im Takt und schwingt dabei hin und her. */
const KNIE_R = zeig(-1.5, 10, -4.5), KNIE_L = zeig(1.5, 10, -4.5);
const twerk = {
  id: "twerk", names: { en_us: "Twerk", de_de: "Twerk" }, loop: true, icon: 0.12, reward: "salami_twerk",
  ...figur({
    takt: 1, kopfBasis: "none",
    rumpf: [
      [0, 0, -3, -2, 48, 180, 0, "out"], [0.12, 0, -1.6, -3.2, 36, 192, 12, "in"],
      [0.25, 0, -3, -2, 48, 180, 0, "out"], [0.37, 0, -1.6, -3.2, 36, 168, -12, "in"],
      [0.5, 0, -3, -2, 48, 180, 0, "out"], [0.62, 0, -1.6, -3.2, 36, 192, 12, "in"],
      [0.75, 0, -3, -2, 48, 180, 0, "out"], [0.87, 0, -1.6, -3.2, 36, 168, -12, "in"],
    ],
    fr: [[0, 3, -0.5]], fl: [[0, -3, -0.5]],
    ra: [[0, ...KNIE_R]], la: [[0, ...KNIE_L]],
    kopf: [[0, -30, 0, 0, "out"], [0.12, -22, 6, 4, "in"], [0.25, -30, 0, 0, "out"], [0.37, -22, -6, -4, "in"],
      [0.5, -30, 0, 0, "out"], [0.62, -22, 6, 4, "in"], [0.75, -30, 0, 0, "out"], [0.87, -22, -6, -4, "in"]],
    feder: { rumpf: [9, 0.6], ra: [7, 0.45], la: [7, 0.45], kopf: [6, 0.5] },
  }),
};

// ------------------------------------------------------------------ Handherz

/** Beide Hände formen vor der Brust ein Herz, die Figur wiegt sich und neigt den Kopf, Herzen steigen auf. */
const HERZ_R = zeig(3.4, -1.2, -9.3), HERZ_L = zeig(-3.4, -1.2, -9.3);
const NAH_R = zeig(3.6, -0.2, -8.6), NAH_L = zeig(-3.6, -0.2, -8.6);
/** Pixelherz zwischen den Händen, 5 × 4 Pixel. */
const HERZ_PIXEL = [".X.X.", "XXXXX", ".XXX.", "..X.."];
const HERZ = teil("#e8344f", HERZ_PIXEL.flatMap((reihe, y) => [...reihe].flatMap((c, x) => (c === "X" ? [[(x - 2.5) * 0.8, (y - 2) * 0.8, -0.3, 0.8, 0.8, 0.6]] : []))));
const hand_heart = {
  id: "hand_heart", names: { en_us: "Hand heart", de_de: "Handherz" }, loop: true, icon: 0.9, reward: "salami_hand_heart",
  ...figur({
    takt: 2.4,
    rumpf: [[0, 0, null, 0, -2, 0, -4], [1.2, 0, null, 0, -2, 0, 4]],
    ra: [[0, ...HERZ_R], [0.6, ...NAH_R], [1.2, ...HERZ_R], [1.8, ...NAH_R]],
    la: [[0, ...HERZ_L], [0.6, ...NAH_L], [1.2, ...HERZ_L], [1.8, ...NAH_L]],
    kopf: [[0, -6, 0, 10], [1.2, -6, 0, -10]],
    feder: { ra: [5, 0.6], la: [5, 0.6] },
  }),
  props: [{ on: "body", at: [0, 0.5, -10.5], parts: [HERZ] }],
  particles: [{ kind: "heart", at: [0, 1, -11], rate: 4, spread: 3 }],
  sounds: [{ t: 0.2, sound: "chime" }],
};

export default [pushups, twerk, hand_heart];
