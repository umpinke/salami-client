/**
 * Macht aus den Würfeln eines Katalogeintrags farbige Flächen. Im Katalog zeigt y nach unten und das Gesicht nach −z,
 * bei der Figur y nach oben und das Gesicht nach +z; dazwischen liegt eine halbe Drehung um x.
 */
import { Euler, Matrix4, Quaternion, Vector3 } from "three";
import type { Flaeche, Modellteil, Textur, Vektor } from "../../../bruecke/dienste";

export type Texturen = Record<string, Textur> | undefined;

/** Vier Ecken je Fläche, drei Werte je Ecke; schon in der Lage der Figur und mit Licht. */
export interface Netz {
  stellen: number[];
  farben: number[];
  /** hat durchsichtige Bildpunkte, man sieht also die Innenseite */
  loecher: boolean;
}

const FLAECHEN: Flaeche[] = ["front", "back", "left", "right", "top", "bottom"];
const GRAD = Math.PI / 180;

/** Drehung wie im Spiel: erst um z, dann y, dann x */
export const drehung = ([x, y, z]: Vektor): Euler => new Euler(x * GRAD, y * GRAD, z * GRAD, "ZYX");
/** Dieselbe Drehung, gesehen von der Figur aus */
export const figurdrehung = ([x, y, z]: Vektor): Euler => new Euler(x * GRAD, -y * GRAD, -z * GRAD, "ZYX");
export const figurstelle = ([x, y, z]: Vektor): Vektor => [x, -y, -z];
const EINS = new Vector3(1, 1, 1);
const HALB = new Matrix4().makeRotationX(Math.PI);

export function lage(teil: Pick<Modellteil, "at" | "rot">): Matrix4 {
  return new Matrix4().compose(new Vector3(...(teil.at ?? [0, 0, 0])), new Quaternion().setFromEuler(drehung(teil.rot ?? [0, 0, 0])), EINS);
}

/** Ecke oben links, Richtung der Spalten und Zeilen, von außen gesehen */
function ebene([x, y, z, b, h, t]: readonly number[], f: Flaeche): { ecke: Vektor; u: Vektor; v: Vektor; nach: Vektor; breite: number; hoehe: number } {
  const [x0 = 0, y0 = 0, z0 = 0, bb = 0, hh = 0, tt = 0] = [x, y, z, b, h, t];
  switch (f) {
    case "front":
      return { ecke: [x0, y0, z0], u: [1, 0, 0], v: [0, 1, 0], nach: [0, 0, -1], breite: bb, hoehe: hh };
    case "back":
      return { ecke: [x0 + bb, y0, z0 + tt], u: [-1, 0, 0], v: [0, 1, 0], nach: [0, 0, 1], breite: bb, hoehe: hh };
    case "left":
      return { ecke: [x0 + bb, y0, z0], u: [0, 0, 1], v: [0, 1, 0], nach: [1, 0, 0], breite: tt, hoehe: hh };
    case "right":
      return { ecke: [x0, y0, z0 + tt], u: [0, 0, -1], v: [0, 1, 0], nach: [-1, 0, 0], breite: tt, hoehe: hh };
    case "top":
      return { ecke: [x0, y0, z0 + tt], u: [1, 0, 0], v: [0, 0, -1], nach: [0, -1, 0], breite: bb, hoehe: tt };
    case "bottom":
      return { ecke: [x0, y0 + hh, z0], u: [1, 0, 0], v: [0, 0, 1], nach: [0, 1, 0], breite: bb, hoehe: tt };
  }
}

/** Schnitte entlang einer Kante; der letzte Bildpunkt endet genau am Rand. */
const schnitte = (laenge: number, zahl: number, schritt: number) => Array.from({ length: zahl + 1 }, (_, i) => (i === zahl ? laenge : Math.min(i * schritt, laenge)));

