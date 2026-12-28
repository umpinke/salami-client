/** Emotes aus dem Salami-Bundle: Liegestütz, Twerk und Handherz. Alle brauchen `reward`, sonst hat sie jeder gratis. */
import { readFileSync } from "node:fs";
import { figur, teil, zeig } from "./werkzeug.mjs";

const RAD = Math.PI / 180;
const rund = (v) => Math.round(v * 10) / 10;

// ------------------------------------------------------------------ Liegestütz

/**
 * Die Figur kippt um die Füße nach vorn ins Brett, die Hände stehen schulterbreit unter der Brust. Arme knicken im Modell
 * nicht: oben stehen sie senkrecht, beim Absenken zeigen sie etwas nach hinten zu den Füßen und tauchen ein wenig in den
 * Boden – das sieht wie ein gebeugter Ellbogen aus, ohne dass die Hände zur Seite wandern. Schulter 22 px über den Füßen.
 */
const SCHULTER = 22, BREIT = 1.2, OBEN_W = 64, UNTEN_W = 77;
function stuetz(winkel) {
  const hoehe = SCHULTER * Math.cos(winkel * RAD);
  const f = Math.max(0, Math.min(1, (winkel - OBEN_W) / (UNTEN_W - OBEN_W)));
  // Richtung in der Welt (y+ unten, z+ zu den Füßen), zurück in den gekippten Rumpf
  const [x, y, z] = [BREIT, hoehe, 3.2 * f];
  const c = Math.cos(winkel * RAD), s = Math.sin(winkel * RAD);
  const imRumpf = [x, y * c + z * s, -y * s + z * c];
  const r = zeig(-imRumpf[0], imRumpf[1], imRumpf[2]).map(rund), l = zeig(imRumpf[0], imRumpf[1], imRumpf[2]).map(rund);
  return { r, l };
}
const OBEN = OBEN_W, UNTEN = UNTEN_W, KLATSCH = 54;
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

/**
 * Echter Twerk aus der Player Animation Library (MIT, © 2025 ZigyTheBird, Datei vorlagen/twerk.pal.json, Lizenz in
 * vorlagen/LIZENZEN.md). Dort bewegen sich Rumpf und Glieder frei (Emotecraft-Format, Bogenmaß, Teile mit eigener Lage);
 * hier hängt alles am Rumpf. Also: Rumpf → `body`, Arme und Kopf relativ zum Rumpf, die Beine zeigen von der Hüfte zum Fuß
 * der Vorlage und spreizen sich nach außen, wo das Bein sonst zu kurz wäre (die Vorlage drückt die Hüfte tiefer als die Beine).
 */
const VORLAGE = JSON.parse(readFileSync(new URL("./vorlagen/twerk.pal.json", import.meta.url), "utf8")).emote;
const GRAD = 180 / Math.PI;
function dreh([x, y, z]) {
  const [sa, ca, sb, cb, sc, cc] = [Math.sin(x), Math.cos(x), Math.sin(y), Math.cos(y), Math.sin(z), Math.cos(z)];
  return [cc * cb, cc * sb * sa - sc * ca, cc * sb * ca + sc * sa, sc * cb, sc * sb * sa + cc * ca, sc * sb * ca - cc * sa, -sb, cb * sa, cb * ca];
}
const malV = (m, [x, y, z]) => [m[0] * x + m[1] * y + m[2] * z, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z];
const zurueckV = (m, [x, y, z]) => [m[0] * x + m[3] * y + m[6] * z, m[1] * x + m[4] * y + m[7] * z, m[2] * x + m[5] * y + m[8] * z];
/** R_rumpfᵀ · R_teil als Winkel in Grad (Reihenfolge wie im Spiel: x, dann y, dann z). */
function relativ(rumpf, teil) {
  const a = dreh(rumpf), b = dreh(teil), m = [];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) m[i * 3 + j] = a[i] * b[j] + a[3 + i] * b[3 + j] + a[6 + i] * b[6 + j];
  return [Math.atan2(m[7], m[8]) * GRAD, Math.asin(-Math.max(-1, Math.min(1, m[6]))) * GRAD, Math.atan2(m[3], m[0]) * GRAD].map(rund);
}
const winkel = (teil) => [teil.pitch ?? 0, teil.yaw ?? 0, teil.roll ?? 0];
const lage = (teil) => [teil.x ?? 0, teil.y ?? 0, teil.z ?? 0];
/** Schleife der Vorlage: von returnTick bis endTick, danach zurück zum Anfang der Schleife. */
function ausVorlage(vorlage) {
  const von = vorlage.returnTick, bis = vorlage.endTick, zyklus = (bis - von) / 20;
  const bilder = vorlage.moves.filter((m) => m.tick >= von && m.tick <= bis);
  const spuren = { head: [], right_arm: [], left_arm: [], right_leg: [], left_leg: [] }, body = [];
  for (const m of bilder) {
    const t = rund((m.tick - von) / 20 * 100) / 100, r = winkel(m.torso), R = dreh(r), pos = lage(m.torso);
    body.push({ t, pos: pos.map(rund), rot: r.map((w) => rund(w * GRAD)), curve: "linear" });
    spuren.head.push({ t, rot: relativ(r, winkel(m.head)), curve: "linear" });
    spuren.right_arm.push({ t, rot: relativ(r, winkel(m.rightArm)), curve: "linear" });
    spuren.left_arm.push({ t, rot: relativ(r, winkel(m.leftArm)), curve: "linear" });
    for (const [spur, quelle, seite] of [["right_leg", m.rightLeg, -1], ["left_leg", m.leftLeg, 1]]) {
      const fuss = lage(quelle).map((v, i) => v + malV(dreh(winkel(quelle)), [0, 12, 0])[i]);
      const huefte = pos.map((v, i) => v + malV(R, [seite * 1.9, 12, 0])[i]);
      const d = fuss.map((v, i) => v - huefte[i]);
      const quer = 144 - d[1] * d[1] - d[2] * d[2];
      if (Math.hypot(...d) < 12 && quer > 0) d[0] = seite * Math.max(Math.abs(d[0]), Math.sqrt(quer));
      spuren[spur].push({ t, rot: zeig(...zurueckV(R, d)).map(rund), curve: "linear" });
    }
  }
  return { tracks: Object.fromEntries(Object.entries(spuren).map(([k, keys]) => [k, { cycle: zyklus, keys }])), body: { pivot: 0, cycle: zyklus, keys: body } };
}
const twerk = { id: "twerk", names: { en_us: "Twerk", de_de: "Twerk" }, loop: true, icon: 0.1, reward: "salami_twerk", ...ausVorlage(VORLAGE) };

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
