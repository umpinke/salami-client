/**
 * Ellbogen, Knie und Taille: rechnet wie `scripts/emotes/gelenk.mjs` (dort steht, was was ist), ohne three. Alles hier zählt
 * wie im Katalog in Bildpunkten mit y nach unten und dem Gesicht nach −z; für die Szene dreht `puppe.ts` um.
 */
import type { Beugung, Koerperteil, Vektor } from "../../../bruecke/dienste";

export type Glied = Exclude<Koerperteil, "head" | "body">;
/** zeilenweise */
export type Matrix = [number, number, number, number, number, number, number, number, number];
/** Punkt → r · Punkt + p */
export interface Lage {
  r: Matrix;
  p: Vektor;
}
/** Zwei gegenüberliegende Ecken */
export type Wuerfel = readonly [x0: number, y0: number, z0: number, x1: number, y1: number, z1: number];
/** Drehachse mal Winkel in x und z; nur so lassen sich zwei Beugungen mischen. */
export type Beugevektor = [x: number, z: number];

const GRAD = Math.PI / 180;
const HOECHSTENS = 130;
const TAILLE: Vektor = [0, 8, 0];
/** So viele Ringe der Brust teilen sich die Drehung um die Hochachse. */
const SCHEIBEN = 4;

/** Knickhöhe, natürliche Biegerichtung (z) und wo die Körpermitte liegt (x) */
const GLIEDER: Record<Glied, { knick: number; nach: number; innen: number }> = {
  right_arm: { knick: 4, nach: -1, innen: 1 },
  left_arm: { knick: 4, nach: -1, innen: -1 },
  right_leg: { knick: 6, nach: 1, innen: 1 },
  left_leg: { knick: 6, nach: 1, innen: -1 },
};

// ---------------------------------------------------------------- Drehungen

const EINS: Matrix = [1, 0, 0, 0, 1, 0, 0, 0, 1];
export const dreh = (m: Matrix, [x, y, z]: Vektor): Vektor => [m[0] * x + m[1] * y + m[2] * z, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z];
export const um = (m: Matrix): Matrix => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
export function mal(a: Matrix, b: Matrix): Matrix {
  const [x, y, z] = [dreh(a, [b[0], b[3], b[6]]), dreh(a, [b[1], b[4], b[7]]), dreh(a, [b[2], b[5], b[8]])];
  return [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]];
}
const plus = (a: Vektor, b: Vektor): Vektor => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const punkt = (l: Lage, v: Vektor): Vektor => plus(dreh(l.r, v), l.p);

/** Drehung wie im Spiel: erst x, dann y, dann z (Grad) */
export function winkel([x, y, z]: Vektor): Matrix {
  const [sa, ca, sb, cb, sc, cc] = [Math.sin(x * GRAD), Math.cos(x * GRAD), Math.sin(y * GRAD), Math.cos(y * GRAD), Math.sin(z * GRAD), Math.cos(z * GRAD)];
  return [cc * cb, cc * sb * sa - sc * ca, cc * sb * ca + sc * sa, sc * cb, sc * sb * sa + cc * ca, sc * sb * ca - cc * sa, -sb, cb * sa, cb * ca];
}

/** Drehung um eine Achse der Länge 1 */
function achse([x, y, z]: Vektor, grad: number): Matrix {
  const [s, c] = [Math.sin(grad * GRAD), Math.cos(grad * GRAD)];
  const k = 1 - c;
  return [c + x * x * k, x * y * k - z * s, x * z * k + y * s, y * x * k + z * s, c + y * y * k, y * z * k - x * s, z * x * k - y * s, z * y * k + x * s, c + z * z * k];
}

function umPunkt(r: Matrix, e: Vektor): Lage {
  const [x, y, z] = dreh(r, e);
  return { r, p: [e[0] - x, e[1] - y, e[2] - z] };
}

// ---------------------------------------------------------------- Beugen

export function beugevektor(teil: Glied, beugung: Beugung = 0): Beugevektor {
  const [grad, richtung] = typeof beugung === "number" ? [beugung, 0] : beugung;
  const { nach, innen } = GLIEDER[teil];
  return [grad * Math.cos(richtung * GRAD) * nach, -grad * Math.sin(richtung * GRAD) * innen];
}

/** Seitenfläche einer Hälfte: links und rechts am Knick, rechts und links am Ende, von außen gesehen */
export interface Seitenstueck {
  seite: "front" | "right" | "back" | "left";
  haelfte: "main" | "other";
  ecken: [Vektor, Vektor, Vektor, Vektor];
  /** Bildpunkte ab der Oberkante, am Knick und am Ende */
  v: [number, number];
}

