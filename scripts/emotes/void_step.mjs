/** Leerenschritt: sammelt die Leere zwischen den Händen, fährt herum und reißt mit der Hand einen Spalt auf, blickt über die Schulter zurück und geht hinein – der Spalt ist ein tiefer Sack aus Dunkelheit, der ihn von allen Seiten verschluckt. Hinter seinem alten Platz geht er wieder auf und wirft ihn aus: Landung in der Hocke, Hand am Boden. Zum Schluss schwebt die Kugel über der offenen Hand, bis er sie zerdrückt. */
import { biegung, dann, dreh, glied, greife, lage, mal, um as gegen, winkel, winkelAus } from "./gelenk.mjs";
import { bild, figur, teil, um } from "./werkzeug.mjs";

const TIEF = "#120a22", DUNKEL = "#2c1a52", VIOLETT = "#6a35c9", HELL = "#a77bf3", CYAN = "#4fd6e8", WEISS = "#e6dcff";
const DAUER = 3.5;
/** Riss, Spalt offen, verschwunden (Sprung in den Spalt hinter dem alten Platz), Sprung heraus, Landung, Kugel da, Kugel weg. */
const RISS = 0.76, AUF = 0.83, DURCH = 161 / 120, RAUS = 174 / 120, HOCKE = 1.59, DA = 2.3, WEG = 2.96;
/** Erstes Bild nach einem Sprung. */
const DANACH = 1 / 120;

// ------------------------------------------------------------------ Hüfte und Beine genau gerechnet: stehende Füße rutschen nicht

const KURVE = { sine: (f) => (1 - Math.cos(Math.PI * f)) / 2, linear: (f) => f, in: (f) => f ** 3, out: (f) => 1 - (1 - f) ** 3, hart: () => 0 };
/** Wert einer Schlüsselliste [[t, …werte, kurve?]] zur Zeit t. */
function lies(liste, t) {
  const zahlen = (k) => k.slice(1).filter((v) => typeof v === "number");
  const n = liste.findIndex((k) => k[0] > t);
  if (n < 0) return zahlen(liste.at(-1));
  if (n === 0) return zahlen(liste[0]);
  const a = liste[n - 1], b = zahlen(liste[n]), f = KURVE[typeof a.at(-1) === "string" ? a.at(-1) : "sine"]((t - a[0]) / (liste[n][0] - a[0]));
  return zahlen(a).map((v, i) => v + (b[i] - v) * f);
}

/**
 * Der Schritt hinein. Requisiten hängen immer an der Figur – der Spalt soll aber stehen bleiben, während sie hineingeht. Darum hängt er am
 * Unterschenkel des Standbeins, und der rührt sich nicht: Fuß und Knie bleiben fest, die Hüfte läuft im Bogen um das Knie. Erst trägt ihn
 * das linke Bein, ab WECHSEL das rechte, das schon im Spalt steht. Alles in Pixeln entlang der Richtung VOR.
 */
const GIER = -130, VOR = [Math.sin((-GIER * Math.PI) / 180), -Math.cos((GIER * Math.PI) / 180)], LINKSHIN = [-VOR[1], VOR[0]];
/** Fuß (Weg), Neigung des Unterschenkels nach vorn. */
const STAND_L = { fuss: 0.5, neigt: 35 }, STAND_R = { fuss: 8, neigt: 25 };
for (const b of [STAND_L, STAND_R]) {
  const [sin, cos] = [Math.sin((b.neigt * Math.PI) / 180), Math.cos((b.neigt * Math.PI) / 180)];
  Object.assign(b, { kippt: 2 * sin, knie: b.fuss + 6 * sin, hoch: 2 * sin + 6 * cos });
}
/** Höhe der Hüfte über dem Boden, wenn sie so weit gegangen ist und dieses Bein sie trägt. */
const ueber = (b, d) => b.hoch + Math.sqrt(Math.max(0, 36 - (d - b.knie) ** 2));
/** Hier passen beide Beine zugleich: der Spalt wechselt das Bein. */
const MITTE = (() => { let [a, b] = [5, 8.5]; for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (ueber(STAND_L, m) > ueber(STAND_R, m)) a = m; else b = m; } return a; })();
const GEHT = 1.02, WEIT = 10.8;
const weit = (t) => (t <= GEHT ? lies([[RISS, 0], [0.9, 0.2], [GEHT, 0]], t)[0] : WEIT * Math.min(1, (t - GEHT) / (DURCH - 0.02 - GEHT)) ** 1.5);
const WECHSEL = Math.round(120 * (GEHT + (DURCH - 0.02 - GEHT) * (MITTE / WEIT) ** (1 / 1.5))) / 120;
/** Punkt am Boden: so weit gegangen, so weit nach links von der Mitte. */
const START = [1.9 - 1.9 * LINKSHIN[0] - STAND_L.fuss * VOR[0], -1.9 * LINKSHIN[1] - STAND_L.fuss * VOR[1]];
const ort = (d, links = 0) => [0, 1].map((i) => START[i] + d * VOR[i] + links * LINKSHIN[i]);
const gehend = (t) => t >= RISS && t <= DURCH + 1e-6;

