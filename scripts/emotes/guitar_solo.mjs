/**
 * Gitarrensolo: Die Gitarre fliegt vom Rücken nach vorn, die Windmühle schlägt den ersten Akkord an, dann rockt die Figur Takt für Takt
 * zurück, nimmt Anlauf und rutscht auf den Knien nach vorn. Dort das Solo in der Rückbeuge; ein Sprung bringt sie wieder auf die Füße, mit
 * dem Schlussakkord landet sie und reckt den Arm hoch.
 *
 * Die Gitarre hängt an der Brust. Beide Hände werden in ihrem Raum geführt (`an`): x läuft auf dem Hals entlang, y quer zu den Saiten.
 */
import { biegung, dann, dreh, glied, greife, mal, punkt, taille, um as quer, winkel, winkelAus } from "./gelenk.mjs";
import { bild, teil, um } from "./werkzeug.mjs";

// ------------------------------------------------------------------ Schlüssel → Spuren (benutzen auch salami_snack und campfire)

const rund = (v, n = 2) => Math.round(v * 10 ** n) / 10 ** n + 0;
const plus = (a, b) => a.map((v, i) => v + b[i]), minus = (a, b) => a.map((v, i) => v - b[i]), misch = (a, b, f) => a.map((v, i) => v + (b[i] - v) * f);
/** Wege des Formats; die übrigen nur zum Schreiben (Wurfbahn). */
const FORMAT = { sine: (f) => (1 - Math.cos(Math.PI * f)) / 2, linear: (f) => f, in: (f) => f ** 3, out: (f) => 1 - (1 - f) ** 3, back: (f) => 1 + 2.70158 * (f - 1) ** 3 + 1.70158 * (f - 1) ** 2 };
const WEGE = { ...FORMAT, fall: (f) => f * f, hoch: (f) => 1 - (1 - f) ** 2 };
/** Schlüssel [[t, …werte, weg?]] → Funktion der Zeit. */
const weg = (keys) => {
  const k = keys.map((z) => { const art = typeof z.at(-1) === "string" ? z.at(-1) : "sine"; return { t: z[0], w: z.slice(1).filter((v) => typeof v === "number"), f: WEGE[art] }; });
  for (let i = 1; i < k.length; i++) if (k[i].t <= k[i - 1].t) throw new Error(`Zeiten müssen steigen: ${k[i - 1].t} → ${k[i].t}`);
  return (t) => {
    if (t <= k[0].t) return k[0].w;
    if (t >= k.at(-1).t) return k.at(-1).w;
    const n = k.findIndex((z) => z.t > t), a = k[n - 1], b = k[n];
    return misch(a.w, b.w, a.f((t - a.t) / (b.t - a.t)));
  };
};
const HZ = 480, SOHLE = 0.2;
/** Bilder je Sekunde, durch die gelegt wird; lange Emotes begnügen sich mit weniger. */
let SCHRITT = 100;
/** Dieselben Schlüssel, aber eine Feder läuft ihnen nach (Hertz, Dämpfung). */
const federnd = (keys, [hertz, daempfung], dauer) => {
  const ziel = weg(keys), w = 2 * Math.PI * hertz, x = [...ziel(0)], v = x.map(() => 0), liste = [[...x]], n = Math.round(dauer * HZ);
  for (let i = 1; i <= n; i++) {
    const z = ziel(i / HZ);
    for (let j = 0; j < x.length; j++) { v[j] += (w * w * (z[j] - x[j]) - 2 * daempfung * w * v[j]) / HZ; x[j] += v[j] / HZ; }
    liste.push([...x]);
  }
  return (t) => liste[Math.max(0, Math.min(n, Math.round(t * HZ)))];
};
/** Dieselbe Drehung, geschrieben so nah wie möglich an `nah`. */
const naechste = (w, nah) => {
  const rueck = (v, n) => n + ((((v - n) % 360) + 540) % 360) - 180, weit = (k) => Math.hypot(...minus(k, nah));
  const [a, b] = [w, [w[0] + 180, 180 - w[1], w[2] + 180]].map((k) => k.map((v, j) => rueck(v, nah[j])));
  return weit(a) <= weit(b) ? a : b;
};
/** Die besten höchstens 32 Schlüsselbilder für eine Spur (alle Aufteilungen, kleinster Fehler). `gut`: so genau genügt es. */
const verdichte = (name, w, gut, wichtig = () => 1) => {
  const N = w.length - 1, g = w.map((_, i) => wichtig(i / SCHRITT)), breit = w[0].length, stueck = [];
  if (w.every((z) => z.every((v, j) => Math.abs(v - w[0][j]) < 0.05))) return [{ t: 0, w: w[0] }];
  for (let a = 0; a < N; a++) for (let b = a + 1; b <= Math.min(N, a + Math.max(160, N / 5)); b++) {
    let best = [Infinity, "linear"];
    for (const [k, f] of Object.entries(FORMAT)) {
      let e = 0;
      for (let i = a + 1; i < b && e < best[0]; i++) { const q = f((i - a) / (b - a)); let s = 0; for (let j = 0; j < breit; j++) s = Math.max(s, Math.abs(w[a][j] + (w[b][j] - w[a][j]) * q - w[i][j])); e += (g[i] * s) ** 3; }
      if (e < best[0]) best = [e, k];
    }
    if (best[0] > 60000) { if (b > a + 24) break; }
    (stueck[b] ??= []).push([a, ...best]);
  }
  const kosten = [Array(N + 1).fill(Infinity)], her = [[]]; kosten[0][0] = 0;
  let ende = 0;
  for (let n = 1; n < 32; n++) {
    kosten.push(Array(N + 1).fill(Infinity)); her.push([]);
    for (let b = 1; b <= N; b++) for (const [a, e, k] of stueck[b]) { const s = kosten[n - 1][a] + e; if (s < kosten[n][b]) { kosten[n][b] = s; her[n][b] = [a, k]; } }
    ende = n;
    if (kosten[n][N] < N * gut ** 3 * 0.25) break;
  }
  const keys = [{ i: N }];
  for (let n = ende, b = N; n > 0; n--) { const [a, k] = her[n][b]; keys.unshift({ i: a, k }); b = a; }
  const raus = keys.map(({ i, k }) => ({ t: rund(i / SCHRITT), w: w[i], ...(k && k !== "sine" ? { curve: k } : {}) }));
  if (process.env.PRUEFEN) {
    let schlimm = 0, wo = 0;
    w.forEach((z, i) => { const e = Math.max(...minus(wertAm(raus, i / SCHRITT), z).map(Math.abs)); if (e > schlimm) { schlimm = e; wo = i / SCHRITT; } });
    console.log(`  ${name}: ${raus.length} Bilder, schlimmstens ${schlimm.toFixed(1)} bei ${wo}`);
  }
  return raus;
};
const wertAm = (keys, t) => {
  if (keys.length < 2) return keys[0].w;
  const i = keys.findIndex((k) => k.t > t), n = i < 0 ? keys.length - 1 : Math.max(1, i), a = keys[n - 1], b = keys[n];
  return misch(a.w, b.w, FORMAT[a.curve ?? "sine"](Math.min(1, (t - a.t) / (b.t - a.t))));
};
const FEDERN = { rumpf: [6, 0.7], taille: [5.5, 0.62], kopf: [4.6, 0.6], rh: [8, 0.75], lh: [8, 0.75] };
/**
 * Rechnet Schlüssel in die Spuren des Formats um. Listen [t, …Werte, Weg?]; Maße wie im Modell (Pixel, Grad, z− vorn):
 *   ort [x, z] und hoehe [Pixel] der Hüfte (12 = gestreckte Beine), rumpf, taille, kopf [rx, ry, rz]
 *   rh, lh: Hand im Raum der Brust; mit rwan/lwan [0–1] klebt sie an rw/lw = Punkt in der Welt [x, Höhe, z]; rhin, lhin: wohin der Ellbogen zeigt
 *   fr, fl: Sohle in der Welt [x, Höhe, z]; krhin, klhin: wohin das Knie zeigt; flach [0–1]: das Bein liegt, die Sohle steht nicht
 *   dazu: { name: (t) => […] } kommt obendrauf, feder: { name: [Hertz, Dämpfung] | false }, wichtig: { spur: (t) => Gewicht }, genau: { spur: Grad }
 * Jede Spur gleicht aus, was die vorige an Genauigkeit verloren hat: Füße und Hände bleiben, wo sie hingehören.
 */
