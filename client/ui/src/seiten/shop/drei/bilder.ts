/** Standbilder der Karten. Alle teilen sich eine Puppe, die nach kurzer Ruhe verschwindet; gezeichnet wird nur, was zu sehen ist. */
import type { Buddyplatz, Emote } from "../../../bruecke/dienste";
import type { Arme } from "../../../bruecke/typen";
import { skinLaden } from "../../../skin3d/textur";
import { aufnehmen, type Blick } from "./ausschnitt";
import { standzeit } from "./bewegung";
import { flachMalen } from "./flach";
import { Puppe, type Stueck } from "./puppe";

export interface Motiv {
  /** gleich für gleiches Aussehen */
  kennung: string;
  stuecke?: Stueck[];
  emote?: Emote;
  mini?: Buddyplatz;
}

export interface Aussehen3d {
  bild: string;
  arme: Arme;
}

const RUHE = 4000;
const BREITE = 190;
const HOEHE = 170;

interface Auftrag {
  motiv: Motiv;
  aussehen: Aussehen3d;
  fertig: (bild: string | null) => void;
}

const fertige = new Map<string, string>();
let vonSkin = "";
let reihe: Auftrag[] = [];
let laeuft = false;
let puppe: Puppe | null = null;
let angezogen = "";
let ohne3d = false;
let uhr = 0;

const blickAuf = (m: Motiv): Blick => {
  if (m.emote) return { art: "emote", emote: m.emote };
  if (m.mini) return { art: "mini" };
  const [erstes, ...weitere] = m.stuecke ?? [];
  return erstes && !weitere.length ? { art: "stueck", stueck: erstes } : { art: "ganz" };
};

function holen(): Puppe | null {
  if (puppe || ohne3d) return puppe;
  try {
    puppe = new Puppe({ standbild: true });
    puppe.groesse(BREITE, HOEHE, Math.min(2, Math.max(1.5, window.devicePixelRatio || 1)));
    // Reißt die Verbindung zur Grafikkarte ab, baut der nächste Auftrag eine neue auf.
    const p = puppe;
    p.flaeche?.addEventListener("webglcontextlost", () => {
      if (puppe === p) freigeben();
    });
  } catch {
    ohne3d = true;
  }
  return puppe;
}

function freigeben() {
  const p = puppe;
  puppe = null;
  angezogen = "";
  p?.weg();
}

async function zeichnen({ motiv, aussehen }: Auftrag): Promise<string> {
  const skin = await skinLaden(aussehen.bild);
  const p = holen();
  const stuecke = motiv.stuecke ?? [];
  if (!p?.flaeche) return flachMalen(skin, aussehen.arme, stuecke, blickAuf(motiv));
  if (angezogen !== vonSkin) p.anziehen(skin, aussehen.arme);
  angezogen = vonSkin;
  p.spielen(motiv.emote ?? null);
  p.tragen(stuecke);
  p.miniMe(motiv.mini ?? null);
  p.bewegen(0);
  const { kasten, mitte } = aufnehmen(p, blickAuf(motiv), true);
  if (motiv.emote) p.bewegen(0, { t: standzeit(motiv.emote), kraft: 1 });
  p.fassen(kasten, { mitte, luft: 1.06 });
  p.zeichnen();
  return p.flaeche.toDataURL();
}

async function abarbeiten() {
  if (laeuft) return;
  laeuft = true;
  clearTimeout(uhr);
  for (let a = reihe.shift(); a; a = reihe.shift()) {
    const name = a.motiv.kennung;
    let bild = fertige.get(name) ?? null;
    if (!bild) {
      bild = await zeichnen(a).catch(() => null);
      if (bild && `${a.aussehen.arme}${a.aussehen.bild}` === vonSkin) fertige.set(name, bild);
      // zwischen zwei Bildern kommt die Oberfläche dran
      await new Promise((weiter) => setTimeout(weiter));
    }
    a.fertig(bild);
  }
  laeuft = false;
  uhr = window.setTimeout(freigeben, RUHE);
}

/** Schon gezeichnet? */
export const vorhanden = (m: Motiv, a: Aussehen3d): string | null => (vonSkin === `${a.arme}${a.bild}` ? (fertige.get(m.kennung) ?? null) : null);

/** Stellt das Bild in die Reihe. Der Rückgabewert nimmt es wieder heraus, etwa wenn die Karte weggescrollt ist. */
export function kartenbild(motiv: Motiv, aussehen: Aussehen3d, fertig: Auftrag["fertig"]): () => void {
  const skin = `${aussehen.arme}${aussehen.bild}`;
  if (skin !== vonSkin) {
    fertige.clear();
    vonSkin = skin;
  }
  const a = { motiv, aussehen, fertig };
  reihe.push(a);
  void abarbeiten();
  return () => {
    a.fertig = () => {};
    reihe = reihe.filter((x) => x !== a);
  };
}
