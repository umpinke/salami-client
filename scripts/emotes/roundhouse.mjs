/** Drehkick: mit einem Hüpfer in Kampfstellung, aufziehen, eine ganze Drehung auf dem linken Bein; das rechte ist angewinkelt, schnappt auf Kopfhöhe aus dem Knie und kommt genauso zurück in die Stellung. */
import { biegung, dreh, glied, greife, mal, um, winkel } from "./gelenk.mjs";
import { figur } from "./werkzeug.mjs";

const DAUER = 2.4, TRITT = 0.92;

// ------------------------------------------------------------------ Hüfte und Beine genau gerechnet: stehende Füße rutschen nicht

const KURVE = { sine: (f) => (1 - Math.cos(Math.PI * f)) / 2, linear: (f) => f, in: (f) => f ** 3, out: (f) => 1 - (1 - f) ** 3, hoch: (f) => 1 - (1 - f) ** 2, fall: (f) => f * f };
/** Wert einer Schlüsselliste [[t, …werte, kurve?]] zur Zeit t. */
function lies(liste, t) {
  const zahlen = (k) => k.slice(1).filter((v) => typeof v === "number");
  const n = liste.findIndex((k) => k[0] > t);
  if (n < 0) return zahlen(liste.at(-1));
  if (n === 0) return zahlen(liste[0]);
  const a = liste[n - 1], b = zahlen(liste[n]), f = KURVE[typeof a.at(-1) === "string" ? a.at(-1) : "sine"]((t - a[0]) / (liste[n][0] - a[0]));
  return zahlen(a).map((v, i) => v + (b[i] - v) * f);
}

/** Drehung der ganzen Figur: [Zeit, x, y, z]; um y einmal herum, beim Tritt lehnt sie sich weg. */
const DREHUNG = [
  [0, 0, 0, 0], [0.24, 5, 36, 0], [0.44, 9, 60, 0, "in"], [0.55, 5, 6, 0, "linear"], [0.72, 0, -226, 12, "linear"], [0.8, -2, -335, 30, "out"], [TRITT, -3, -366, 46], [1.05, -2, -363, 43],
  [1.16, 2, -352, 20], [1.34, 8, -326, 0], [1.5, 5, -324, 0], [1.84, 6, -324, 0], [2.06, 3, -360, 0], [2.3, 0, -360, 0],
];
/** Beuge des linken Knies: daraus folgt die Höhe der Hüfte. */
const BEUGE = [[0, 0], [0.09, 58, "in"], [0.17, 30, "out"], [0.25, 50], [0.44, 76], [0.6, 48], [0.76, 40], [TRITT, 20], [1.05, 26], [1.3, 52, "out"], [1.42, 84], [1.56, 34], [1.7, 80], [1.84, 42, "in"], [1.96, 28, "out"], [2.06, 32], [2.14, 60], [2.3, 10], [2.38, 0]];
/** So weit hüpft die Figur über den Stand. */
const HUPF = [[0.11, 0, "hoch"], [0.175, 2.2, "fall"], [0.24, 0], [1.9, 0, "hoch"], [1.98, 1.8, "fall"], [2.06, 0]];
/** Mitte der Hüfte (x, z): beim Tritt steht sie über dem linken Fuß. */
const HUEFTE = [[0, 0, 0], [0.1, 0, 0.4], [0.25, -0.6, 0], [0.44, -1, 1.4], [0.6, 1.2, -4.4], [0.74, 1.8, -5], [TRITT, 0.6, -5], [1.05, 0.6, -4.8], [1.32, -0.8, -0.2], [1.42, -0.8, -0.3], [1.55, -0.8, 0.6], [1.69, -0.8, -0.3], [1.88, -0.8, 0.2], [2.06, 0, 0], [2.14, 0, 0.5], [2.36, 0, 0]];
/** Fußpunkte in der Welt: [Zeit, x, z, angehoben]. */
const LINKS = [[0, 1.9, 0, 0], [0.11, 1.9, 0, 0, "linear"], [0.175, 1.5, -2.6, 2.6, "linear"], [0.24, 1.2, -5.2, 0], [1.9, 1.2, -5.2, 0, "linear"], [1.98, 1.6, -2.6, 2.5, "linear"], [2.06, 1.9, 0, 0]];
const RECHTS = [[0, -1.9, 0, 0], [0.11, -1.9, 0, 0, "linear"], [0.13, -2, 0.4, 1.4, "linear"], [0.175, -2.4, 2.6, 2.6, "linear"], [0.24, -3, 5.4, 0], [1.9, -3, 5.4, 0, "linear"], [1.98, -2.4, 2.7, 2.5, "linear"], [2.06, -1.9, 0, 0]];
/** So sehr gehört das rechte Bein dem Tritt (1) statt dem Boden (0). */
const FREI = [[0.5, 0], [0.64, 1], [1.15, 1], [1.33, 0]];
/** Fuß beim Tritt ab dem Hüftgelenk und wohin das Knie zeigt, im Raum des Körpers: angewinkelt, geschnappt, wieder angewinkelt. */
const KICK = [
  [0.5, -2, 9, 4, -0.4, 0, -1], [0.68, -5.5, 2.6, 2.6, -0.8, -0.2, -0.7], [0.77, -4.6, 0.6, 5, -1, -0.5, -0.2], [0.855, -4.6, 0.4, 5, -1, -0.5, -0.2, "in"], [TRITT, -11.8, -2, -0.6, -0.6, -0.4, -0.7, "out"], [1.03, -11.7, -1.6, -0.8, -0.6, -0.4, -0.7],
  [1.14, -5.4, 1, 3.6, -1, -0.2, -0.5], [1.33, -2.5, 8, 4, -0.4, 0, -1],
];