export function bewege(plan) {
  SCHRITT = plan.dauer > 8 ? 50 : 100;
  const { dauer } = plan, federn = { ...FEDERN, ...plan.feder }, lauf = {};
  for (const [name, keys] of Object.entries(plan)) if (Array.isArray(keys)) lauf[name] = federn[name] ? federnd(keys, federn[name], dauer) : weg(keys);
  const wert = (name, t, sonst) => { const w = lauf[name]?.(t) ?? sonst, d = plan.dazu?.[name]?.(t); return d ? plus(w, d) : [...w]; };
  const zeiten = [...Array(Math.round(dauer * SCHRITT) + 1)].map((_, i) => i / SCHRITT), fertig = {}, zu = {};
  const lege = (name, werte, gut) => verdichte(name, werte, plan.genau?.[name] ?? gut, plan.wichtig?.[name]);
  const folge = (f) => { let vor = null; return zeiten.map((t) => { const w = f(t); if (vor) w.splice(0, 3, ...naechste(w.slice(0, 3), vor)); vor = w.slice(0, 3); return w; }); };
  fertig.body = lege("body", zeiten.map((t) => { const [x, z] = wert("ort", t, [0, 0]), [h] = wert("hoehe", t, [12]); return [x * 4, (12 - h) * 4, z * 4, ...wert("rumpf", t, [0, 0, 0])]; }), 0.5);
  const huefte = (t) => { const w = wertAm(fertig.body, t), r = winkel(w.slice(3)); return { r, p: plus(dreh(r, [0, -12, 0]), [w[0] / 4, 12 + w[1] / 4, w[2] / 4]) }; };
  fertig.waist = lege("waist", zeiten.map((t) => wert("taille", t, [0, 0, 0]).map((v, j) => Math.max(-[100, 45, 60][j], Math.min([100, 45, 60][j], v)))), 0.6);
  const brust = (t) => dann(huefte(t), taille(wertAm(fertig.waist, t)).haupt);
  fertig.head = lege("head", zeiten.map((t) => wert("kopf", t, [0, 0, 0])), 0.7);
  for (const [name, a, s] of [["right_arm", "r", -1], ["left_arm", "l", 1]]) {
    fertig[name] = lege(name, folge((t) => {
      let ort = wert(`${a}h`, t, [s * 6, 10.4, -1]);
      const [an] = wert(`${a}wan`, t, [0]);
      if (an > 0) { const b = brust(t), [x, h, z] = wert(`${a}w`, t); ort = misch(ort, dreh(quer(b.r), minus([x, 24 - h, z], b.p)), an); }
      const g = greife(name, ort, wert(`${a}hin`, t, [s * 0.8, 0.7, 0.6]));
      if (g.daneben > (zu[name]?.[0] ?? 0.8)) zu[name] = [g.daneben, t];
      return [...g.rot, g.grad];
    }), 0.9);
  }
  for (const [name, a, s] of [["right_leg", "r", -1], ["left_leg", "l", 1]]) fertig[name] = lege(name, folge((t) => {
    const l = huefte(t), [x, hoch, z] = wert(`f${a}`, t, [s * 1.9, 0, 0]), knie = wert(`k${a}hin`, t, [s * 0.2, 0, -1]), [flach] = wert("flach", t, [0]);
    let kippt = 0, g;
    for (let n = 0; n < 14; n++) {
      g = greife(name, dreh(quer(l.r), minus([x, 24 - hoch - kippt, z], l.p)), dreh(quer(l.r), knie));
      const m = mal(l.r, glied(name, g.rot, biegung(name, g.grad)).haupt.r);
      kippt = (1 - flach) * Math.max(0, 2 * Math.abs(m[3]) + 2 * Math.abs(m[5]) - SOHLE);
    }
    if (g.daneben > (zu[name]?.[0] ?? 0.8)) zu[name] = [g.daneben, t];
    return [...g.rot, g.grad];
  }), 0.5);
  if (process.env.PRUEFEN) for (const [name, [d, t]] of Object.entries(zu)) console.log(`  ${name} zu kurz: ${d.toFixed(1)} Pixel bei ${t}`);
  const bilder = (keys, f) => ({ keys: keys.map(({ t, w, ...k }) => ({ t, ...f(w), ...k })) }), grad = (w) => ({ rot: w.slice(0, 3).map((v) => rund(v, 1)) });
  const glieder = ["right_arm", "left_arm", "right_leg", "left_leg"];
  return {
    tracks: { head: { base: "current", ...bilder(fertig.head, grad) }, ...Object.fromEntries(glieder.map((n) => [n, bilder(fertig[n], (w) => ({ ...grad(w), ...(w[3] > 0.5 ? { bend: rund(Math.min(130, w[3]), 1) } : {}) }))])) },
    waist: bilder(fertig.waist, grad), body: bilder(fertig.body, (w) => ({ pos: w.slice(0, 3).map((v) => rund(v / 4)), rot: w.slice(3).map((v) => rund(v, 1)) })),
  };
}
/** Lage des Unterarms in der Brust, wenn die Hand bei `hand` ist – um Dinge in ihr auszurichten. */
export const armlage = (name, hand, hin) => { const g = greife(name, hand, hin); return glied(name, g.rot, biegung(name, g.grad)).haupt; };
/** Punkt der Welt [x, Höhe, z] im Raum der Brust, wenn die ungedrehte Hüfte bei [x, Höhe, z] ist. */
export const inBrust = (ziel, hueft, dreher) => { const b = taille(dreher).haupt; return dreh(quer(b.r), minus([ziel[0] - hueft[0], 12 - ziel[1] + hueft[1], ziel[2] - hueft[2]], b.p)); };
/** Winkel einer Requisite, die in der Brust wie `rot` stehen soll, solange der Unterarm so liegt wie `lage`. */
export const inHand = (lage, rot) => winkelAus(mal(quer(lage.r), winkel(rot))).map((v) => rund(v, 2));
/** Hand so, dass der Punkt `an` (im Raum des Unterarms, etwa die Spitze einer Requisite) auf `ziel` (im Raum der Brust) liegt. */
export const halte = (name, ziel, an, hin) => { let hand = [...ziel]; for (let i = 0; i < 60; i++) hand = plus(hand, minus(ziel, punkt(armlage(name, hand, hin), an)).map((v) => v * 0.5)); return hand.map((v) => rund(v)); };

