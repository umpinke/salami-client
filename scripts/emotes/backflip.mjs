/** Rückwärtssalto: Arme holen Schwung, tief in die Knie, Absprung aus den Zehen, eng gehockt herum, weiche Landung mit Nachfedern, Arme hoch wie beim Turnen. */
import { biegung, dann, dreh, glied, greife, lage, mal, punkt, taille, um, winkel } from "./gelenk.mjs";
import { figur } from "./werkzeug.mjs";

const DAUER = 2.7, AB = 0.66, AUF = 1.34;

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

/** Am Boden: [Zeit, Kniebeuge in Grad, Hüfte z, Neigung]. Die Beine strecken sich erst im Abheben ganz, sonst stockt der Schwerpunkt vor dem Sprung. */
const STAND = [
  [0, 0, 0, 0], [0.2, 0, -0.3, -3], [0.47, 108, 2, 16, "in"], [AB, 36, 1.7, -6],
  [AUF, 24, 1, 14, "out"], [1.46, 108, 2.5, 19], [1.54, 104, 2.4, 18], [1.8, 5, 0, -5], [2.02, 34, 0.3, 1], [2.19, 10, 0, 0], [2.31, 12, 0, 0, "out"], [2.39, 28, 0.2, 1], [2.58, 0, 0, 0],
];
const FUSS = [[0, 0], [AB, 0], [AUF, 1.8], [2.19, 1.8, "linear"], [2.31, 0]];
/** Kleiner Hüpfer am Schluss: damit kommen die Füße zusammen, ohne zu rutschen. */
const HUPF = [[2.19, 0, "hoch"], [2.25, 1.6, "fall"], [2.31, 0]];

/** Bein auf dem Fußpunkt, dazu die Höhe der Hüfte über dem Stand: sie folgt aus der Kniebeuge. */
function steht(teil, s, t) {
  const [beuge, z, rx] = lies(STAND, t), [fx] = lies(FUSS, t), ganz = winkel([rx, 0, 0]), lang = 12 * Math.cos((beuge * Math.PI) / 360);
  const runter = Math.sqrt(lang * lang - fx * fx - z * z);
  const v = dreh(um(ganz), [s * fx, runter, -z]), da = greife(teil, [s * 1.9 + v[0], v[1] + 12, v[2]], [s * 0.2, 0, -1]);
  // die Sohle steht schräg, wenn der Unterschenkel kippt: so weit kommt die Hüfte hoch, dass keine Ecke im Boden steckt
  const quer = mal(ganz, glied(teil, da.rot, biegung(teil, da.grad)).haupt.r);
  return { bein: [...da.rot, da.grad], hoch: runter - 12 + 2 * Math.abs(quer[3]) + 2 * Math.abs(quer[5]) + lies(HUPF, t)[0], z, rx };
}

const HOCH = 19;
/** So eng ist die Hocke: 0 gestreckt, 1 Knie an der Brust. */
const eng = (t) => lies([[AB + 0.09, 0], [AB + 0.25, 1], [1.07, 1], [1.27, 0]], t)[0];
/** Drehung im Flug: je enger, desto schneller. */
const FLUG = [];
{
  const weg = [0], SCHRITT = (AUF - AB) / 200;
  for (let i = 0; i < 200; i++) weg.push(weg[i] + 1 + 1.9 * eng(AB + (i + 0.5) * SCHRITT));
  weg.forEach((w, i) => FLUG.push([AB + i * SCHRITT, -6 - (340 * w) / weg[200], "linear"]));
}
const VON = steht("right_leg", -1, AB), BIS = steht("right_leg", -1, AUF);

/** Beine im Flug: [Zeit, Drehung x, y, z, Knie], rechts gerechnet; das linke zieht eine Spur früher. */
const HOCKE = [[AB, ...VON.bein], [AB + 0.07, 8, 4, 2, 6], [0.9, -112, 10, 9, 120], [1.07, -116, 10, 9, 122], [1.2, -76, 6, 4, 62], [1.28, -46, 8, 4, 36], [AUF, ...BIS.bein]];
function bein(teil, s, t) {
  if (t <= AB || t >= AUF) return steht(teil, s, t).bein;
  const [x, y, z, knie] = lies(HOCKE, t);
  return [x + 5 * s * eng(t), -s * y, -s * z, knie];
}