/** Hüfte: [Zeit, x, z, Tiefe unter dem Stand, Drehung x, y, z]; beim Schritt gilt für Platz und Tiefe der Weg oben. */
const HUEFTE = [
  [0, 0, 0, 0, 0, 0, 0], [0.3, 0, 0.6, 2.4, 4, 8, 0], [0.52, 0, 0.2, 1, -2, 16, 0], [RISS - 0.02, ...START, 12 - ueber(STAND_L, 0), 0, GIER, 0], [1.05, ...START, 0, 0, GIER, 0], [DURCH, ...START, 0, 4, GIER, 0, "hart"],
  [DURCH + 0.004, 0, 18.4, 1.4, 14, 12, 0], [RAUS, 0, 18, 1.4, 14, 12, 0, "hart"], [RAUS + 0.004, 0, 3.2, 2, 21, 12, 0, "out"], [HOCKE, 0, 2.2, 4, 25, 12, 0], [1.76, 0, 2.2, 3.8, 25, 12, 0], [1.88, 0, 2, 3, 19, 12, 0],
  [2.13, 0, 1, 1.2, -1, 14, 0], [DA + 0.02, 0, 1.2, 1.8, 0, 14, 0], [2.6, 0, 1.4, 1.3, 0, 14, 0], [WEG - 0.1, 0, 1.2, 2.1, 1, 12, 0], [WEG + 0.02, 0, 1.1, 1.4, 1, 11, 0], [3.2, 0, 0.4, 1.8, 3, 4, 0], [3.44, 0, 0, 0, 0, 0, 0],
];
/** Fußpunkte in der Welt: [Zeit, x, z, angehoben]. */
const RECHTS = [
  [0, -1.9, 0, 0], [0.54, -1.9, 0, 0], [0.64, 0, -4.4, 2], [RISS - 0.02, ...ort(-1.5, -1.9), 0], [0.99, ...ort(-1.5, -1.9), 0], [1.07, ...ort(3, -1.9), 3], [1.15, ...ort(STAND_R.fuss, -1.9), 0], [DURCH, ...ort(STAND_R.fuss, -1.9), 0, "hart"],
  [DURCH + 0.004, -2.6, 20.4, 0], [RAUS, -2.6, 20.4, 0, "hart"], [RAUS + 0.004, -2.6, 8.4, 3.5, "in"], [1.53, -3, 8, 0], [3.08, -3, 8, 0, "linear"], [3.2, -2.4, 3, 1.6, "linear"], [3.32, -1.9, 0, 0],
];
const LINKS = [
  [0, 1.9, 0, 0], [WECHSEL, 1.9, 0, 0, "linear"], [WECHSEL + 0.05, ...ort(5, 1.9), 2.6, "linear"], [DURCH - 0.01, ...ort(11.5, 1.9), 2], [DURCH, ...ort(11.5, 1.9), 2, "hart"],
  [DURCH + 0.004, 1.9, 19.2, 0], [RAUS, 1.9, 19.2, 0, "hart"], [RAUS + 0.004, 2.1, 2.6, 3.5, "in"], [1.53, 1.9, 0, 0],
];

