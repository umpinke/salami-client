import { bildLaden, leinwand } from "../../../skin3d/textur";

const BREITE = 208;
const fertig = new Map<string, Promise<{ bild: string; grob: boolean }>>();

async function schneiden(adresse: string) {
  const b = await bildLaden(adresse);
  const m = b.width / 64;
  const breite = Math.min(BREITE, 10 * m);
  const [l, c] = leinwand(Math.round(breite), Math.round(breite * 1.6));
  c.imageSmoothingEnabled = breite < 10 * m;
  c.imageSmoothingQuality = "high";
  c.drawImage(b, m, m, 10 * m, 16 * m, 0, 0, l.width, l.height);
  return { bild: l.toDataURL(), grob: m < 8 };
}

/** Außenseite eines Capes für die Karten. `grob`: beim Vergrößern Bildpunkte zeigen. Ein Fehlschlag wird nicht gemerkt. */
export function capefront(adresse: string): Promise<{ bild: string; grob: boolean }> {
  let da = fertig.get(adresse);
  if (!da) {
    da = schneiden(adresse);
    fertig.set(adresse, da);
    da.catch(() => fertig.delete(adresse));
  }
  return da;
}