/** Bildpunkte einer Fläche. Gleiche Nachbarspalten und -zeilen sind zusammengefasst, das spart die meisten Flächen. */
export function raster(t: Textur, breite: number, hoehe: number) {
  const punkt = t.texel ?? 1;
  const [oben = ""] = t.rows;
  const zahl = (laenge: number) => Math.max(1, Math.ceil(laenge / punkt - 0.001));
  const spalten = t.fit ? oben.length : zahl(breite);
  const zeilen = t.fit ? t.rows.length : zahl(hoehe);
  const us = schnitte(breite, spalten, t.fit ? breite / spalten : punkt);
  const vs = schnitte(hoehe, zeilen, t.fit ? hoehe / zeilen : punkt);
  const an = (v: number, u: number) => t.rows[v % t.rows.length]?.[u % oben.length] ?? ".";
  const alle = (n: number) => Array.from({ length: n }, (_, i) => i);
  const neueZeile = alle(zeilen).filter((v) => v === 0 || alle(spalten).some((u) => an(v, u) !== an(v - 1, u)));
  const neueSpalte = alle(spalten).filter((u) => u === 0 || alle(zeilen).some((v) => an(v, u) !== an(v, u - 1)));
  return {
    us: [...neueSpalte.map((u) => us[u] ?? 0), breite],
    vs: [...neueZeile.map((v) => vs[v] ?? 0), hoehe],
    zeichen: neueZeile.map((v) => neueSpalte.map((u) => an(v, u))),
  };
}

/** Wie hell eine Fläche ist: dieselben Werte wie an der Figur (+x, −x, +y, −y, +z, −z), schräg gemischt */
export function licht(n: { x: number; y: number; z: number }): number {
  return n.x * n.x * (n.x > 0 ? 0.8 : 0.87) + n.y * n.y * (n.y > 0 ? 1 : 0.7) + n.z * n.z * (n.z > 0 ? 0.99 : 0.94);
}

const zahl = (farbe: string): Vektor => [1, 3, 5].map((i) => parseInt(farbe.slice(i, i + 2), 16) / 255) as Vektor;

/** `ohneLage`: das eigene `at` und `rot` der obersten Teile weglassen, sie liegen dann um ihren Drehpunkt. */
export function netz(teile: Modellteil[], texturen: Texturen, { mass = 1, ohneLage = false } = {}): Netz {
  const raus: Netz = { stellen: [], farben: [], loecher: false };
  const punkt = new Vector3();
  const richtung = new Vector3();
  // Zwei Lagen: die der Ecken und die fürs Licht. Sie unterscheiden sich nur bei `ohneLage`.
  const bauen = (teil: Modellteil, davor: Matrix4, lichtDavor: Matrix4, blank: boolean) => {
    const eigene = lage(teil);
    const imLicht = lichtDavor.clone().multiply(eigene);
    const hier = blank ? davor : davor.clone().multiply(eigene);
    for (const w of teil.boxes ?? []) {
      for (const f of FLAECHEN) {
        const name = typeof teil.texture === "string" ? teil.texture : (teil.texture?.[f] ?? teil.texture?.all);
        const t = name === undefined ? undefined : texturen?.[name];
        const { ecke, u, v, nach, breite, hoehe } = ebene(w, f);
        const g = t ? raster(t, breite, hoehe) : { us: [0, breite], vs: [0, hoehe], zeichen: [["#"]] };
        const hell = licht(richtung.set(...nach).transformDirection(imLicht));
        g.zeichen.forEach((zeile, r) =>
          zeile.forEach((z, s) => {
            if (z === ".") {
              raus.loecher = true;
              return;
            }
            const farbe = zahl(t?.palette[z] ?? teil.color).map((k) => k * hell);
            const [links = 0, rechts = 0, oben = 0, unten = 0] = [g.us[s], g.us[s + 1], g.vs[r], g.vs[r + 1]];
            // von außen gegen den Uhrzeigersinn
            for (const [a, b] of [[rechts, oben], [links, oben], [links, unten], [rechts, unten]] as const) {
              punkt.set(ecke[0] + u[0] * a + v[0] * b, ecke[1] + u[1] * a + v[1] * b, ecke[2] + u[2] * a + v[2] * b).applyMatrix4(hier);
              raus.stellen.push(punkt.x, punkt.y, punkt.z);
              raus.farben.push(...farbe);
            }
          }),
        );
      }
    }
    for (const kind of teil.parts ?? []) bauen(kind, hier, imLicht, false);
  };
  const anfang = HALB.clone().scale(new Vector3(mass, mass, mass));
  for (const t of teile) bauen(t, anfang, anfang, ohneLage);
  return raus;
}
