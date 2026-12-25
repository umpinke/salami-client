import type { Arme } from "../bruecke/typen";
import { seiten, type Feld } from "./koerper";

export type Leinwand = HTMLCanvasElement;

export function leinwand(breite: number, hoehe: number): [Leinwand, CanvasRenderingContext2D] {
  const l = document.createElement("canvas");
  l.width = breite;
  l.height = hoehe;
  const c = l.getContext("2d", { willReadFrequently: true });
  if (!c) throw new Error("Keine Zeichenfläche");
  c.imageSmoothingEnabled = false;
  return [l, c];
}

export async function bildLaden(adresse: string): Promise<HTMLImageElement> {
  const b = new Image();
  // Bilder vom Programm kommen von einer anderen Adresse; ohne das ließe sich die Zeichenfläche nicht mehr auslesen.
  if (!/^(data|blob):/.test(adresse)) b.crossOrigin = "anonymous";
  b.src = adresse;
  await b.decode();
  return b;
}

/** Alte 64×32-Skins kennen nur einen Arm und ein Bein: Der andere ist gespiegelt. Danach ist jeder Skin quadratisch. */
function ergaenzen(c: CanvasRenderingContext2D, m: number) {
  const spiegeln = (von: Feld, nach: Feld) => {
    c.save();
    c.translate((nach[0] + nach[2]) * m, nach[1] * m);
    c.scale(-1, 1);
    c.drawImage(c.canvas, von[0] * m, von[1] * m, von[2] * m, von[3] * m, 0, 0, nach[2] * m, nach[3] * m);
    c.restore();
  };
  for (const [von, nach] of [
    [seiten(40, 16, 4, 12, 4), seiten(32, 48, 4, 12, 4)],
    [seiten(0, 16, 4, 12, 4), seiten(16, 48, 4, 12, 4)],
  ] as const) {
    for (const s of ["oben", "unten", "vorn", "hinten"] as const) spiegeln(von[s], nach[s]);
    spiegeln(von.links, nach.rechts);
    spiegeln(von.rechts, nach.links);
  }
  // Ein ganz deckender Hut war damals nur ungenutzte Fläche.
  const hut = c.getImageData(32 * m, 0, 32 * m, 16 * m).data;
  if (hut.every((w, i) => i % 4 !== 3 || w === 255)) c.clearRect(32 * m, 0, 32 * m, 16 * m);
}

/** Skin als quadratische Zeichenfläche. Wirft, wenn es kein Skin ist. */
export async function skinLaden(adresse: string): Promise<Leinwand> {
  const b = await bildLaden(adresse);
  const alt = b.width === b.height * 2;
  if (b.width % 64 !== 0 || (!alt && b.width !== b.height)) throw new Error("Kein Skin");
  const [l, c] = leinwand(b.width, b.width);
  c.drawImage(b, 0, 0);
  if (alt) ergaenzen(c, b.width / 64);
  return l;
}

/** Bei schmalen Armen ist die vierte Spalte der Armvorderseite leer. */
export function armeErkennen(skin: Leinwand): Arme {
  const m = skin.width / 64;
  const c = skin.getContext("2d");
  if (!c) return "classic";
  const { data } = c.getImageData(54 * m, 20 * m, m, 12 * m);
  for (let i = 3; i < data.length; i += 4) if (data[i]) return "classic";
  return "slim";
}

/** Gleich für gleiche Bilder, auch wenn Mojang die Datei neu verpackt hat. Unsichtbare Farben zählen nicht. */
export function abdruck(skin: Leinwand): string {
  const { width: b, height: h } = skin;
  const d = skin.getContext("2d")?.getImageData(0, 0, b, h).data ?? new Uint8ClampedArray();
  let wert = 2166136261;
  for (let i = 0; i < d.length; i += 4) {
    const deckt = d[i + 3] ?? 0;
    for (let k = 0; k < 4; k++) wert = Math.imul(wert ^ (deckt ? (d[i + k] ?? 0) : 0), 16777619);
  }
  return `${b}-${(wert >>> 0).toString(16)}`;
}

/** Vorderansicht ohne 3D, 16×32 Bildpunkte mal `mass` */
export function flachesBild(skin: Leinwand, arme: Arme, mass = 8): string {
  const m = skin.width / 64;
  const a = arme === "slim" ? 3 : 4;
  const [l, c] = leinwand(16 * mass, 32 * mass);
  const lage = (von: Feld, x: number, y: number) =>
    c.drawImage(skin, von[0] * m, von[1] * m, von[2] * m, von[3] * m, x * mass, y * mass, von[2] * mass, von[3] * mass);
  // Haut, dann zweite Lage; die rechte Hand der Figur ist links im Bild.
  lage([4, 20, 4, 12], 4, 20);
  lage([20, 52, 4, 12], 8, 20);
  lage([20, 20, 8, 12], 4, 8);
  lage([44, 20, a, 12], 4 - a, 8);
  lage([36, 52, a, 12], 12, 8);
  lage([8, 8, 8, 8], 4, 0);
  lage([4, 36, 4, 12], 4, 20);
  lage([4, 52, 4, 12], 8, 20);
  lage([20, 36, 8, 12], 4, 8);
  lage([44, 36, a, 12], 4 - a, 8);
  lage([52, 52, a, 12], 12, 8);
  lage([40, 8, 8, 8], 4, 0);
  return l.toDataURL();
}
