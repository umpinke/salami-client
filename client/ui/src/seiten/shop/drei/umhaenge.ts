/** Capes für die Figur: ein Bild im Raster 64 × 32, bei bewegten wird der sichtbare Teil Bild für Bild ausgetauscht. */
import type { Bewegung } from "../../../bruecke/dienste";
import { bildLaden, leinwand, type Leinwand } from "../../../skin3d/textur";
import neonFront from "../bilder/neon.face.webp?url";
import neonBilder from "../bilder/neon.frames.webp?url";
import neon from "../bilder/neon.png?url";
import prismaFront from "../bilder/prism.face.webp?url";
import prismaBilder from "../bilder/prism.frames.webp?url";
import prisma from "../bilder/prism.png?url";

/** Bogen mit Einzelbildern nebeneinander, je `breite` × `hoehe` Einheiten */
interface Bogen {
  adresse: string;
  bilder: number;
  ms: number;
  spalten: number;
  breite: number;
  hoehe: number;
}

export interface Umhang {
  /** gleich für gleiches Aussehen */
  kennung: string;
  bild: string;
  bogen?: Bogen;
}

export interface Mitgeliefert {
  id: "neon" | "prism";
  umhang: Umhang;
  /** nur die Außenseite, 10 × 16 Einheiten, für Karten */
  front: Bogen;
}

const mitgeliefert = (id: Mitgeliefert["id"], bild: string, bilder: string, front: string, anzahl: number, ms: number): Mitgeliefert => ({
  id,
  umhang: { kennung: `builtin:${id}`, bild, bogen: { adresse: bilder, bilder: anzahl, ms, spalten: 8, breite: 46, hoehe: 22 } },
  front: { adresse: front, bilder: anzahl, ms, spalten: 9, breite: 10, hoehe: 16 },
});
export const MITGELIEFERT: Mitgeliefert[] = [mitgeliefert("neon", neon, neonBilder, neonFront, 40, 70), mitgeliefert("prism", prisma, prismaBilder, prismaFront, 48, 83)];

export const streifen = (adresse: string, b: Bewegung): Bogen => ({ adresse, bilder: b.bilder, ms: b.ms, spalten: 1, breite: 22, hoehe: 17 });

export interface Bogenbild {
  bilder: number;
  ms: number;
  /** malt das Einzelbild `nr` ab der Ecke oben links */
  malen(c: CanvasRenderingContext2D, nr: number, breite: number, hoehe: number): void;
}

export async function bogenLaden(b: Bogen): Promise<Bogenbild> {
  const bild = await bildLaden(b.adresse);
  const breite = bild.width / b.spalten;
  const hoehe = (breite * b.hoehe) / b.breite;
  return {
    bilder: b.bilder,
    ms: b.ms,
    malen: (c, nr, zielBreite, zielHoehe) =>
      c.drawImage(bild, (nr % b.spalten) * breite, Math.floor(nr / b.spalten) * hoehe, breite, hoehe, 0, 0, zielBreite, zielHoehe),
  };
}

export interface GeladenerUmhang {
  flaeche: Leinwand;
  /** nur bei bewegten: das Einzelbild zur Zeit; `false`: schon zu sehen */
  zeigen?: (sekunden: number) => boolean;
}

/** `ruhig`: keine Bewegung, den Bogen gar nicht erst laden */
export async function umhangLaden(u: Umhang, ruhig: boolean): Promise<GeladenerUmhang> {
  const bild = await bildLaden(u.bild);
  const [flaeche, c] = leinwand(bild.width, bild.width / 2);
  c.drawImage(bild, 0, 0);
  if (!u.bogen || ruhig) return { flaeche };
  const { breite, hoehe } = u.bogen;
  // Scheitert der Bogen, bleibt das stehende Bild.
  const bogen = await bogenLaden(u.bogen).catch(() => null);
  if (!bogen) return { flaeche };
  const m = flaeche.width / 64;
  let zuletzt = -1;
  return {
    flaeche,
    zeigen: (sekunden) => {
      const nr = Math.floor((sekunden * 1000) / bogen.ms) % bogen.bilder;
      if (nr === zuletzt) return false;
      zuletzt = nr;
      c.clearRect(0, 0, breite * m, hoehe * m);
      bogen.malen(c, nr, breite * m, hoehe * m);
      return true;
    },
  };
}