const NAH = 1e-3;
/**
 * Bein mit der Sohle auf dem Weltpunkt [x, y, z] (y 24 = Boden): so weit angehoben, dass keine Ecke der schrägen Sohle im Boden steckt.
 * `fest`: so weit, wie die Haltung es vorsieht (zu diesem Anteil) – sonst findet dieselbe Hüfte zwei Lösungen (gebeugt und gestreckt) und das Knie zuckt.
 */
function stelle(teil, s, ganz, huefte, ort, knie, boden = 1, fest = 0, anteil = 0) {
  let kippt = 0, da;
  for (let n = 0; n < 9; n++) {
    if (n === 8 || anteil === 1) kippt += (fest - kippt) * anteil;
    const v = dreh(um(ganz), [ort[0] - huefte[0], ort[1] - kippt - 12 - huefte[1], ort[2] - huefte[2]]);
    da = greife(teil, [v[0], v[1] + 12, v[2]], knie);
    const quer = mal(ganz, glied(teil, da.rot, biegung(teil, da.grad)).haupt.r), neu = boden * (2 * Math.abs(quer[3]) + 2 * Math.abs(quer[5]));
    if (n === 8 || anteil === 1 || (!anteil && Math.abs(neu - kippt) < NAH)) break;
    kippt = neu;
  }
  return [...da.rot, da.grad];
}
const LGELENK = [1.9, 0, 0], RGELENK = [-1.9, 0, 0], KNIE_L = [0.2, 0, -1];

