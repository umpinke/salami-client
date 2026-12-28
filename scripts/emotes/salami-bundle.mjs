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
const OBEN = 72, UNTEN = 83, KLATSCH = 58;
const so = stuetz(OBEN), su = stuetz(UNTEN);
const r1 = (t) => [[t, OBEN, "in"], [t + 0.5, UNTEN], [t + 0.65, UNTEN, "out"], [t + 1.1, OBEN]];
/** Wie bei Fitness-Emotes üblich einmal durch (gut 8 s): hinlegen, drei Wiederholungen, eine mit Klatschen, eine einarmig, aufstehen. */
const ABLAUF = [[0, 0, "in"], [0.55, 58, "out"], [0.85, OBEN], ...r1(1), ...r1(2.2), ...r1(3.4),
  [4.6, OBEN, "in"], [5, UNTEN, "out"], [5.25, KLATSCH, "in"], [5.5, OBEN - 2, "out"], [5.7, UNTEN], [6, OBEN],
  [6.3, OBEN, "in"], [6.8, UNTEN - 2], [6.95, UNTEN - 2, "out"], [7.4, OBEN], [7.6, OBEN, "in"], [8.3, 0]];
const VOR_R = zeig(-2, 2, -10), VOR_L = zeig(2, 2, -10);
const UNTER_R = zeig(4, 3, -6), UNTER_L = zeig(-4, 3, -6);
const RUECKEN_L = [35, 0, -10];
const armAblauf = (seite) => {
  const stand = seite === "r" ? [0, 0, 5] : [0, 0, -5], vor = seite === "r" ? VOR_R : VOR_L, klatsch = seite === "r" ? UNTER_R : UNTER_L;
  const arm = (w) => (w >= UNTEN - 3 ? su : so)[seite];
  const liste = [[0, ...stand], [0.45, ...vor], [0.85, ...so[seite]]];
  for (const t of [1, 2.2, 3.4]) liste.push([t, ...so[seite], "in"], [t + 0.5, ...su[seite]], [t + 0.65, ...su[seite], "out"], [t + 1.1, ...so[seite]]);
  liste.push([4.6, ...so[seite], "in"], [5, ...su[seite], "out"], [5.2, ...klatsch], [5.32, ...klatsch], [5.55, ...so[seite]], [5.7, ...su[seite]], [6, ...so[seite]]);
  // einarmig: links hinter den Rücken, rechts allein
  if (seite === "r") liste.push([6.3, ...so.r, "in"], [6.8, ...su.r], [6.95, ...su.r, "out"], [7.4, ...so.r]);
  else liste.push([6.2, ...RUECKEN_L], [7.45, ...RUECKEN_L], [7.6, ...so.l]);
  liste.push([7.7, ...vor], [8.3, ...stand]);
  return liste;
};
const pushups = {
  id: "pushups", names: { en_us: "Push-ups", de_de: "Liegestütz" }, duration: 8.6, icon: 2.7, reward: "salami_pushups",
  ...figur({
    dauer: 8.6, pivot: 24, boden: false, kopfBasis: "none",
    rumpf: ABLAUF.map(([t, w, k]) => [t, 0, 0, 0, w, 0, 0, ...(k ? [k] : [])]),
    ra: armAblauf("r"), la: armAblauf("l"),
    rb: [[0, 0, 0, 1]], lb: [[0, 0, 0, -1]],
    kopf: ABLAUF.map(([t, w, k]) => [t, w > 30 ? -w + 20 : 0, 0, 0, ...(k ? [k] : [])]),
    feder: { rumpf: false, ra: [9, 0.8], la: [9, 0.8], kopf: [5, 0.7] },
  }),
  sounds: [{ t: 5.32, sound: "pop" }, { t: 8.3, sound: "step" }],
};

// ------------------------------------------------------------------ Twerk

/** Rücken zum Gegenüber, breit in der Hocke, tief vorgebeugt, Hände auf den Knien; die Hüfte pumpt schnell, schwingt hin und her, der Blick geht über die Schulter. */
const KNIE_R = zeig(-0.5, 9, -7), KNIE_L = zeig(0.5, 9, -7);
const twerk = {
  id: "twerk", names: { en_us: "Twerk", de_de: "Twerk" }, loop: true, icon: 0.12, reward: "salami_twerk",
  ...figur({
    takt: 1.44, kopfBasis: "none",
    rumpf: [
      [0.0, 0, -3.2, -2.4, 56, 180, 0, "out"], [0.09, 0, -2, -3.4, 40, 188, 10, "in"],
      [0.18, 0, -3.2, -2.4, 56, 180, 0, "out"], [0.27, 0, -2, -3.4, 40, 188, 10, "in"],
      [0.36, 0, -3.2, -2.4, 56, 180, 0, "out"], [0.45, 0, -2, -3.4, 40, 172, -10, "in"],
      [0.54, 0, -3.2, -2.4, 56, 180, 0, "out"], [0.63, 0, -2, -3.4, 40, 172, -10, "in"],
      [0.72, 0, -3.2, -2.4, 56, 180, 0, "out"], [0.81, 0, -2, -3.4, 40, 188, 10, "in"],
      [0.9, 0, -3.2, -2.4, 56, 180, 0, "out"], [0.99, 0, -2, -3.4, 40, 188, 10, "in"],
      [1.08, 0, -3.2, -2.4, 56, 180, 0, "out"], [1.17, 0, -2, -3.4, 40, 172, -10, "in"],
      [1.26, 0, -3.2, -2.4, 56, 180, 0, "out"], [1.35, 0, -2, -3.4, 40, 172, -10, "in"],
    ],
    fr: [[0, 3, -0.5]], fl: [[0, -3, -0.5]],
    ra: [[0, ...KNIE_R]], la: [[0, ...KNIE_L]],
    kopf: [[0, -38, 55, 0], [0.72, -38, 55, 0], [0.9, -40, -55, 0], [1.26, -40, -55, 0]],
    feder: { rumpf: [12, 0.6], ra: [8, 0.45], la: [8, 0.45], kopf: [6, 0.7] },
  }),
};