const zeiten = Array.from({ length: Math.round(DAUER * 120) + 1 }, (_, i) => i / 120);
const spur = (fn) => zeiten.map((t) => [t, ...fn(t), "linear"]);
const [rb, lb] = [["right_leg", -1], ["left_leg", 1]].map(([teil, s]) => spur((t) => bein(teil, s, t)));

const BRUST = [48, 0, 0], ARME = { 1: ["right_arm", "right_leg"], [-1]: ["left_arm", "left_leg"] };
/** Hand im Raum der Brust bei dieser Armhaltung. */
const hand = (teil, rot, grad) => punkt(glied(teil, rot, biegung(teil, grad)).haupt, [teil === "right_arm" ? -1 : 1, 9, 0]);
/** Dieselbe Drehung mit den Winkeln, die am nächsten an den vorigen liegen. */
function nah(vor, rot) {
  const fern = (r) => Math.max(...r.map((w, i) => Math.abs(w - vor[i]))), [x, y, z] = rot;
  return [[x, y, z], [x + 180, 180 - y, z + 180]].map((r) => r.map((w, i) => w + 360 * Math.round((vor[i] - w) / 360))).sort((p, q) => fern(p) - fern(q))[0];
}
/** Arme im Flug als Weg der Hand: von oben außen herum nach vorn, außen an die Schienbeine, wieder nach vorn. → [[t, x, y, z, Beuge]] */
const flugarm = (s) => {
  const [arm, bein] = ARME[s], [x, y, z, knie] = lies(HOCKE, 1), { haupt } = glied(bein, [x - 5 * s, s * y, s * z], biegung(bein, knie)), b = taille(BRUST).haupt;
  const griff = dreh(um(b.r), punkt(haupt, [-5.2 * s, 7.5, -0.5]).map((v, i) => v - b.p[i]));
  const wege = [[0.76, ...hand(arm, [-174, 0, s * -10], 10)], [0.83, -s * 10.5, -2, -5], [0.9, ...griff], [1.07, ...griff], [1.2, ...hand(arm, [-90, s * 34, 0], 30)]], raus = [];
  let vor = [-174, 0, s * -10];
  for (let t = 0.76; t < 1.205; t += 1 / 60) {
    const { rot, grad } = greife(arm, lies(wege, t), [-s, 0.6, 0.3]);
    raus.push([t, ...(vor = nah(vor, rot)), grad]);
  }
  return raus;
};
/** Schlüssel nach dem Flug in der Schreibweise, in der er endet. */
const weiter = ([, ...vor], keys) => { let da = vor.slice(0, 3); return keys.map(([t, ...rot]) => [t, ...(da = nah(da, rot))]); };
const FLUGARM = { 1: flugarm(1), [-1]: flugarm(-1) };
/** Der linke Arm (s = -1) kommt in der Siegerpose später an und schwingt über; im Nachfedern pumpen beide einmal. */
const arm = (s) => {
  const v = s < 0 ? 0.07 : 0;
  return [
    [0, 0, 0, s * 5], [0.18, -74, s * 8, s * 4], [0.42, 62, 0, s * 14], [0.7, -170, 0, s * -8], ...FLUGARM[s].map(([t, x, y, z]) => [t, x, y, z, "linear"]),
    ...weiter(FLUGARM[s].at(-1), [[AUF, -84, s * 40, 0], [1.48, -28, s * 20, s * 16], [1.56, -24, s * 18, s * 18], [1.8 + v, -176, 0, s * -46], [1.91 + v, -168, 0, s * -36], [2.02 + v / 2, -146, 0, s * -44], [2.14 + v / 2, -176, 0, s * -36], [2.24, -160, 0, s * -30], [2.42, -46, s * 30, s * 10], [2.66, 0, 0, s * 5]]),
  ];
};
const elle = (s) => {
  const v = s < 0 ? 0.07 : 0;
  return [[0, 8, 0], [0.18, 30, 0], [0.39, 28, 0], [0.62, 8, 0], [0.72, 10, 0], ...FLUGARM[s].map((k) => [k[0], k[4], 0, "linear"]), [1.5, 44, 0], [1.66 + v, 52, 0], [1.82 + v, 6, 0], [1.91 + v, 14, 0], [2.02 + v / 2, 64, 0], [2.15 + v / 2, 4, 0], [2.42, 34, 0], [2.66, 8, 0]];
};