// ------------------------------------------------------------------ Zeiten

const HOLT = 0.17, VORN = 0.25, SCHLAG = 0.62, TAKT = 0.25, ANLAUF = 1.62, KNIE = 1.98, STEHT = 2.4, HOCH = 3.2, LANDET = 3.62, DAUER = 4.6;

// ------------------------------------------------------------------ Gitarre

const FARBEN = { k: "#2a0a0e", d: "#5c0f16", r: "#9c1a22", e: "#c42f26", o: "#e2632a", y: "#f3a23c", g: "#ffcf6b", w: "#f3ead9", v: "#d9ccb4", s: "#1b1c22" };
/** Korpus von vorn, ein Zeichen = ein Bildpunkt; die Umrisse werden zu Würfeln. */
const KORPUS = [
  "...kkkk....kkk..",
  "..kdrrdkkkkdrrk.",
  ".kdreeerrrreerdk",
  "kdreoyyoeewwedk.",
  "kreoyggyoowwwk..",
  "kreoygggyyowwk..",
  "kreoyggyyowwwk..",
  "kdreoyyyowwwwdk.",
  ".kdreooewwwwwrdk",
  "..kdrrdkkkvwvdk.",
  "...kkkk...kkkk..",
];
const PX = 0.56, OX = (-16 * PX) / 2, OY = (-11 * PX) / 2;
const umriss = KORPUS.flatMap((z, y) => [...z.matchAll(/[^.]+/g)].map((m) => [OX + m.index * PX, OY + y * PX, -0.6, m[0].length * PX, PX + 0.01, 1.2].map((v) => Math.round(v * 1000) / 1000)));
const textures = {
  leer: bild({ a: "#2a0a0e" }, ["."], { fit: true }),
  korpus: bild(FARBEN, KORPUS, { fit: true }),
  ruecken: bild(FARBEN, KORPUS.map((z) => [...z].reverse().join("").replace(/[wv]/g, "e")), { fit: true }),
  hals: bild({ a: "#3a231b", b: "#472c21", c: "#2f1b15", m: "#c9ced8", w: "#f3ead9" }, ["abmacbmabamcabmbacmab", "bcmabwmcbamwbcmawbmca", "abmcabmabcmabamcbamba"], { fit: true }),
  holz: bild({ a: "#d8ab72", b: "#c9985c", c: "#e4bd88", d: "#b98650" }, ["abcadbacbdab"], { fit: true }),
  gurt: bild({ a: "#23252c", b: "#2e313a", r: "#a51f28", w: "#e9e1d2" }, ["ara", "bwb", "ara", "brb"], { texel: 0.6 }),
};
const NUR = (...da) => Object.fromEntries(["front", "back", "left", "right", "top", "bottom"].filter((s) => !da.includes(s)).map((s) => [s, "leer"]));
const GITARRE = [
  teil("#4a0d13", umriss),
  teil("#c42f26", [[OX, OY, -0.66, 16 * PX, 11 * PX, 1.32]], { texture: { ...NUR(), front: "korpus", back: "ruecken" } }),
  // Tonabnehmer, Steg, Knöpfe, Vibratohebel
  teil("#17181d", [um(-0.2, 0, -0.75, 0.75, 1.8, 0.4), um(1.7, 0, -0.75, 0.75, 1.8, 0.4)]), teil("#c9ced8", [um(-0.2, 0, -0.95, 0.3, 1.5, 0.08), um(1.7, 0, -0.95, 0.3, 1.5, 0.08), um(-1.9, 0, -0.78, 0.7, 2, 0.44), um(-1.2, 2.1, -0.82, 0.55, 0.55, 0.4), um(0, 2.3, -0.82, 0.55, 0.55, 0.4)]),
  teil("#eef1f6", [um(1.1, 0, 0, 2.6, 0.18, 0.18)], { at: [-1.9, 0.9, -1.05], rot: [0, 0, 22] }),
  // Hals mit Griffbrett, Kopfplatte, Wirbel
  teil("#d8ab72", [um(8.2, 0, -0.1, 10.4, 1.15, 0.8)], { texture: "holz" }), teil("#3a231b", [um(8, 0, -0.62, 10.8, 1.3, 0.3)], { texture: { all: "leer", front: "hals", top: "leer", bottom: "leer" } }), teil("#3a231b", [um(8, 0, -0.6, 10.78, 1.28, 0.26)]),
  teil("#7a1620", [um(14.6, -0.25, -0.05, 2.9, 1.9, 0.7), um(15.9, -0.8, -0.05, 1.1, 1.3, 0.68)]), teil("#f3ead9", [um(13.3, 0, -0.45, 0.3, 1.4, 0.7)]),
  teil("#c9ced8", [um(14, -1.5, -0.05, 0.4, 0.7, 0.4), um(14.8, -1.5, -0.05, 0.4, 0.7, 0.4), um(15.6, -1.75, -0.05, 0.4, 0.7, 0.4)]),
  teil("#eef1f6", [-0.4, 0, 0.4].map((y) => um(5.9, y, -0.92, 15.4, 0.07, 0.05))),
];
const GURT = [
  teil("#23252c", [um(0, 0, 0, 1.5, 7.4, 0.3)], { at: [3.4, 2.7, -2.25], rot: [0, 0, 14], texture: "gurt" }),
  teil("#23252c", [um(4.3 - 0.2, -0.16, 0, 1.5, 0.3, 4.9)], { texture: "gurt" }),
  teil("#23252c", [um(0, 0, 0, 1.5, 12.6, 0.3)], { at: [0.2, 4.7, 2.25], rot: [0, 0, 40], texture: "gurt" }),
];
const G_AT = [-1.8, 6.9, -4], G_ROT = [-6, 15, -25], G = winkel(G_ROT);
/** Punkt an der Gitarre im Raum der Brust. */
const an = (x, y, z) => dreh(G, [x, y, z]).map((v, i) => v + G_AT[i]);