/** Zur Zeit t: Hüfte [x, y nach unten, z] und Drehung der Figur; die Höhe folgt aus der Beuge des linken Knies. */
function haltung(t) {
  const rot = lies(DREHUNG, t), ganz = winkel(rot), [hx, hz] = lies(HUEFTE, t), [beuge] = lies(BEUGE, t), [hupf] = lies(HUPF, t);
  const [lx, lz] = lies(LINKS, t), g = dreh(ganz, LGELENK), lang = 12 * Math.cos((beuge * Math.PI) / 360);
  const weg = [lx - hx - g[0], lz - hz - g[2]], runter = Math.sqrt(Math.max(1, lang * lang - weg[0] ** 2 - weg[1] ** 2));
  const v = dreh(um(ganz), [weg[0], runter, weg[1]]), da = greife("left_leg", [1.9 + v[0], 12 + v[1], v[2]], KNIE_L);
  const quer = mal(ganz, glied("left_leg", da.rot, biegung("left_leg", da.grad)).haupt.r), kippt = 2 * Math.abs(quer[3]) + 2 * Math.abs(quer[5]);
  return { huefte: [hx, 12 - runter - kippt - g[1] - hupf, hz], rot, kippt };
}
/** Beide Beine zur Zeit t für die gezeichnete Figur (huefte, ganz); der Tritt zielt nach der gedachten (soll, sollGanz). */
function beine(t, huefte, ganz, soll, sollGanz, kippt) {
  const [lx, lz, lauf] = lies(LINKS, t);
  // rechtes Bein: am Boden, im Tritt oder dazwischen
  const [rx, rz, rauf] = lies(RECHTS, t), [frei] = lies(FREI, t), [px, py, pz, ...knie] = lies(KICK, t);
  const p = dreh(sollGanz, [RGELENK[0] + px, py, pz]), luft = [soll[0] + p[0], 12 + soll[1] + p[1], soll[2] + p[2]];
  const ort = [rx, 24 - rauf, rz].map((w, i) => w + (luft[i] - w) * frei), hinR = [-0.2, 0, -1].map((w, i) => w + (knie[i] - w) * frei);
  return { links: stelle("left_leg", 1, ganz, huefte, [lx, 24 - lauf, lz], KNIE_L, 1, kippt, 1), rechts: stelle("right_leg", -1, ganz, huefte, ort, hinR, 1 - frei, kippt, t <= 0.11 ? 1 : Math.max(0, Math.min(1, (t - 1.9) / 0.14))) };
}

/** Dieselbe Drehung mit den Winkeln, die am nächsten an den vorigen liegen – sonst springt die Spur. */
function nah(vor, [x, y, z, ...rest]) {
  const fern = (r) => Math.max(...r.map((w, i) => Math.abs(w - vor[i])));
  const [a, b] = [[x, y, z], [x + 180, 180 - y, z + 180]].map((r) => r.map((w, i) => w + 360 * Math.round((vor[i] - w) / 360)));
  return [...(fern(a) <= fern(b) ? a : b), ...rest];
}

// ------------------------------------------------------------------ Schlüsselbilder: wo ein Fuß steht, zählt jede Abweichung mehr

const MAX = 32, SPANNE = 90, WEGE = ["sine", "linear", "in", "out"];
/** Höchstens 32 Schlüsselbilder mit der kleinsten größten Abweichung. `gewicht(i)`: wie viel sie im Bild i zählt. → [[Bild, Kurve]] */
function feinste(werte, gewicht) {
  const n = werte.length;
  const kosten = werte.map((a, i) => Array.from({ length: Math.min(SPANNE, n - 1 - i) }, (_, d) => {
    const j = i + d + 1, b = werte[j];
    let gut = [Infinity, "linear"];
    for (const kurve of WEGE) {
      let schlimm = 0;
      for (let k = i + 1; k < j && schlimm < gut[0]; k++) {
        const f = KURVE[kurve]((k - i) / (j - i)), g = gewicht(k);
        for (let w = 0; w < a.length; w++) schlimm = Math.max(schlimm, g * Math.abs(a[w] + (b[w] - a[w]) * f - werte[k][w]));
      }
      if (schlimm < gut[0]) gut = [schlimm, kurve];
    }
    return gut;
  }));
  let [unten, oben, weg] = [0, 60, null];
  for (let runde = 0; runde < 22; runde++) {
    const grenze = (unten + oben) / 2, zahl = Array(n).fill(Infinity), von = [];
    zahl[0] = 1;
    for (let i = 0; i < n; i++) kosten[i].forEach(([k], d) => { if (k <= grenze && zahl[i] + 1 < zahl[i + d + 1]) { zahl[i + d + 1] = zahl[i] + 1; von[i + d + 1] = i; } });
    if (zahl[n - 1] > MAX) { unten = grenze; continue; }
    oben = grenze; weg = [[n - 1, "sine"]];
    for (let i = n - 1; i; i = von[i]) weg.unshift([von[i], kosten[von[i]][i - von[i] - 1][1]]);
  }
  return weg;
}
const rund = (v, n) => { const r = Math.round(v * 10 ** n) / 10 ** n; return r === 0 ? 0 : r; };
/** Fertige Schlüssel aus [Bild, Kurve]; `schreibe` macht aus den Werten eines Bildes die Felder. */
const schluessel = (weg, schreibe) => weg.map(([i, kurve]) => ({ t: rund(i / 120, 3), ...schreibe(i), ...(kurve === "sine" ? {} : { curve: kurve }) }));
/** Werte einer solchen Spur in jedem Bild. */
const abgelesen = (weg, werte) => werte.map((_, i) => {
  const n = weg.findIndex(([b]) => b > i), [a, kurve] = weg[n < 0 ? weg.length - 1 : n - 1], b = n < 0 ? a : weg[n][0], f = a === b ? 0 : KURVE[kurve]((i - a) / (b - a));
  return werte[a].map((w, k) => w + (werte[b][k] - w) * f);
});

