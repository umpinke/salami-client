/** Welche Stellen eines Cape-Bilds (Raster 64 × 32) Minecraft zeichnet und zu welcher Fläche sie gehören */
import { CAPE, seiten, type Feld } from "../../../skin3d/koerper";

export const RASTER = { breite: 64, hoehe: 32 };

export interface Flaeche {
  name: "aussen" | "innen" | "kante" | "fluegel";
  /** umgibt die ganze Fläche; an seiner Mitte wird gespiegelt */
  feld: Feld;
  /** Bei der Flügelform ergibt Spiegeln keinen Sinn. */
  spiegeln: boolean;
  farbe: string;
  /** groß genug für eine Beschriftung */
  gross: boolean;
}

const FARBEN = { aussen: "#0094ff", innen: "#ff4040", kante: "#ffd800", fluegel: "#d800ff" };
const flaeche = (name: Flaeche["name"], feld: Feld, spiegeln = true, gross = false): Flaeche => ({ name, feld, spiegeln, gross, farbe: FARBEN[name] });

const c = CAPE.flaechen;
// Vom Quader der Elytra ab (22, 0) ist nur die Form des Flügels zu sehen.
const f = seiten(22, 0, 10, 20, 2);
const FLUEGEL: Record<"oben" | "unten" | "links" | "rechts" | "vorn", Flaeche> = {
  oben: flaeche("kante", [31, 0, 3, 2], false),
  unten: flaeche("kante", [34, 0, 6, 1], false),
  rechts: flaeche("kante", [34, 2, 2, 9], false),
  links: flaeche("kante", [22, 11, 1, 11], false),
  vorn: flaeche("fluegel", f.hinten, false, true),
};
/** Je Zeile die sichtbaren Spalten der Originalform, einschließlich */
const FORM: [von: number, bis: number][][] = [
  [[31, 39]],
  [[32, 33]],
  [[34, 41]],
  [[34, 42]],
  ...Array.from({ length: 3 }, (): [number, number][] => [[35, 43]]),
  ...Array.from({ length: 4 }, (): [number, number][] => [[35, 44]]),
  ...Array.from({ length: 5 }, (): [number, number][] => [[22, 22], [36, 45]]),
  ...Array.from({ length: 3 }, (): [number, number][] => [[22, 22], [37, 45]]),
  ...Array.from({ length: 2 }, (): [number, number][] => [[22, 22], [38, 45]]),
  [[22, 22], [39, 45]],
];

function amFluegel(x: number, y: number): Flaeche | null {
  if (!FORM[y]?.some(([von, bis]) => x >= von && x <= bis)) return null;
  if (y === 0) return x <= 33 ? FLUEGEL.oben : FLUEGEL.unten;
  if (y === 1) return FLUEGEL.oben;
  if (x === 22) return FLUEGEL.links;
  return x <= 35 ? FLUEGEL.rechts : FLUEGEL.vorn;
}

/** Was hier „vorn“ heißt, liegt beim Cape außen: Es hängt mit dem Rücken zur Figur. */
const CAPEFLAECHEN: Flaeche[] = [
  flaeche("aussen", c.vorn, true, true),
  flaeche("innen", c.hinten, true, true),
  flaeche("kante", c.oben),
  flaeche("kante", c.unten),
  flaeche("kante", c.links),
  flaeche("kante", c.rechts),
];

export const FLAECHEN: Flaeche[] = [...CAPEFLAECHEN, ...Object.values(FLUEGEL)];

const innen = ([x, y, b, h]: Feld, px: number, py: number) => px >= x && px < x + b && py >= y && py < y + h;

const TAFEL: (Flaeche | null)[] = Array.from({ length: RASTER.breite * RASTER.hoehe }, (_, i) => {
  const [x, y] = [i % RASTER.breite, Math.floor(i / RASTER.breite)];
  return CAPEFLAECHEN.find((a) => innen(a.feld, x, y)) ?? amFluegel(x, y);
});

/** `null`: Diese Stelle zeichnet Minecraft nie. */
export const flaecheAn = (x: number, y: number): Flaeche | null => (x < 0 || y < 0 || x >= RASTER.breite || y >= RASTER.hoehe ? null : (TAFEL[y * RASTER.breite + x] ?? null));
