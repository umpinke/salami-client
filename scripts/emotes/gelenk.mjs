/**
 * Gelenke der Figur: Ellbogen, Knie und Taille. Das ist die Vorlage, nach der Spiel (`emotes/Joints.java`), Launcher
 * (`drei/gelenk.ts`) und Vorschau (`gelenk.py`) rechnen; `gelenk-pruefwerte.json` hält Ergebnisse fest, gegen die alle testen.
 *
 * Maße in Pixeln des Spielermodells: x+ links vom Spieler, y+ unten, z− vorn. Matrizen zeilenweise 3×3; eine Lage ist
 * { r, p }: Punkt → r·Punkt + p.
 *
 * Jedes biegbare Teil hat zwei Hälften. Seine Lage gilt für die HAUPTHÄLFTE – Unterarm, Unterschenkel, Brust –, damit
 * alles, was am Teil hängt (Gegenstand in der Hand, Cape am Rücken), von selbst mitgeht. Die NEBENHÄLFTE – Oberarm,
 * Oberschenkel, Hüfte – liegt mit `neben` relativ dazu.
 */
const RAD = Math.PI / 180;
export const GRENZE = 130;
/** Mitte der Taille im Rumpf. */
export const TAILLE = [0, 8, 0];

/** Würfel [x0, y0, z0, x1, y1, z1] am Gelenk, Ansatz am Körper, Knickhöhe. `b`: wohin sich das Glied von selbst biegt (z). */
export const TEILE = {
  right_arm: { wuerfel: [-3, -2, -2, 1, 10, 2], an: [-5, 2, 0], knick: 4, b: -1, innen: 1 },
  left_arm: { wuerfel: [-1, -2, -2, 3, 10, 2], an: [5, 2, 0], knick: 4, b: -1, innen: -1 },
  right_leg: { wuerfel: [-2, 0, -2, 2, 12, 2], an: [-1.9, 12, 0], knick: 6, b: 1, innen: 1 },
  left_leg: { wuerfel: [-2, 0, -2, 2, 12, 2], an: [1.9, 12, 0], knick: 6, b: 1, innen: -1 },
};
export const KOPF = [-4, -8, -4, 4, 0, 4], LEIB = [-4, 0, -2, 4, 12, 2];

// ------------------------------------------------------------------ Rechnen mit Drehungen

export const EINS = [1, 0, 0, 0, 1, 0, 0, 0, 1];
export const mal = (a, b) => [0, 1, 2].flatMap((z) => [0, 1, 2].map((s) => a[z * 3] * b[s] + a[z * 3 + 1] * b[3 + s] + a[z * 3 + 2] * b[6 + s]));
export const dreh = (m, [x, y, z]) => [m[0] * x + m[1] * y + m[2] * z, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z];
export const um = (m) => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
const plus = (a, b) => a.map((v, i) => v + b[i]);
const minus = (a, b) => a.map((v, i) => v - b[i]);

/** Drehung wie im Spiel: erst x, dann y, dann z (Grad). */
export function winkel([x, y, z]) {
  const [sa, ca, sb, cb, sc, cc] = [x, y, z].flatMap((w) => [Math.sin(w * RAD), Math.cos(w * RAD)]);
  return [cc * cb, cc * sb * sa - sc * ca, cc * sb * ca + sc * sa, sc * cb, sc * sb * sa + cc * ca, sc * sb * ca - cc * sa, -sb, cb * sa, cb * ca];
}
/** Zurück zu Winkeln in Grad. (Mit einfacher Genauigkeit, also in Java, gilt 0,999999 als senkrecht.) */
export function winkelAus(m) {
  const s = Math.max(-1, Math.min(1, -m[6]));
  if (Math.abs(s) > 1 - 1e-9) return [0, Math.asin(s) / RAD, Math.atan2(-m[1], m[4]) / RAD];
  return [Math.atan2(m[7], m[8]) / RAD, Math.asin(s) / RAD, Math.atan2(m[3], m[0]) / RAD];
}
/** Drehung um eine Achse der Länge 1. */
export function achse([x, y, z], grad) {
  const s = Math.sin(grad * RAD), c = Math.cos(grad * RAD), k = 1 - c;
  return [c + x * x * k, x * y * k - z * s, x * z * k + y * s, y * x * k + z * s, c + y * y * k, y * z * k - x * s, z * x * k - y * s, z * y * k + x * s, c + z * z * k];
}
export const lage = (r = EINS, p = [0, 0, 0]) => ({ r, p });
/** Erst b, dann a. */
export const dann = (a, b) => ({ r: mal(a.r, b.r), p: plus(dreh(a.r, b.p), a.p) });
export const punkt = (l, v) => plus(dreh(l.r, v), l.p);
/** Drehung um einen Punkt. */
export const umPunkt = (r, e) => ({ r, p: minus(e, dreh(r, e)) });