const lauf = Array.from({ length: Math.round(DAUER * 120) + 1 }, (_, i) => ({ t: i / 120, ...haltung(i / 120) }));
// ein Pixel zählt so viel wie fünf Grad (so weit schwenkt ein Grad den Fuß)
const figurWerte = lauf.map(({ huefte, rot }) => [...huefte, ...rot.map((w) => w / 5)]), figurWeg = feinste(figurWerte, (i) => (i < 14 || i > 247 ? 3 : 1));
const figurKeys = schluessel(figurWeg, (i) => {
  const { huefte, rot } = lauf[i];
  return { pos: huefte.map((w) => rund(w, 2)), rot: rot.map((w) => rund(w, 1)) };
});
// die Beine richten sich nach der Figur, wie sie wirklich gezeichnet wird: so stehen die Füße still
abgelesen(figurWeg, figurWerte).forEach((w, i) => {
  const { huefte, rot, kippt } = lauf[i], echt = w.slice(0, 3), ganz = winkel(w.slice(3).map((v) => v * 5));
  Object.assign(lauf[i], beine(lauf[i].t, echt, ganz, huefte, winkel(rot), kippt));
});
lauf.forEach((h, i) => { for (const b of ["links", "rechts"]) h[b] = nah(i ? lauf[i - 1][b] : [0, 0, 0], h[b]); });
const beinKeys = (b, steht) => schluessel(feinste(lauf.map((h) => h[b].map((w) => w / 5)), (i) => (steht(i / 120) ? 3 : 1)), (i) => {
  const [x, y, z, knie] = lauf[i][b].map((w) => rund(w, 1));
  return { rot: [x, y, z], ...(knie >= 0.5 ? { bend: knie } : {}) };
});

