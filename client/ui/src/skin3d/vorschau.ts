import type { Arme } from "../bruecke/typen";
import { Figur } from "./figur";
import { bildLaden, flachesBild, leinwand, skinLaden } from "./textur";

/** Kleine Standbilder der Sammlung. Alle teilen sich eine Figur, die nach kurzer Ruhe wieder verschwindet. */
const RUHE = 4000;
const MASS = { breite: 150, hoehe: 200 };
const fertig = new Map<string, Promise<string>>();
let figur: Figur | null = null;
let ohne3d = false;
let uhr = 0;
let reihe: Promise<unknown> = Promise.resolve();

function holen(): Figur | null {
  if (figur || ohne3d) return figur;
  try {
    figur = new Figur(true);
    figur.groesse(MASS.breite, MASS.hoehe, Math.min(2, window.devicePixelRatio || 1));
  } catch {
    ohne3d = true;
  }
  return figur;
}

function freigeben() {
  figur?.weg();
  figur = null;
}

async function zeichnen(bild: string, arme: Arme): Promise<string> {
  const skin = await skinLaden(bild);
  clearTimeout(uhr);
  uhr = window.setTimeout(freigeben, RUHE);
  const f = holen();
  if (!f) return flachesBild(skin, arme);
  f.anziehen(skin, arme);
  f.drehen(-0.42, 0.08);
  f.zeichnen();
  return f.flaeche.toDataURL();
}

export function vorschaubild(bild: string, arme: Arme): Promise<string> {
  const name = `${arme}${bild}`;
  let da = fertig.get(name);
  if (!da) {
    da = reihe.then(() => zeichnen(bild, arme));
    // zwischen zwei Bildern kommt die Oberfläche dran
    reihe = da.catch(() => {}).then(() => new Promise((weiter) => setTimeout(weiter)));
    fertig.set(name, da);
  }
  return da;
}

async function capeSchneiden(bild: string): Promise<string> {
  const mass = 10;
  const b = await bildLaden(bild);
  const m = b.width / 64;
  const [l, c] = leinwand(10 * mass, 16 * mass);
  c.drawImage(b, m, m, 10 * m, 16 * m, 0, 0, l.width, l.height);
  return l.toDataURL();
}

/** Außenseite eines Capes, 10×16 Bildpunkte */
export function capebild(bild: string): Promise<string> {
  const da = fertig.get(bild) ?? capeSchneiden(bild);
  fertig.set(bild, da);
  return da;
}
