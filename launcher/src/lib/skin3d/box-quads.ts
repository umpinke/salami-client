/**
 * Texturierte Würfel → farbige Flächen, genau wie `scripts/cosmetics/baker.py` (die Referenz zu
 * `scripts/cosmetics/FORMAT.md`) und die Mod: jeder Bildpunkt ist eine Fläche in seiner Farbe, gleiche
 * Nachbarspalten und -zeilen sind zusammengefasst. Rechnet im Raum des Teils (y nach unten, vorn bei −z),
 * ohne three.js – so lässt es sich gegen die Referenz prüfen.
 */
import { BOX_FACES, faceSize, textureCells, type BoxFace, type CosmeticTexture, type HatBox, type HatPart, type Vec3 } from "../../services/salami-cosmetics-service";

/** Eine Fläche: vier Ecken, von außen gesehen gegen den Uhrzeigersinn. */
export interface BoxQuad {
  corners: [Vec3, Vec3, Vec3, Vec3];
  normal: Vec3;
  /** `#rrggbb` */
  color: string;
}

interface FacePlane {
  origin: Vec3;
  /** Richtung der Spalten und der Zeilen. */
  u: Vec3;
  v: Vec3;
  normal: Vec3;
}

/** Tabelle in FORMAT.md: Zeile 0 ist oben, Spalte 0 links, von außen betrachtet. */
function planeOf([x0, y0, z0, w, h, d]: HatBox, face: BoxFace): FacePlane {
  const [x1, y1, z1] = [x0 + w, y0 + h, z0 + d];
  switch (face) {
    case "front":
      return { origin: [x0, y0, z0], u: [1, 0, 0], v: [0, 1, 0], normal: [0, 0, -1] };
    case "back":
      return { origin: [x1, y0, z1], u: [-1, 0, 0], v: [0, 1, 0], normal: [0, 0, 1] };
    case "left":
      return { origin: [x1, y0, z0], u: [0, 0, 1], v: [0, 1, 0], normal: [1, 0, 0] };
    case "right":
      return { origin: [x0, y0, z1], u: [0, 0, -1], v: [0, 1, 0], normal: [-1, 0, 0] };
    case "top":
      return { origin: [x0, y0, z1], u: [1, 0, 0], v: [0, 0, -1], normal: [0, -1, 0] };
    case "bottom":
      return { origin: [x0, y1, z0], u: [1, 0, 0], v: [0, 0, 1], normal: [0, 1, 0] };
  }
}

/** Grenzen der Bildpunkte entlang einer Kante: `count` Schritte, der letzte endet genau am Rand. */
const cuts = (length: number, count: number, step: number): number[] =>
  Array.from({ length: count + 1 }, (_, i) => (i === count ? length : Math.min(i * step, length)));

/** Raster einer Textur auf einer Fläche; ganze Spalten und Zeilen mit gleichem Inhalt sind zusammengefasst. */
function gridOf(texture: CosmeticTexture, width: number, height: number) {
  const [columns, lines] = textureCells(texture, width, height);
  const { rows, texel, fit } = texture;
  const us = cuts(width, columns, fit ? width / columns : texel);
  const vs = cuts(height, lines, fit ? height / lines : texel);
  const grid = Array.from({ length: lines }, (_, v) =>
    Array.from({ length: columns }, (_, u) => rows[v % rows.length][u % rows[0].length]),
  );
  const keepV = vs.slice(0, -1).flatMap((_, v) => (v === 0 || grid[v].some((char, u) => char !== grid[v - 1][u]) ? [v] : []));
  const keepU = us.slice(0, -1).flatMap((_, u) => (u === 0 || grid.some((line) => line[u] !== line[u - 1]) ? [u] : []));
  return {
    us: [...keepU.map((u) => us[u]), width],
    vs: [...keepV.map((v) => vs[v]), height],
    chars: keepV.map((v) => keepU.map((u) => grid[v][u])),
  };
}

/** Alle Flächen der Würfel eines Teils, ohne dessen `at`, `rot` und Unterteile. */
export function boxQuads(part: Pick<HatPart, "boxes" | "color" | "texture">): BoxQuad[] {
  const quads: BoxQuad[] = [];
  for (const box of part.boxes) {
    for (const face of BOX_FACES) {
      const { origin, u, v, normal } = planeOf(box, face);
      const [width, height] = faceSize(box, face);
      const texture = part.texture?.[face];
      const { us, vs, chars } = texture ? gridOf(texture, width, height) : { us: [0, width], vs: [0, height], chars: [["#"]] };
      const corner = (a: number, b: number): Vec3 => [
        origin[0] + u[0] * a + v[0] * b,
        origin[1] + u[1] * a + v[1] * b,
        origin[2] + u[2] * a + v[2] * b,
      ];
      chars.forEach((line, r) =>
        line.forEach((char, c) => {
          if (char === ".") return;
          quads.push({
            corners: [corner(us[c + 1], vs[r]), corner(us[c], vs[r]), corner(us[c], vs[r + 1]), corner(us[c + 1], vs[r + 1])],
            normal,
            color: texture ? texture.palette[char] : (part.color ?? "#ffffff"),
          });
        }),
      );
    }
  }
  return quads;
}