// ------------------------------------------------------------------ Biegung

/**
 * `bend` eines Schlüsselbilds (Grad oder [Grad, Richtung]) → [a, c], Drehachse mal Winkel in x und z. Zwischen
 * Schlüsselbildern werden diese beiden Zahlen gemischt, nicht Grad und Richtung. Richtung 0: wie der Körper es kann (Unterarm nach vorn,
 * Unterschenkel nach hinten), +90 zur Mitte des Körpers, −90 nach außen.
 */
export function biegung(teil, bend = 0) {
  const [grad, richtung] = Array.isArray(bend) ? bend : [bend, 0];
  const { b, innen } = TEILE[teil];
  const bx = Math.sin(richtung * RAD) * innen, bz = Math.cos(richtung * RAD) * b;
  return [grad * bz, -grad * bx];
}
export function biegeDrehung([a, c]) {
  const grad = Math.hypot(a, c);
  return grad < 1e-4 ? EINS : achse([a / grad, 0, c / grad], Math.min(GRENZE, grad));
}
/** Knickpunkt: Mitte des Würfels auf Knickhöhe. */
export function knickpunkt(teil, wuerfel = TEILE[teil].wuerfel) {
  return [(wuerfel[0] + wuerfel[3]) / 2, TEILE[teil].knick, (wuerfel[2] + wuerfel[5]) / 2];
}

/** Lage eines Glieds am Körper: `haupt` ist die Lage des Teils (Unterarm, Unterschenkel), `neben` die des Oberarms/Oberschenkels darin. */
export function glied(teil, rot, bieg = [0, 0], wuerfel) {
  const e = knickpunkt(teil, wuerfel), q = biegeDrehung(bieg);
  const haupt = dann(lage(winkel(rot), TEILE[teil].an), umPunkt(q, e));
  return { haupt, neben: umPunkt(um(q), e) };
}
/** Taille: `haupt` bewegt Brust, Kopf und Arme, `neben` ist die Hüfte im Raum der Brust. */
export function taille(rot = [0, 0, 0]) {
  const r = winkel(rot);
  return { haupt: umPunkt(r, TAILLE), neben: umPunkt(um(r), TAILLE) };
}

// ------------------------------------------------------------------ Flächen

const SEITEN = [
  // Ecken der Seitenfläche von links nach rechts, von außen gesehen (so liegt auch die Haut): [x-Index, z-Index]
  ["front", [0, 2], [3, 2]], ["right", [0, 5], [0, 2]], ["back", [3, 5], [0, 5]], ["left", [3, 2], [3, 5]],
];

/** Höhe des Knicks über der Kante (x, z). `q`: Drehung der Nebenhälfte, `n`: Winkelhalbierende. */
function halbierende(q) {
  const n = plus([0, 1, 0], dreh(q, [0, 1, 0])), l = Math.hypot(...n);
  return n.map((v) => v / l);
}
const kante = (e, n, x, z) => -(n[0] * (x - e[0]) + n[2] * (z - e[2])) / n[1];

/**
 * Seitenflächen eines gebogenen Würfels im Raum der Haupthälfte. Je Seite und Hälfte ein Viereck
 * { seite, haelfte, ecken: [links am Knick, rechts am Knick, rechts am Ende, links am Ende], v: [am Knick, am Ende] }
 * mit v = Pixel ab der Oberkante des Würfels – am Knick steht die Textur fest. Gezeichnet wird jedes Viereck in Streifen von einem
 * Bildpunkt Breite (die Ecken linear geteilt), sonst knickt das Bild an der Diagonale. Deckel und Boden liegen starr an ihren Hälften.
 * `wuerfel` darf auch die größere zweite Lage oder Rüstung sein; `e` ist immer der Knickpunkt des Körperteils.
 */
export function gliedNetz(wuerfel, e, q) {
  const w = wuerfel, qi = um(q), n = halbierende(qi), raus = [];
  const neben = umPunkt(qi, e);
  for (const [seite, l, r] of SEITEN) {
    const [a, b] = [l, r].map(([x, z]) => [w[x], w[z]]);
    const ka = kante(e, n, ...a), kb = kante(e, n, ...b);
    const knickA = [a[0], e[1] + ka, a[1]], knickB = [b[0], e[1] + kb, b[1]];
    raus.push({ seite, haelfte: "main", ecken: [knickA, knickB, [b[0], w[4], b[1]], [a[0], w[4], a[1]]], v: [e[1] - w[1], w[4] - w[1]] });
    raus.push({ seite, haelfte: "other", ecken: [knickA, knickB, punkt(neben, [b[0], w[1], b[1]]), punkt(neben, [a[0], w[1], a[1]])], v: [e[1] - w[1], 0] });
  }
  return raus;
}