/** Alles außer dem Rumpf selbst: Glieder, Taille und Kopf gegen die Hüfte. */
const GLIEDER = {
  dauer: DAUER, genau: { ra: 2.6, la: 2.6 }, kopfBasis: "none", boden: false,
  rb: rb.map(([t, x, y, z]) => [t, x, y, z, "linear"]), rk: rb.map((k) => [k[0], k[4], 0, "linear"]),
  lb: lb.map(([t, x, y, z]) => [t, x, y, z, "linear"]), lk: lb.map((k) => [k[0], k[4], 0, "linear"]),
  taille: [[0, 0, 0, 0], [0.2, -6, 0, 0], [0.48, 34, 0, 0], [0.71, -15, 0, 0], [0.76, -12, 0, 0], [0.88, ...BRUST], [1.05, ...BRUST], [1.24, 6, 0, 0], [AUF, 10, 0, 0], [1.48, 28, 0, 0], [1.55, 26, 0, 0], [1.8, -14, 0, 0], [2.0, -6, 0, 0], [2.2, -8, 0, 0], [2.42, 4, 0, 0], [2.64, 0, 0, 0]],
  ra: arm(1), la: arm(-1), re: elle(1), le: elle(-1),
  kopf: [[0, 0, 0, 0], [0.2, -4, 0, 0], [0.47, -34, 0, 0], [0.7, -24, 0, 0], [0.76, -26, 0, 0], [0.9, 26, 0, 0], [1.05, 0, 0, 0], [1.24, -14, 0, 0], [1.47, -30, 0, 0], [1.56, -26, 0, 0], [1.84, -10, 0, 0], [1.96, -8, 10, 3], [2.14, -4, 2, 0], [2.36, 3, 0, 0], [2.65, 0, 0, 0]],
  feder: { rumpf: false, ra: [5.5, 0.7], la: [5.5, 0.7], re: [5.5, 0.7], le: [5.5, 0.7], taille: [8, 0.7], kopf: [6, 0.6] },
};

// ------------------------------------------------------------------ Flug: der Schwerpunkt fliegt eine Wurfbahn, die Hüfte dreht sich um ihn

