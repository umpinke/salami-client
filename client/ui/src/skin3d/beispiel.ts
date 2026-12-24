import type { Arme } from "../bruecke/typen";
import { teile, type Feld, type Seiten } from "./koerper";
import { leinwand } from "./textur";

export interface Farben {
  haut: string;
  haar: string;
  hemd: string;
  hose: string;
  schuhe: string;
  augen: string;
  /** Latzschürze über Hemd und Hose */
  schuerze?: string;
  /** langes Haar über die Schultern */
  lang?: boolean;
}

export const METZGER: Farben = { haut: "#c98f6b", haar: "#3a2419", hemd: "#8f2a2a", hose: "#39404d", schuhe: "#241c19", augen: "#3d5a80", schuerze: "#efe6da" };

/** Selbst gemalter Skin: steht da, solange der Spieler keinen eigenen hat. */
export function skinMalen(f: Farben, arme: Arme = "classic"): string {
  const [l, c] = leinwand(64, 64);
  let stand = 7;
  const zufall = () => (stand = (stand * 16807) % 2147483647) / 2147483647;
  const punkt = (x: number, y: number, farbe: string, koernung = 0.05) => {
    c.fillStyle = farbe;
    c.fillRect(x, y, 1, 1);
    const z = (zufall() - 0.5) * 2 * koernung;
    c.fillStyle = z > 0 ? `rgba(255,255,255,${z})` : `rgba(0,0,0,${-z})`;
    c.fillRect(x, y, 1, 1);
  };
  const flaeche = ([x, y, b, h]: Feld, farbe: string | ((y: number, x: number) => string), ab = 0, bis = h) => {
    for (let j = ab; j < bis; j++) for (let i = 0; i < b; i++) punkt(x + i, y + j, typeof farbe === "string" ? farbe : farbe(j, i));
  };
  const rundum = (s: Seiten, farbe: string | ((y: number, x: number) => string)) => {
    for (const k of ["vorn", "hinten", "links", "rechts"] as const) flaeche(s[k], farbe);
  };
  const [kopf, rumpf, armR, armL, beinR, beinL] = teile(arme).map((t) => t.haut) as [Seiten, Seiten, Seiten, Seiten, Seiten, Seiten];

  rundum(kopf, f.haut);
  flaeche(kopf.unten, f.haut);
  flaeche(kopf.oben, f.haar);
  flaeche(kopf.hinten, f.haar, 0, f.lang ? 8 : 6);
  for (const s of [kopf.links, kopf.rechts]) {
    flaeche(s, f.haar, 0, 3);
    const hinten = s === kopf.links ? 5 : 0;
    flaeche([s[0] + hinten, s[1], 3, f.lang ? 8 : 5], f.haar);
  }
  flaeche(kopf.vorn, f.haar, 0, 2);
  const [gx, gy] = kopf.vorn;
  for (const [x, y] of [[0, 2], [7, 2], [1, 2], [0, 3], [7, 3]] as const) punkt(gx + x, gy + y, f.haar);
  for (const [x, farbe] of [[1, "#f4efe9"], [2, f.augen], [5, f.augen], [6, "#f4efe9"]] as const) punkt(gx + x, gy + 4, farbe, 0);
  for (const x of [3, 4]) punkt(gx + x, gy + 5, "rgb(0 0 0 / .13)", 0);
  for (const x of [3, 4]) punkt(gx + x, gy + 6, "rgb(90 25 20 / .55)", 0);

  rundum(rumpf, f.hemd);
  flaeche(rumpf.oben, f.hemd);
  flaeche(rumpf.unten, f.hose);
  flaeche(rumpf.vorn, f.haut, 0, 1);
  for (const s of [armR, armL]) {
    rundum(s, (y) => (y < 5 ? f.hemd : f.haut));
    flaeche(s.oben, f.hemd);
    flaeche(s.unten, f.haut);
  }
  for (const s of [beinR, beinL]) {
    rundum(s, (y) => (y < 10 ? f.hose : f.schuhe));
    flaeche(s.oben, f.hose);
    flaeche(s.unten, f.schuhe);
  }
  const jacke = teile(arme)[1]?.darueber;
  const hosen = [teile(arme)[4]?.darueber, teile(arme)[5]?.darueber];
  if (f.schuerze && jacke) {
    const s = f.schuerze;
    const [x, y] = jacke.vorn;
    flaeche([x + 1, y + 3, 6, 5], s);
    flaeche([x, y + 8, 8, 4], s);
    flaeche([x + 1, y, 1, 3], s);
    flaeche([x + 6, y, 1, 3], s);
    flaeche([jacke.hinten[0], jacke.hinten[1] + 8, 8, 1], s);
    for (const j of [jacke.links, jacke.rechts]) flaeche([j[0], j[1] + 8, 4, 1], s);
    for (const h of hosen) if (h) flaeche([h.vorn[0], h.vorn[1], 4, 6], s);
  }
  if (f.lang && jacke) {
    flaeche([jacke.hinten[0], jacke.hinten[1], 8, 5], f.haar);
    flaeche([jacke.vorn[0], jacke.vorn[1], 1, 4], f.haar);
    flaeche([jacke.vorn[0] + 7, jacke.vorn[1], 1, 4], f.haar);
  }
  return l.toDataURL();
}
