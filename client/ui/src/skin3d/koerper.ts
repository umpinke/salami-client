/** Maße der Spielfigur in Bildpunkten und wo jede Fläche in der Skin-Datei (64×64) liegt. Rechnet ohne three. */
import type { Arme } from "../bruecke/typen";

/** x, y, Breite, Höhe im 64er-Raster */
export type Feld = readonly [x: number, y: number, b: number, h: number];

export interface Seiten {
  /** aus Sicht der Figur */
  links: Feld;
  rechts: Feld;
  oben: Feld;
  unten: Feld;
  vorn: Feld;
  hinten: Feld;
}

/** So faltet Minecraft einen Quader mit Breite, Höhe und Tiefe ab der Ecke `x`, `y` auf. */
export function seiten(x: number, y: number, b: number, h: number, t: number): Seiten {
  return {
    oben: [x + t, y, b, t],
    unten: [x + t + b, y, b, t],
    rechts: [x, y + t, t, h],
    vorn: [x + t, y + t, b, h],
    links: [x + t + b, y + t, t, h],
    hinten: [x + 2 * t + b, y + t, b, h],
  };
}

export interface Teil {
  name: "kopf" | "rumpf" | "armRechts" | "armLinks" | "beinRechts" | "beinLinks";
  masse: readonly [b: number, h: number, t: number];
  /** Mitte; die Füße stehen auf 0, die Figur schaut nach +z. */
  mitte: readonly [x: number, y: number, z: number];
  haut: Seiten;
  /** zweite Lage: Hut, Jacke, Ärmel, Hosenbeine */
  darueber: Seiten;
  /** wie weit die zweite Lage absteht */
  abstand: number;
}

export function teile(arme: Arme): Teil[] {
  const a = arme === "slim" ? 3 : 4;
  const armX = 4 + a / 2;
  const glied = (name: Teil["name"], b: number, x: number, y: number, haut: readonly [number, number], drueber: readonly [number, number]): Teil => ({
    name,
    masse: [b, 12, 4],
    mitte: [x, y, 0],
    haut: seiten(...haut, b, 12, 4),
    darueber: seiten(...drueber, b, 12, 4),
    abstand: 0.25,
  });
  return [
    { name: "kopf", masse: [8, 8, 8], mitte: [0, 28, 0], haut: seiten(0, 0, 8, 8, 8), darueber: seiten(32, 0, 8, 8, 8), abstand: 0.5 },
    { ...glied("rumpf", 8, 0, 18, [16, 16], [16, 32]) },
    glied("armRechts", a, -armX, 18, [40, 16], [40, 32]),
    glied("armLinks", a, armX, 18, [32, 48], [48, 48]),
    glied("beinRechts", 4, -2, 6, [0, 16], [0, 32]),
    glied("beinLinks", 4, 2, 6, [16, 48], [0, 48]),
  ];
}

export const CAPE = { masse: [10, 16, 1] as const, flaechen: seiten(0, 0, 10, 16, 1), breite: 64, hoehe: 32 };