/** Ein geknicktes Körperteil */
export interface Knick {
  /** Bewegt Unterarm, Unterschenkel oder Brust und alles, was daran hängt; gilt vor der eigenen Lage des Körperteils. */
  haupt: Lage;
  /** Die andere Hälfte, von der ersten aus gesehen */
  neben: Lage;
  /** Hängt der Boden des Würfels an der ersten Hälfte (Hand, Fuß) oder der Deckel (Brust)? */
  ende: "unten" | "oben";
  /** Seitenflächen eines Würfels, auch der größeren zweiten Lage. Zahl und Reihenfolge sind immer gleich. */
  netz(w: Wuerfel): Seitenstueck[];
}

/** `koerper`: Würfel der Haut; die Mitte des Arms ist bei schmalen Armen woanders. */
export function beugen(teil: Glied, [a, c]: Beugevektor, koerper: Wuerfel): Knick {
  const e: Vektor = [(koerper[0] + koerper[3]) / 2, GLIEDER[teil].knick, (koerper[2] + koerper[5]) / 2];
  const grad = Math.hypot(a, c);
  const q = grad < 1e-4 ? EINS : achse([a / grad, 0, c / grad], Math.min(HOECHSTENS, grad));
  const neben = umPunkt(um(q), e);
  return { haupt: umPunkt(q, e), neben, ende: "unten", netz: (w) => gliednetz(w, e, neben) };
}

/** Dreht die Brust gegen die Hüfte. */
export function taille(rot: Vektor): Knick {
  const r = winkel(rot);
  const neben = umPunkt(um(r), TAILLE);
  return { haupt: umPunkt(r, TAILLE), neben, ende: "oben", netz: (w) => rumpfnetz(w, r, neben) };
}

// ---------------------------------------------------------------- Flächen

type Kante = [x: number, z: number];
const seiten = ([x0, , z0, x1, , z1]: Wuerfel): [Seitenstueck["seite"], links: Kante, rechts: Kante][] => [
  ["front", [x0, z0], [x1, z0]],
  ["right", [x0, z1], [x0, z0]],
  ["back", [x1, z1], [x0, z1]],
  ["left", [x1, z0], [x1, z1]],
];

/** Wie weit der Knick an einer Kante unter dem Knickpunkt `e` liegt; `q`: Drehung der anderen Hälfte */
function knickhoehe(q: Matrix, e: Vektor): (k: Kante) => number {
  const [x, y, z] = plus([0, 1, 0], dreh(q, [0, 1, 0]));
  return (k) => -(x * (k[0] - e[0]) + z * (k[1] - e[2])) / y;
}

function gliednetz(w: Wuerfel, e: Vektor, neben: Lage): Seitenstueck[] {
  const hoch = knickhoehe(neben.r, e);
  const [oben, unten] = [w[1], w[4]];
  return seiten(w).flatMap(([seite, a, b]): Seitenstueck[] => {
    const [ka, kb] = [a, b].map((k): Vektor => [k[0], e[1] + hoch(k), k[1]]) as [Vektor, Vektor];
    return [
      { seite, haelfte: "main", ecken: [ka, kb, [b[0], unten, b[1]], [a[0], unten, a[1]]], v: [e[1] - oben, unten - oben] },
      { seite, haelfte: "other", ecken: [ka, kb, punkt(neben, [b[0], oben, b[1]]), punkt(neben, [a[0], oben, a[1]])], v: [e[1] - oben, 0] },
    ];
  });
}

/** Trennt die Drehung um die Hochachse vom Kippen: `r` = Kippen · Drehen */
function zerlegen(r: Matrix): { kippen: Matrix; hoch: number } {
  const hoch = (2 * Math.atan2(r[2] - r[6], 1 + r[0] + r[4] + r[8])) / GRAD;
  return { kippen: mal(r, achse([0, 1, 0], -hoch)), hoch };
}

function rumpfnetz(w: Wuerfel, r: Matrix, neben: Lage): Seitenstueck[] {
  const { kippen, hoch } = zerlegen(r);
  const tiefe = knickhoehe(um(kippen), TAILLE);
  const [oben, unten] = [w[1], w[4]];
  const lang = TAILLE[1] - oben;
  const drehungen = Array.from({ length: SCHEIBEN + 1 }, (_, k) => umPunkt(achse([0, 1, 0], (-hoch * k) / SCHEIBEN), TAILLE));
  return seiten(w).flatMap(([seite, a, b]) => {
    const ringe = drehungen.map((d, k) => [a, b].map((x) => punkt(d, [x[0], oben + ((lang + tiefe(x)) * k) / SCHEIBEN, x[1]])) as [Vektor, Vektor]);
    return ringe.map(([links, rechts], k): Seitenstueck => {
      const naechster = ringe[k + 1];
      if (naechster) return { seite, haelfte: "main", ecken: [links, rechts, naechster[1], naechster[0]], v: [(lang * k) / SCHEIBEN, (lang * (k + 1)) / SCHEIBEN] };
      return { seite, haelfte: "other", ecken: [links, rechts, punkt(neben, [b[0], unten, b[1]]), punkt(neben, [a[0], unten, a[1]])], v: [lang, unten - oben] };
    });
  });
}