/** Drehung zerlegt in Kippen · Drehen um die Hochachse. → { kipp: Matrix, hoch: Grad } */
export function zerlege(r) {
  // Rest-Drehung um y aus der Quaternion der Matrix: Verhältnis von y zu w
  const w = 1 + r[0] + r[4] + r[8], y = r[2] - r[6];
  const hoch = (2 * Math.atan2(y, w)) / RAD;
  return { kipp: mal(r, achse([0, 1, 0], -hoch)), hoch };
}
export const SCHEIBEN = 4;

/** Rumpf im Raum der Brust: die Drehung um die Hochachse verteilt sich auf SCHEIBEN Ringe der Brust, der Knick zur Hüfte sitzt an der Taille. */
export function rumpfNetz(wuerfel, rot) {
  const w = wuerfel, e = TAILLE, { kipp, hoch } = zerlege(winkel(rot)), zu = um(kipp), n = halbierende(zu), raus = [];
  const ring = (k, x, z) => punkt(umPunkt(achse([0, 1, 0], (-hoch * k) / SCHEIBEN), e), [x, w[1] + ((e[1] + kante(e, n, x, z) - w[1]) * k) / SCHEIBEN, z]);
  const neben = umPunkt(um(winkel(rot)), e);
  for (const [seite, l, r] of SEITEN) {
    const a = [w[l[0]], w[l[1]]], b = [w[r[0]], w[r[1]]], lang = e[1] - w[1];
    for (let k = 0; k < SCHEIBEN; k++) raus.push({ seite, haelfte: "main", ecken: [ring(k, ...a), ring(k, ...b), ring(k + 1, ...b), ring(k + 1, ...a)], v: [(lang * k) / SCHEIBEN, (lang * (k + 1)) / SCHEIBEN] });
    raus.push({ seite, haelfte: "other", ecken: [ring(SCHEIBEN, ...a), ring(SCHEIBEN, ...b), punkt(neben, [b[0], w[4], b[1]]), punkt(neben, [a[0], w[4], a[1]])], v: [lang, w[4] - w[1]] });
  }
  return raus;
}

// ------------------------------------------------------------------ Rückwärts: vom Ziel zur Haltung

/** Wo Hand und Fußsohle im Glied sitzen. */
export const ENDE = { right_arm: 9, left_arm: 9, right_leg: 12, left_leg: 12 };

/**
 * Winkel und Biegung, mit denen das Glied sein Ende nach `ziel` bringt (Punkt im Raum, in dem der Ansatz `an` gilt). `hin`: Richtung, in die
 * Ellbogen oder Knie zeigen. Reicht das Glied nicht, streckt es sich in die Richtung. → { rot, grad, daneben }
 */
export function greife(teil, ziel, hin) {
  const { an, knick, b } = TEILE[teil], e = knickpunkt(teil), l1 = knick, l2 = ENDE[teil] - knick;
  const weg = minus(ziel, an);
  let r = EINS, grad = 0;
  for (let i = 0; i < 6; i++) {
    const c = dreh(r, [e[0], 0, 0]), v = minus(weg, c);
    const lang = Math.max(1e-6, Math.hypot(...v));
    const kurz = Math.sqrt(l1 * l1 + l2 * l2 + 2 * l1 * l2 * Math.cos(GRENZE * RAD));
    const d = Math.min(l1 + l2 - 1e-6, Math.max(kurz, lang));
    grad = Math.acos(Math.max(-1, Math.min(1, (d * d - l1 * l1 - l2 * l2) / (2 * l1 * l2)))) / RAD;
    const psi = Math.atan2(l2 * Math.sin(grad * RAD), l1 + l2 * Math.cos(grad * RAD));
    const u = v.map((x) => x / lang), fu = hin[0] * u[0] + hin[1] * u[1] + hin[2] * u[2];
    let k = hin.map((x, j) => x - fu * u[j]);
    const kl = Math.hypot(...k);
    k = kl < 1e-4 ? [0, 0, -b] : k.map((x) => x / kl);
    // im Glied: a zeigt zum Ende, g zum Gelenk; x ist b·(g × a)
    const a = [0, Math.cos(psi), b * Math.sin(psi)], g = [0, Math.sin(psi), -b * Math.cos(psi)];
    const x = [k[1] * u[2] - k[2] * u[1], k[2] * u[0] - k[0] * u[2], k[0] * u[1] - k[1] * u[0]].map((s) => s * b);
    r = [0, 1, 2].flatMap((z) => [x[z], u[z] * a[1] + k[z] * g[1], u[z] * a[2] + k[z] * g[2]]);
  }
  const rot = winkelAus(r);
  const da = punkt(glied(teil, rot, biegung(teil, grad)).haupt, [e[0], ENDE[teil], 0]);
  return { rot, grad, daneben: Math.hypot(...minus(da, ziel)) };
}