/** Figur und Beine aus der eigenen Rechnung, der Rest aus dem Werkzeug. */
const genauer = (e) => ({
  ...e, body: { keys: figurKeys },
  tracks: { ...e.tracks, right_leg: { keys: beinKeys("rechts", (t) => t < 0.11 || (t > 0.23 && t < 0.52) || (t > 1.32 && t < 1.91) || t > 2.05) }, left_leg: { keys: beinKeys("links", (t) => t < 0.11 || (t > 0.23 && t < 1.91) || t > 2.05) } },
});
const RUHE = [-6.5, 10.95, -0.5];
const roundhouse = {
  id: "roundhouse", names: { en_us: "Spin kick", de_de: "Drehkick" }, duration: DAUER, icon: 0.95,
  ...genauer(figur({
    dauer: DAUER, kopfBasis: "none", boden: false,
    // die Brust zieht die Drehung an, beim Tritt hält sie dagegen
    taille: [[0, 0, 0, 0], [0.24, 8, 4, 0], [0.44, 10, 24, 0], [0.58, 4, -30, 0], [0.78, 2, -14, -4], [TRITT, 2, 18, 4], [1.05, 3, 14, 2], [1.2, 6, 2, 0], [1.42, 17, 9, 0], [1.57, 5, -5, 0], [1.72, 14, 9, 0], [1.86, 6, 0, 0], [2.06, 3, 0, 0], [2.15, 11, 0, 0], [2.36, 0, 0, 0]],
    kopf: [[0, 0, 0, 0], [0.24, -8, -36, 0], [0.44, -12, -66, 0], [0.56, -4, 14, 0], [0.7, 0, -46, 0], [0.84, -4, 10, -24], [TRITT, -4, 14, -30], [1.05, -4, 14, -28], [1.24, -8, -20, 0], [1.46, -16, -41, 0], [1.6, -6, -31, 0], [1.76, -14, -41, 0], [1.9, -8, -30, 0], [2.08, -4, 0, 0], [2.2, -9, 0, 0], [2.38, 0, 0, 0]],
    // rechts: greift zum Ziel und reißt beim Tritt ans Kinn zurück; links: eng in der Drehung, dann als Gegengewicht hinaus
    rh: [[0, ...RUHE], [0.1, -7.6, 8.4, -4.6], [0.25, -1, 0.6, -7.2], [0.44, 0, 0.2, -7], [0.6, -3.4, 2.4, -7], [0.8, -7.6, 1.4, -7.6], [TRITT + 0.03, -3.6, 4.4, -6.9], [1.06, -3.8, 4.6, -6.7], [1.24, -4, 3, -7], [1.39, -0.8, 0.1, -7.1], [1.6, -1.2, 1.8, -6.4], [1.76, -0.6, -0.2, -7.3], [1.88, -0.8, 0.8, -7], [2.02, -7.4, 6.6, -4.4], [2.16, -7.2, 9.6, -3], [2.36, ...RUHE]],
    lh: [[0, -RUHE[0], RUHE[1], RUHE[2]], [0.1, 7, 7.6, -5], [0.25, 8, -0.8, -6.8], [0.44, 9.4, 0.4, -5.6], [0.6, 5.4, 3, -6.6], [0.8, 4.6, 2.4, -7], [TRITT + 0.02, 12, 5.4, -1.4], [1.06, 11.6, 5.8, -1], [1.24, 9.4, 3.6, -5.6], [1.38, 7.6, -0.6, -6.4], [1.6, 7.6, -1.4, -7], [1.76, 7.6, 0.6, -6.2], [1.88, 8, -0.6, -6.8], [2.02, 7.2, 6.6, -5], [2.16, 7, 9.4, -3], [2.36, -RUHE[0], RUHE[1], RUHE[2]]],
    rhin: [[0, -0.2, 0.2, 1], [0.24, -0.7, 1, 0.1], [0.8, -0.6, 1, 0.1], [TRITT, 0, 1, 0.2], [1.06, 0, 1, 0.2], [1.3, -0.7, 1, 0.1], [1.84, -0.7, 1, 0.1], [2.24, -0.2, 0.2, 1]],
    lhin: [[0, 0.2, 0.2, 1], [0.24, 0.6, 1, 0.1], [1.84, 0.6, 1, 0.1], [2.24, 0.2, 0.2, 1]],
    feder: { rumpf: false, rh: [6, 0.65], lh: [6, 0.65], taille: [8, 0.7], kopf: [7, 0.7] },
  })),
  particles: [
    { kind: "spark", from: TRITT - 0.03, to: TRITT + 0.06, on: "right_leg", at: [0, 11, 0], rate: 40, spread: 3 },
    { kind: "smoke", from: 0.5, to: 0.62, at: [0, 23, 0], rate: 24, spread: 5 },
  ],
  sounds: [{ t: 0.24, sound: "step" }, { t: 0.58, sound: "whoosh" }, { t: TRITT - 0.04, sound: "whoosh" }, { t: 1.33, sound: "step" }, { t: 2.06, sound: "step" }],
};
export default [roundhouse];