// ------------------------------------------------------------------ Hände

/** Linke Hand umfasst den Hals bei x (4 = am Korpus, 12 = am Sattel); rechte schlägt quer zu den Saiten (y −: oben). */
const griff = (x) => an(x, 0.5, 0.5), saite = (y, x = -0.3) => an(x, y, -2);
const RUHE_R = [-6.1, 10.7, -1], RUHE_L = [6.1, 10.7, -1];
/** Achtel auf und ab ab t0. */
const riff = [0, 1, 2, 3].flatMap((n) => [[SCHLAG + n * TAKT, ...saite(0.9), "sine"], [SCHLAG + (n + 0.5) * TAKT, ...saite(-2), "in"]]);
const TREMOLO = [KNIE + 0.12, HOCH - 0.1], tremolo = (t) => { const f = Math.min(1, (t - TREMOLO[0]) * 8, (TREMOLO[1] - t) * 8); return f <= 0 ? [0, 0, 0] : dreh(G, [0, 1.3 * f * Math.sin((t - TREMOLO[0]) * Math.PI * 2 * 5.2), 0]); };
/** Am Boden müssen die Beine genau sein, in der Luft nicht. */
const STEHEN = (t) => ((t > ANLAUF + 0.06 && t < KNIE - 0.03) || (t > HOCH + 0.04 && t < LANDET - 0.05) ? 0.6 : 1.6);

