/** Selbst gemalte Beispiel-Skins und -Capes */
import { METZGER, skinMalen } from "../../skin3d/beispiel";
import { leinwand } from "../../skin3d/textur";
import type { Aussehen, Cape, Skin } from "../typen";

const TANNE = { haut: "#e0b08c", haar: "#7a3b1e", hemd: "#2f6b4a", hose: "#2b2f3a", schuhe: "#3b2a20", augen: "#2e7d4f", lang: true };
const NACHT = { haut: "#8d5a3f", haar: "#15131a", hemd: "#2a2540", hose: "#17151f", schuhe: "#0e0d12", augen: "#8b6bd8" };
const SONNE = { haut: "#f0c9a5", haar: "#c98a4b", hemd: "#3f78b8", hose: "#4d3b30", schuhe: "#efe6da", augen: "#3f78b8" };

export const skins = (): Skin[] => [
  { id: "s1", name: "Metzger", arme: "classic", bild: skinMalen(METZGER) },
  { id: "s2", name: "Tannengrün", arme: "slim", bild: skinMalen(TANNE, "slim") },
  { id: "s3", name: "PvP bei Nacht", arme: "classic", bild: skinMalen(NACHT) },
  { id: "s4", name: "Alltag", arme: "slim", bild: skinMalen(SONNE, "slim") },
];

function cape(oben: string, unten: string, zeichen: string): string {
  const [l, c] = leinwand(64, 32);
  c.fillStyle = unten;
  c.fillRect(0, 0, 22, 17);
  c.fillStyle = oben;
  c.fillRect(1, 1, 10, 6);
  c.fillRect(12, 1, 10, 6);
  c.fillStyle = zeichen;
  for (const [x, y, b, h] of [[4, 4, 4, 1], [3, 5, 6, 4], [4, 9, 4, 1]] as const) c.fillRect(x, y, b, h);
  c.fillStyle = unten;
  c.fillRect(5, 6, 1, 1);
  c.fillRect(7, 7, 1, 1);
  return l.toDataURL();
}

export const capes = (): Cape[] => [
  { id: "c1", name: "Umzug", aktiv: false, bild: cape("#8f2a2a", "#5c1717", "#f0d9c8") },
  { id: "c2", name: "15 Jahre", aktiv: true, bild: cape("#2f6b4a", "#1b4230", "#e8f0e4") },
  { id: "c3", name: "Kirschblüte", aktiv: false, bild: cape("#d98aa8", "#a85b7c", "#fff0f5") },
];

export const aussehen = (): Aussehen => ({ skin: skinMalen(METZGER), arme: "classic", capes: capes(), veraltet: false });