/** Bein mit der Sohle auf dem Weltpunkt (y 24 = Boden): fast so weit angehoben, wie die schräge Sohle verlangt – oder genau so weit (`fest`). */
function stelle(name, s, ganz, huefte, ort, aussen, fest = null) {
  let kippt = fest ?? 0, da;
  for (let n = 0; n < (fest === null ? 12 : 1); n++) {
    const v = dreh(gegen(ganz), [ort[0] - huefte[0], ort[1] - kippt - 12 - huefte[1], ort[2] - huefte[2]]);
    da = greife(name, [v[0], v[1] + 12, v[2]], [aussen * s, 0, -1]);
    const quer = mal(ganz, glied(name, da.rot, biegung(name, da.grad)).haupt.r);
    // das gestreckte Bein kippt die Sohle ganz, die Kniebeuge anfangs weniger – sonst springt das Knie zwischen zwei Haltungen
    const [vx, vy, vz] = dreh(ganz, [v[0] - 1.9 * s, v[1], v[2]]), schraeg = 2 * Math.hypot(vx, vz) / Math.hypot(vx, vy, vz), sohle = 2 * Math.abs(quer[3]) + 2 * Math.abs(quer[5]);
    kippt += (schraeg + (sohle - schraeg) * Math.min(1, da.grad / 60) - kippt) * 0.7;
  }
  return [...da.rot, da.grad];
}
/** Zur Zeit t: Hüfte [x, y nach unten, z] und Drehung der Figur. */
function haltung(t) {
  const [x, z, tief, ...rot] = lies(HUEFTE, t);
  if (!gehend(t)) return { huefte: [x, tief, z], rot };
  const d = weit(t), [gx, gz] = ort(d);
  return { huefte: [gx, 12 - ueber(t < WECHSEL ? STAND_L : STAND_R, d), gz], rot };
}
/** Beide Beine zur Zeit t für eine Figur, die so steht. */
function beine(t, huefte, ganz) {
  const [rx, rz, rauf] = lies(RECHTS, t), [lx, lz, lauf] = lies(LINKS, t), geht = gehend(t), aussen = geht ? 0 : 0.2;
  return {
    rechts: stelle("right_leg", -1, ganz, huefte, [rx, 24 - rauf, rz], aussen, geht && t >= WECHSEL ? STAND_R.kippt : null),
    links: stelle("left_leg", 1, ganz, huefte, [lx, 24 - lauf, lz], aussen, geht && t <= WECHSEL ? STAND_L.kippt : null),
  };
}
/** Dieselbe Drehung mit den Winkeln, die am nächsten an den vorigen liegen – sonst springt die Spur. */
function nah(vor, [x, y, z, ...rest]) {
  const fern = (r) => Math.max(...r.map((w, i) => Math.abs(w - vor[i])));
  const [a, b] = [[x, y, z], [x + 180, 180 - y, z + 180]].map((r) => r.map((w, i) => w + 360 * Math.round((vor[i] - w) / 360)));
  return [...(fern(a) <= fern(b) ? a : b), ...rest];
}

// ------------------------------------------------------------------ Schlüsselbilder: wo ein Fuß steht, zählt jede Abweichung mehr