const guitar_solo = {
  id: "guitar_solo", names: { en_us: "Guitar solo", de_de: "Gitarrensolo" }, duration: DAUER, icon: 2.55,
  textures,
  ...bewege({
    dauer: DAUER,
    ort: [
      [0, 0, 0], [0.14, 0.4, 0], [0.3, 0, 0], [0.48, 0, 0.4], [SCHLAG, 0, 0], [0.75, 0.5, 1], [0.87, -0.5, 2], [1, -0.5, 4], [1.12, 0.4, 5], [1.25, 0.4, 6], [1.37, -0.4, 7],
      [ANLAUF, 0, 8.4, "in"], [1.82, 0, 4.5, "linear"], [KNIE, 0, 1.5, "out"], [STEHT, 0, -4.6], [HOCH - 0.1, 0, -4.8], [HOCH, 0, -4.4, "in"], [3.42, 0, -2, "linear"], [LANDET, 0, 0],
    ],
    rumpf: [
      [0, 0, 0, 0], [0.14, 4, 26, 2], [0.3, 0, -16, 0], [0.48, -6, -10, 0], [SCHLAG, 8, 6, 0], [0.75, -2, 8, 0], [0.87, 7, 8, 0], [1, -2, 6, 0], [1.12, 8, 6, 0], [1.25, -2, 4, 0], [1.37, 8, 6, 0],
      [ANLAUF, 14, -6, 0, "in"], [1.82, -10, 0, 0, "linear"], [KNIE, -8, 0, 0, "out"], [STEHT, -14, 14, 0], [2.62, -14, 14, 2], [2.84, -19, 10, 4], [HOCH - 0.1, -18, 8, 2], [HOCH, 4, 0, 0, "in"], [3.42, -10, 6, 0, "linear"], [LANDET, 12, 0, 0, "out"],
      [3.86, -9, -12, -2], [4.2, -8, -12, -2], [4.5, 0, 0, 0],
    ],
    hoehe: [
      [0, 12], [0.14, 10.8], [0.3, 11.6], [0.48, 11.5], [SCHLAG, 9.4], [0.75, 10.8], [0.87, 9.4], [1, 11], [1.12, 9.4], [1.25, 11], [1.37, 9.4],
      [ANLAUF, 8, "in"], [1.8, 13.6, "fall"], [KNIE, 9], [2.1, 8.2], [STEHT, 8.6], [HOCH - 0.1, 8.6], [HOCH, 8.1, "in"], [3.42, 17, "fall"], [LANDET, 10.4], [3.72, 8.4], [3.92, 11.1], [4.2, 11.1], [4.5, 12],
    ],
    taille: [
      [0, 0, 0, 0], [0.16, 4, 20, 0], [0.32, -2, -18, 0], [0.5, -8, -14, -4], [SCHLAG, 16, 8, 2], [0.75, 0, 0, 0], [0.87, 14, 4, -3], [1, 0, 0, 0], [1.12, 16, -4, 3], [1.25, 0, 0, 0], [1.37, 16, 4, -3],
      [ANLAUF, 18, 0, 0], [1.82, -10, 0, 0], [KNIE, 6, 0, 0], [STEHT, -18, 10, 6], [2.62, -20, 12, 3], [2.84, -32, 8, -6], [HOCH - 0.1, -30, 4, -2], [HOCH + 0.04, 14, 0, 0], [3.42, -22, -10, 0], [LANDET + 0.05, 26, 8, 0], [3.9, -14, -10, -4], [4.2, -13, -10, -4], [4.5, 0, 0, 0],
    ],
    kopf: [
      [0, 0, 0, 0], [0.16, 8, -26, 0], [0.34, 4, 14, 0], [0.5, -12, 0, 0], [0.66, 24, 0, 0], [0.79, -10, -4, 0], [0.91, 26, 0, 0], [1.04, -10, 4, 0], [1.16, 26, 0, 0], [1.29, -10, -4, 0], [1.41, 26, 0, 0],
      [ANLAUF, -16, 0, 0], [1.86, -8, 0, 0], [KNIE + 0.04, 14, 0, 0], [STEHT + 0.05, 8, 14, 8], [2.62, 4, 16, 8], [2.88, -14, 0, -10], [HOCH - 0.06, -12, 6, -4], [HOCH + 0.06, 14, 0, 0], [3.46, -16, 0, 0], [LANDET + 0.08, 28, 0, 0], [3.96, -14, 10, 4], [4.2, -13, 10, 4], [4.5, 0, 0, 0],
    ],
    rh: [
      [0, ...RUHE_R], [0.14, -7.6, 8, 3.4, "in"], [VORN, -8.4, 7, -4.6, "linear"], [0.34, -10, 1, -6, "linear"], [0.46, -7.6, -6.2, -1.6, "in"], [SCHLAG - 0.06, -8, 0, -7.6, "linear"], ...riff, [ANLAUF, -7.6, 8.6, -3.6], [1.84, -9.4, 5, -4], [KNIE + 0.06, ...saite(-0.6)], [HOCH - 0.06, ...saite(-0.6), "in"],
      [3.32, -10.4, 1, -6, "linear"], [3.46, -7.6, -6.2, -1.4, "in"], [LANDET - 0.06, -8, 0, -7.6, "linear"], [LANDET, ...saite(1), "out"], [3.76, -9, 7, -5.4], [3.88, -10.4, 1, -5], [4, -8, -6.2, -0.8], [4.24, -8, -6.2, -0.8], [4.38, -9.4, 5, -4], [4.56, ...RUHE_R],
    ],
    lh: [
      [0, ...RUHE_L], [0.14, 7.6, 6, -4], [0.34, ...griff(11.6)], [0.85, ...griff(11.6)], [0.95, ...griff(9.6)], [1.1, ...griff(9.6)], [1.2, ...griff(10.8)], [1.35, ...griff(10.8)], [1.48, ...griff(8.6)], [KNIE, ...griff(8.6)],
      [2.18, ...griff(5.6)], [2.4, ...griff(8.6)], [2.56, ...griff(5.6)], [2.72, ...griff(7.6)], [2.9, ...griff(4.8)], [HOCH - 0.04, ...griff(5.2)], [3.44, ...griff(11.6)], [4.24, ...griff(11.6)], [4.5, ...RUHE_L],
    ],
    rhin: [[0, -0.2, 0, 1], [0.3, -0.7, 0.6, 0.5], [4.3, -0.7, 0.6, 0.5], [4.5, -0.2, 0, 1]], lhin: [[0, 0.2, 0, 1], [0.3, 0.5, 1, 0.3], [4.25, 0.5, 1, 0.3], [4.5, 0.2, 0, 1]],
    fr: [
      [0, -1.9, 0, 0], [0.2, -1.9, 0, 0], [0.28, -3.2, 1.6, 0.3], [0.36, -4.5, 0, 0.6], [0.87, -4.5, 0, 0.6], [0.98, -4.6, 1.8, 3.4], [1.1, -4.6, 0, 6], [ANLAUF + 0.05, -4.6, 0, 6],
      [1.82, -4.4, 6.4, 9, "in"], [KNIE, -4.3, 0.7, 7.4, "out"], [STEHT, -4.3, 0.7, 0.6], [HOCH, -4.3, 0.7, 0.6], [3.42, -4.6, 8, 3], [LANDET - 0.02, -5.1, 0, 0.8], [4.2, -5.1, 0, 0.8], [4.32, -3.4, 1.2, 0.4], [4.46, -1.9, 0, 0],
    ],
    fl: [
      [0, 1.9, 0, 0], [0.24, 1.9, 0, 0], [0.33, 3.2, 1.6, -0.6], [0.42, 4.5, 0, -1.2], [1.12, 4.5, 0, -1.2], [1.23, 4.6, 1.8, 2], [1.35, 4.6, 0, 5], [ANLAUF + 0.05, 4.6, 0, 5],
      [1.82, 4.4, 6.4, 9, "in"], [KNIE, 4.3, 0.7, 7.4, "out"], [STEHT, 4.3, 0.7, 0.6], [HOCH, 4.3, 0.7, 0.6], [3.42, 4.6, 9, 3], [LANDET - 0.02, 5.1, 0, -1.2], [4.14, 5.1, 0, -1.2], [4.26, 3.4, 1.2, -0.6], [4.4, 1.9, 0, 0],
    ],
    dazu: { rh: tremolo },
    wichtig: { right_leg: STEHEN, left_leg: STEHEN },
  }),
  props: [
    { on: "body", to: HOLT, at: [1.5, 6.5, 3.4], rot: [0, 180, 62], parts: GITARRE },
    { on: "body", from: HOLT, to: VORN, at: [-7, 8, -1], rot: [0, 70, -50], parts: GITARRE },
    { on: "body", from: VORN, to: 4.5, at: G_AT, rot: G_ROT, parts: GITARRE },
    { on: "body", to: 4.5, parts: GURT },
  ],
  particles: [
    { kind: "note", from: SCHLAG, to: 1.6, at: [7, 2, -6], rate: 6, spread: 5 }, { kind: "note", from: STEHT, to: HOCH, at: [5, 0, -7], rate: 12, spread: 7 },
    { kind: "spark", from: KNIE, to: STEHT - 0.06, half: "lower", at: [-4, 19, -1], rate: 40, spread: 3 }, { kind: "spark", from: KNIE, to: STEHT - 0.06, half: "lower", at: [4, 19, -1], rate: 40, spread: 3 },
    { kind: "spark", from: LANDET, to: LANDET + 0.16, half: "lower", at: [0, 22, 0], rate: 40, spread: 12 }, { kind: "spark", from: 4.42, to: 4.52, at: [1, 6, -5], rate: 40, spread: 10 },
  ],
  sounds: [{ t: HOLT, sound: "whoosh" }, { t: SCHLAG, sound: "guitar" }, { t: 1.37, sound: "guitar" }, { t: KNIE, sound: "step" }, { t: 2.15, sound: "guitar" }, { t: HOCH, sound: "whoosh" }, { t: LANDET, sound: "guitar" }, { t: LANDET + 0.01, sound: "boom" }],
};

export default [guitar_solo];