// ------------------------------------------------------------------ Handherz

/** Beide Hände formen vor der Brust ein Herz, die Figur wiegt sich und neigt den Kopf, Herzen steigen auf. */
const HERZ_R = zeig(3.4, -1.2, -9.3), HERZ_L = zeig(-3.4, -1.2, -9.3);
const NAH_R = zeig(3.6, -0.2, -8.6), NAH_L = zeig(-3.6, -0.2, -8.6);
/** Pixelherz zwischen den Händen, 5 × 4 Pixel. */
const HERZ_PIXEL = [".X.X.", "XXXXX", ".XXX.", "..X.."];
const HERZ = teil("#e8344f", HERZ_PIXEL.flatMap((reihe, y) => [...reihe].flatMap((c, x) => (c === "X" ? [[(x - 2.5) * 0.8, (y - 2) * 0.8, -0.3, 0.8, 0.8, 0.6]] : []))));
const OBEN_R = zeig(2.2, -10, 0.8), OBEN_L = zeig(-2.2, -10, 0.8);
const GROSS = teil("#e8344f", HERZ_PIXEL.flatMap((reihe, y) => [...reihe].flatMap((c, x) => (c === "X" ? [[(x - 2.5) * 1.6, (y - 2) * 1.6, -0.5, 1.6, 1.6, 1]] : []))));
const RUHE_R = [0, 0, 5], RUHE_L = [0, 0, -5];
/**
 * Wie die Herz-Emotes aus Fortnite und dem K-Pop: kleines Herz vor der Brust, das zweimal pocht, dann die Arme hoch und ein
 * großes Herz über dem Kopf, das aufplatzt. Läuft einmal (Requisiten und Partikel zählen ab dem Start, nicht im Takt).
 */
const hand_heart = {
  id: "hand_heart", names: { en_us: "Hand heart", de_de: "Handherz" }, duration: 6, icon: 1, reward: "salami_hand_heart",
  ...figur({
    dauer: 6,
    rumpf: [[0, 0, null, 0, 0, 0, 0], [0.4, 0, null, 0, -2, 0, -4], [1.4, 0, null, 0, -2, 0, 4], [2.5, 0, null, 0, -4, 0, 0, "out"], [2.8, 0, null, 0, -8, 0, 0], [5.2, 0, null, 0, -6, 0, 0], [5.8, 0, null, 0, 0, 0, 0]],
    ra: [[0, ...RUHE_R], [0.35, ...HERZ_R], [0.9, ...NAH_R], [1.4, ...HERZ_R], [1.9, ...NAH_R], [2.45, ...HERZ_R, "out"], [2.8, ...OBEN_R], [5.1, ...OBEN_R], [5.8, ...RUHE_R]],
    la: [[0, ...RUHE_L], [0.35, ...HERZ_L], [0.9, ...NAH_L], [1.4, ...HERZ_L], [1.9, ...NAH_L], [2.45, ...HERZ_L, "out"], [2.8, ...OBEN_L], [5.1, ...OBEN_L], [5.8, ...RUHE_L]],
    kopf: [[0, 0, 0, 0], [0.4, -6, 0, 10], [1.4, -6, 0, -10], [2.5, -6, 0, 0], [2.9, -12, 0, 8], [3.8, -12, 0, -8], [5.1, -8, 0, 0], [5.8, 0, 0, 0]],
    feder: { ra: [5, 0.6], la: [5, 0.6] },
  }),
  props: [{ on: "body", at: [0, 0.5, -10.5], from: 0.35, to: 2.5, parts: [HERZ] }, { on: "body", at: [0, -12.5, 0], from: 2.85, to: 5.15, parts: [GROSS] }],
  particles: [{ kind: "heart", from: 0.4, to: 2.4, at: [0, 1, -11], rate: 4, spread: 3 }, { kind: "heart", from: 2.85, to: 3.25, at: [0, -12.5, 0], rate: 30, spread: 8 }, { kind: "heart", from: 3.25, to: 5.1, at: [0, -12.5, 0], rate: 5, spread: 6 }],
  sounds: [{ t: 0.4, sound: "chime" }, { t: 2.85, sound: "pop" }],
};

export default [pushups, twerk, hand_heart];