const MAX = 32, SPANNE = 90, WEGE = ["sine", "linear", "in", "out"];
/** Letzte Bilder vor den Sprüngen durch die Leere: danach geht es ohne Zwischenbild weiter. */
const SPRUENGE = [DURCH, RAUS].map((t) => Math.round(t * 120));
/** Höchstens 32 Schlüsselbilder mit der kleinsten größten Abweichung. `gewicht(i)`: wie viel sie im Bild i zählt. → [[Bild, Kurve]] */
function feinste(werte, gewicht) {
  const n = werte.length;
  const kosten = werte.map((a, i) => Array.from({ length: Math.min(SPANNE, n - 1 - i) }, (_, d) => {
    const j = i + d + 1, b = werte[j];
    if (d === 0 && SPRUENGE.includes(i)) return [0, "hold"];
    let gut = [Infinity, "linear"];
    if (SPRUENGE.some((s) => i <= s && j > s)) return gut;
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
  const n = weg.findIndex(([b]) => b > i), [a, kurve] = weg[n < 0 ? weg.length - 1 : n - 1], b = n < 0 ? a : weg[n][0], f = a === b || kurve === "hold" ? 0 : KURVE[kurve]((i - a) / (b - a));
  return werte[a].map((w, k) => w + (werte[b][k] - w) * f);
});

const lauf = Array.from({ length: Math.round(DAUER * 120) + 1 }, (_, i) => ({ t: i / 120, ...haltung(i / 120) }));
// ein Pixel zählt so viel wie fünf Grad (so weit schwenkt ein Grad den Fuß)
const figurWerte = lauf.map(({ huefte, rot }) => [...huefte, ...rot.map((w) => w / 5)]), figurWeg = feinste(figurWerte, (i) => (gehend(i / 120) ? 5 : 1));
const figurKeys = schluessel(figurWeg, (i) => {
  const { huefte, rot } = lauf[i];
  return { pos: huefte.map((w) => rund(w, 2)), rot: rot.map((w) => rund(w, 1)) };
});
// die Beine richten sich nach der Figur, wie sie wirklich gezeichnet wird: so stehen die Füße still
abgelesen(figurWeg, figurWerte).forEach((w, i) => {
  Object.assign(lauf[i], beine(lauf[i].t, w.slice(0, 3), winkel(w.slice(3).map((v) => v * 5))));
});
lauf.forEach((h, i) => { for (const b of ["links", "rechts"]) h[b] = nah(i ? lauf[i - 1][b] : [0, 0, 0], h[b]); });
const beinKeys = (b, steht) => schluessel(feinste(lauf.map((h) => h[b].map((w) => w / 5)), (i) => steht(i / 120)), (i) => {
  const [x, y, z, knie] = lauf[i][b].map((w) => rund(w, 1));
  return { rot: [x, y, z], ...(knie >= 0.5 ? { bend: knie } : {}) };
});

// ------------------------------------------------------------------ Spalt und Kugel

/** Requisite, die zur Zeit t fest an diesem Ort in der Welt steht (um y gedreht), obwohl sie an der Hüfte oder am Unterschenkel hängt. */
function fest(t, [x, y, z], gier, am = "body") {
  const h = lauf[Math.round(t * 120)], r = winkel(h.rot), nabe = dreh(r, [0, 12, 0]), figur = lage(r, [h.huefte[0] - nabe[0], h.huefte[1] + 12 - nabe[1], h.huefte[2] - nabe[2]]);
  const [rx, ry, rz, knie] = am === "right_leg" ? h.rechts : h.links;
  const traeger = am === "body" ? figur : dann(figur, glied(am, [rx, ry, rz], biegung(am, knie)).haupt), zurueck = gegen(traeger.r);
  return {
    on: am, half: "lower", at: dreh(zurueck, [x, y, z].map((v, i) => v - traeger.p[i])).map((w) => +w.toFixed(2)),
    rot: winkelAus(mal(zurueck, winkel([0, gier, 0]))).map((w) => +w.toFixed(1)),
  };
}
const ohneRot = ({ rot, ...rest }) => rest;
/** Halbe Breite je Reihe, von oben nach unten: oval mit gezackten Rändern. */
const REIHEN = [1.7, 3.6, 5.2, 6.4, 7.3, 7.9, 8.2, 8, 7.7, 6.9, 5.9, 4.6, 3, 1.4], HOCH = 32 / REIHEN.length;
const schicht = (color, breit, rand, dick, versatz) => teil(color, REIHEN.map((w, i) => {
  const b = w * breit - rand + (i % 3 === 1 ? 0.35 : i % 3 ? -0.25 : 0);
  return b > 0.15 ? um(versatz * Math.sin(i * 1.7), (i + 0.5) * HOCH - 16, 0, 2 * b, HOCH, dick) : null;
}).filter(Boolean));
const STERNE = [[-2.8, -8, 0.7], [3.4, -3.4, 0.6], [2.6, 7.4, 0.6], [-3.4, 4, 0.7]];
const scheibe = [
  schicht(HELL, 1, 0, 0.5, 0.3), schicht(VIOLETT, 1, 0.8, 0.9, 0.2), schicht(TIEF, 1, 1.8, 1.3, 0.1),
  teil(DUNKEL, [-8.4, -5.6, -2.8, 0, 2.8, 5.6, 8.4].map((y, i) => um(1.9 * Math.sin(i * 1.05 + 0.4), y, 0, 1.2 + 2.6 * Math.sin((i + 0.5) * 0.44), 2.8, 1.5))),
  teil(WEISS, STERNE.map(([x, y, g]) => um(x, y, 0, g, g, 1.7))), teil(CYAN, [um(-1.2, -4.4, 0, 0.6, 0.6, 1.7), um(1, 2.6, 0, 0.8, 0.8, 1.7)]),
];
/** Sternennebel auf dem Sack: dunkle Schwaden, einzelne Sterne. Ein Bildpunkt ist 2 Pixel groß. */
const NEBEL = Array.from({ length: 16 }, (_, y) => Array.from({ length: 16 }, (_, x) => {
  const zufall = Math.abs(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1, wolke = Math.sin((x + 2 * Math.sin(y * 0.785)) * 0.785) + Math.sin((y * 2 - x) * 0.3927);
  return zufall > 0.985 ? "w" : zufall > 0.965 ? "h" : zufall > 0.95 ? "c" : wolke > 1.1 ? "v" : wolke > 0.35 ? "d" : wolke > -0.5 ? "m" : "t";
}).join(""));
const textures = { nebel: bild({ t: TIEF, m: "#1d1138", d: DUNKEL, v: "#452584", h: HELL, c: CYAN, w: WEISS }, NEBEL, { texel: 2 }) };
/** Hinter der Scheibe ein Sack aus Dunkelheit: was durch sie hindurchgeht, ist von keiner Seite mehr zu sehen. */
const SACK = [[14.6, 15, 0.3, 7.2], [12.4, 22, 0.3, 6.8], [9.4, 30.6, 0.3, 6.4], [12.6, 19, 7, 3.6], [9.2, 27, 6.6, 3.4], [8.4, 15, 10.4, 2]];
const sack = SACK.map(([b, h, z, t]) => teil("#1d1138", [um(0, 0.2, z + t / 2, b, h, t)], { texture: { back: "nebel", left: "nebel", right: "nebel", top: "nebel" } }));
const spalt = [...scheibe, ...sack];
/** Druckwelle am Boden: zwei Achtecke aus Kanten. */
const kante = (color, radius, breit, y) => Array.from({ length: 8 }, (_, i) => teil(color, [um(0, y, -radius, 2 * radius * Math.tan(Math.PI / 8) + breit * 0.4, 0.5, breit)], { rot: [0, 45 * i, 0] }));
const welle = [...kante(HELL, 12, 1, 0), ...kante(VIOLETT, 10.6, 1.4, 0.05), ...kante(CYAN, 7.6, 0.5, 0.05)];
const riss = [schicht(HELL, 0.24, 0, 0.6, 0.5), schicht(WEISS, 0.11, 0, 0.9, 0.5)];
const kugel = [
  teil(TIEF, [um(0, 0, 0, 3), um(0, 0, 0, 4, 2.2, 2.2), um(0, 0, 0, 2.2, 4, 2.2), um(0, 0, 0, 2.2, 2.2, 4)], { rot: [20, 30, 10] }),
  teil(VIOLETT, [um(0, 0, 0, 3.3, 1, 3.3), um(0, 0, 0, 1, 3.3, 3.3), um(0, 0, 0, 3.3, 3.3, 1)], { rot: [20, 30, 10] }),
  teil(CYAN, [um(0, 0, 3.4, 4, 0.4, 0.6), um(0, 0, -3.4, 4, 0.4, 0.6), um(3.4, 0, 0, 0.6, 0.4, 4), um(-3.4, 0, 0, 0.6, 0.4, 4)], { rot: [16, 20, -14] }),
];

const MITTE_Y = 4.8, [AX, AZ] = ort(7.5), ORT_A = [AX, MITTE_Y, AZ], ORT_B = [-0.6, MITTE_Y, 10.6], HAND = [-9.8, -2.2, -7];
const RUHE_R = [-6.5, 10.95, -0.5], RUHE_L = [6.5, 10.95, -0.5];
/** Figur und Beine aus der eigenen Rechnung, der Rest aus dem Werkzeug. Am Bein, das den Spalt trägt, zählt jede Abweichung am meisten. */
const gewicht = (fuesse, von, bis) => (t) => (t >= von && t <= bis ? 5 : lies(fuesse, t)[2] < 0.05 ? 2 : 0.7);
const genauer = (e) => ({ ...e, body: { keys: figurKeys }, tracks: { ...e.tracks, right_leg: { keys: beinKeys("rechts", gewicht(RECHTS, WECHSEL, DURCH)) }, left_leg: { keys: beinKeys("links", gewicht(LINKS, RISS, WECHSEL)) } } });
/** Der zweite Spalt schließt sich, solange die Figur noch hockt. */
const ZU = 1.68;
const void_step = {
  id: "void_step", names: { en_us: "Void step", de_de: "Leerenschritt" }, duration: DAUER, icon: 1.43, textures, reward: "mystery_void_step",
  ...genauer(figur({
    dauer: DAUER, kopfBasis: "none", boden: false,
    taille: [
      [0, 0, 0, 0], [0.3, 18, 0, 0], [0.52, 2, 16, 0], [0.64, 4, -18, 0], [0.8, 10, 6, 0], [0.91, -5, 40, 0], [1.0, -4, 41, 0], [1.12, 18, -6, 0], [1.24, 6, 0, 0], [DURCH, 2, 0, 0], [RAUS - 0.02, 20, 0, 0], [HOCKE + 0.02, 74, -18, 0], [1.76, 72, -18, 0],
      [2.03, 12, -4, 0], [2.18, -5, -12, 0], [DA + 0.1, -3, -14, 0], [2.62, -5, -8, 0], [WEG, 0, -12, 0], [3.2, 9, -2, 0], [3.44, 0, 0, 0],
    ],
    // vor dem Schritt ein Blick zurück über die Schulter
    kopf: [
      [0, 0, 0, 0], [0.3, 12, -4, 0], [0.52, 14, -6, 0], [0.7, -14, -10, 0], [0.8, 6, 0, 0], [0.92, -2, 74, 0], [1.02, -2, 76, 0], [1.13, 2, 4, 0], [DURCH, 4, 0, 0], [RAUS, -22, 0, 0], [HOCKE + 0.02, -58, 4, 0], [1.66, -88, 6, 0], [1.8, -84, 6, 0],
      [2.15, 2, -4, 0], [DA + 0.05, 4, 8, 6], [2.62, -2, 9, 5], [2.86, 6, 8, 6], [WEG + 0.02, 10, 10, 7], [3.2, 2, -2, 0], [3.44, 0, 0, 0],
    ],
    // die rechte Hand reißt den Spalt von oben nach unten auf
    rh: [
      [0, ...RUHE_R], [0.12, -7, 8.8, -4.6], [0.3, -3.6, 6, -7], [0.54, -4.6, 4, -7.2], [0.69, -6.8, -6.4, -5], [0.75, -5, 0.4, -8.8], [0.81, -4.6, 7, -7], [0.94, -8, 9, -2.4], [1.02, -8, 8.6, -3], [1.12, -4.4, 3.4, -8.4], [1.24, -3.8, 7, -5], [DURCH, -4.4, 3, -7], [RAUS - 0.06, -7.4, -4, -4.2], [RAUS + 0.02, -7.4, -2, -4.2], [HOCKE, -6.6, 1.2, -8.9], [1.77, -6.6, 1.2, -8.9],
      [2.03, -6.6, 8.4, -6.4], [DA - 0.04, -9.4, 4.4, -6.8], [2.36, -9.4, 4.4, -6.8], [2.58, -9.4, 1.8, -6.8], [WEG - 0.16, -9.4, 5, -6.8], [WEG - 0.04, -9.6, -0.2, -6.9], [WEG + 0.1, -8.8, 3.4, -6.6], [3.42, ...RUHE_R],
    ],
    lh: [
      [0, ...RUHE_L], [0.12, 7, 8.6, -4.8], [0.3, 3.6, 5, -7], [0.54, 4.6, 3, -7.2], [0.68, 8.4, 2, -5.6], [0.84, 9.4, 6.4, -2.4], [1.02, 8.6, 7.6, -2.6], [1.14, 4.6, 5.4, -7.2], [1.24, 3.8, 7, -5], [DURCH, 5, 3, -6.4], [RAUS - 0.05, 9.7, -2.6, -2], [RAUS + 0.02, 9.7, -0.6, -2], [HOCKE + 0.04, 12, 4.4, 4], [1.76, 12, 5, 4],
      [2.05, 10.4, 8, 2], [DA, 8.4, 9, 4], [DA + 0.18, 3.2, 8, 6.2], [WEG, 3.2, 8, 6.2], [WEG + 0.16, 8.4, 9, 1.8], [3.42, ...RUHE_L],
    ],
    rhin: [[0, -0.2, 0.2, 1], [0.3, -1, 0.7, 0.2], [0.54, -1, 0.7, 0.2], [0.7, -1, 0, 0.3], [0.82, -1, 0.5, 0.3], [1, -0.8, 0.5, 0.8], [1.2, -0.1, 1, 0.3], [RAUS, -0.2, 1, 0.3], [HOCKE, -1, 0, 0.6], [1.83, -1, 0.3, 0.6], [DA, -0.6, 1, 0.4], [WEG, -0.6, 1, 0.4], [3.42, -0.2, 0.2, 1]],
    lhin: [[0, 0.2, 0.2, 1], [0.3, 1, 0.7, 0.2], [1, 0.8, 0.5, 0.8], [1.2, 0.1, 1, 0.3], [RAUS, 0.2, 1, 0.3], [HOCKE, 0.3, -0.6, 1], [1.83, 0.3, -0.3, 1], [DA + 0.1, 1, 0, 0.6], [WEG + 0.1, 1, 0, 0.6], [3.42, 0.2, 0.2, 1]],
    feder: { rumpf: false, rh: [6.5, 0.75], lh: [6, 0.75], taille: [7, 0.7], kopf: [6, 0.7] },
  })),
  props: [
    { on: "body", from: 0.26, to: 0.64, at: [0, 3.8, -7.8], scale: 0.85, parts: kugel },
    { ...fest(RISS + 0.02, ORT_A, 50, "left_leg"), from: RISS, to: AUF, scale: 1.2, parts: riss },
    { ...fest(1.1, ORT_A, 50, "left_leg"), from: AUF, to: WECHSEL, scale: 1.2, parts: spalt },
    { ...fest((WECHSEL + DURCH) / 2, ORT_A, 50, "right_leg"), from: WECHSEL, to: DURCH + DANACH, scale: 1.2, parts: spalt },
    { ...fest(RAUS, ORT_B, 6), from: DURCH + DANACH, to: RAUS + DANACH, scale: 1.2, parts: spalt },
    { ...fest(HOCKE, ORT_B, 6), from: RAUS + DANACH, to: ZU, scale: 1.2, parts: scheibe },
    { ...fest(HOCKE, [0, 23.6, 1.6], 0), from: HOCKE - 0.05, to: ZU, parts: welle },
    { on: "body", from: DA - 0.06, to: WEG, at: HAND, parts: kugel },
  ],
  particles: [
    { kind: "enchant", from: 0, to: 0.5, at: [0, 4, -7], rate: 30, spread: 7 },
    { kind: "portal", from: RISS, to: WECHSEL, ...ohneRot(fest(1.1, ORT_A, 0, "left_leg")), rate: 40, spread: 10 },
    { kind: "portal", from: DURCH, to: RAUS + 0.1, half: "lower", at: [0, 8, -6], rate: 40, spread: 10 },
    { kind: "soul", from: HOCKE - 0.05, to: HOCKE + 0.1, half: "lower", at: fest(HOCKE, [0, 22, 1.6], 0).at, rate: 40, spread: 12 },
    { kind: "enchant", from: DA - 0.1, to: WEG, at: HAND, rate: 24, spread: 5 },
    { kind: "portal", from: WEG - 0.02, to: WEG + 0.12, at: HAND, rate: 40, spread: 5 },
  ],
  sounds: [{ t: 0.4, sound: "chime" }, { t: RISS - 0.02, sound: "whoosh" }, { t: 1.2, sound: "portal" }, { t: RAUS, sound: "whoosh" }, { t: HOCKE - 0.06, sound: "boom" }, { t: ZU, sound: "portal" }, { t: DA - 0.06, sound: "chime" }, { t: WEG, sound: "pop" }],
};
export default [void_step];