const { tracks: SPUREN, waist: TAILLE } = figur(GLIEDER);
/** Drehung und Beugung (als Vektor) einer fertigen Spur zur Zeit t. */
function auf(spur, name, t) {
  const n = spur.keys.findIndex((k) => k.t > t), a = spur.keys[n < 0 ? spur.keys.length - 1 : Math.max(0, n - 1)], b = n < 0 ? a : spur.keys[n];
  const f = a === b ? 0 : KURVE[a.curve ?? "sine"]((t - a.t) / (b.t - a.t)), voll = (k) => [...k.rot, ...(name ? biegung(name, k.bend ?? 0) : [])], v = voll(b);
  return voll(a).map((w, i) => w + (v[i] - w) * f);
}
/** Schwerpunkt ab der Hüfte, im Raum des Körpers: jedes Stück zählt nach seinem Inhalt. */
function schwerpunkt(t) {
  const { haupt: brust, neben: huefte } = taille(auf(TAILLE, null, t)), summe = [0, 0, 0];
  let schwer = 0;
  const nimm = (l, p, w) => { punkt(l, p).forEach((v, i) => { summe[i] += v * w; }); schwer += w; };
  nimm(brust, [0, 4, 0], 256); nimm(huefte ? dann(brust, huefte) : brust, [0, 10, 0], 128);
  nimm(dann(brust, lage(winkel(auf(SPUREN.head, null, t)))), [0, -4, 0], 512);
  for (const [name, x, oben, unten] of [["right_arm", -1, 1, 7], ["left_arm", 1, 1, 7], ["right_leg", 0, 3, 9], ["left_leg", 0, 3, 9]]) {
    const w = auf(SPUREN[name], name, t), { haupt, neben } = glied(name, w.slice(0, 3), w.slice(3)), da = name.endsWith("arm") ? dann(brust, haupt) : haupt;
    nimm(da, [x, unten, 0], 96); nimm(neben ? dann(da, neben) : da, [x, oben, 0], 96);
  }
  return [0, summe[1] / schwer - 12, summe[2] / schwer];
}
/** Schwerpunkt über dem Stand (Höhe, z), wenn die Hüfte dort steht. */
const mitte = ({ hoch, z, rx }, t) => { const m = dreh(winkel([rx, 0, 0]), schwerpunkt(t)); return [hoch - m[1], z + m[2]]; };
const AN = mitte(VON, AB), AUS = mitte(BIS, AUF);

/** Lage der Figur zur Zeit t: Höhe über dem Stand, z und Drehung um x. */
function rumpf(t) {
  if (t <= AB || t >= AUF) { const { hoch, z, rx } = steht("right_leg", -1, t); return { hoch, z, rx: t > AB ? rx - 360 : rx }; }
  const f = (t - AB) / (AUF - AB), [rx] = lies(FLUG, t), m = dreh(winkel([rx, 0, 0]), schwerpunkt(t));
  return { hoch: 4 * HOCH * f * (1 - f) + AN[0] + (AUS[0] - AN[0]) * f + m[1], z: AN[1] + (AUS[1] - AN[1]) * f - m[2], rx };
}

/** Von AB_HIER an wieder die einfache Schreibweise derselben Drehung (0 = hängt): sonst wackeln die Arme beim Ausblenden. */
const AB_HIER = 1.3;
function heim({ keys }) {
  const letzte = keys.at(-1).rot, art = [0, 1].find((k) => letzte.every((w, i) => Math.abs((((w - k * 180) % 360) + 540) % 360 - 180) < 30));
  if (!art) return { keys };
  const n = keys.findIndex((k) => k.t >= AB_HIER), anders = ([x, y, z]) => [x + 180, 180 - y, z + 180], ziel = anders(letzte).map((w) => -360 * Math.round(w / 360));
  const um = (k) => ({ ...k, rot: anders(k.rot).map((w, i) => +(w + ziel[i]).toFixed(1)) });
  return { keys: [...keys.slice(0, n), { ...keys[n], t: +(keys[n].t - 0.003).toFixed(3), curve: "hold" }, ...keys.slice(n).map(um)] };
}

const bewegung = figur({ ...GLIEDER, rumpf: spur((t) => { const { z, rx } = rumpf(t); return [0, 0, z, rx, 0, 0]; }), hoehe: spur((t) => [rumpf(t).hoch]) });
for (const arm of ["right_arm", "left_arm"]) bewegung.tracks[arm] = heim(bewegung.tracks[arm]);

const backflip = {
  id: "backflip", names: { en_us: "Backflip", de_de: "Rückwärtssalto" }, duration: DAUER, icon: 1.08,
  ...bewegung,
  particles: [
    { kind: "smoke", from: AB - 0.04, to: AB + 0.04, at: [0, 23, 0], rate: 36, spread: 5 },
    { kind: "smoke", from: AUF, to: AUF + 0.1, at: [0, 23, 0], rate: 40, spread: 6 },
  ],
  sounds: [{ t: AB, sound: "whoosh" }, { t: AUF, sound: "step" }, { t: 2.31, sound: "step" }],
};
export default [backflip];
