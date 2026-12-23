import { invoke } from "@tauri-apps/api/core";

export interface WornBuddy {
  id: string;
  place: "hand" | "shoulder" | "head" | "follow";
}

/**
 * Was der Spieler trägt (Shop → Hüte/Körper/Flügel/Buddys), je Platz ein Teil. Der Launcher schreibt es in eine
 * Datei neben den Capes, die Mod liest sie im laufenden Spiel und schreibt sie auch selbst, wenn man im
 * Cosmetics-Menü des Spiels wählt (`LauncherCosmetics`). Die einzelnen Felder für ältere Versionen (`hat`, `belt`,
 * `buddy`) füllt das Backend aus den Listen.
 */
export interface Worn {
  hats: string[];
  /** Fehlt, solange die Datei keinen Gürtel nennt (ältere Mod) – dann ist nicht bekannt, ob einer getragen wird. */
  belts?: string[];
  /** Flügel (leer = keine), fehlt wie der Gürtel bei einer älteren Mod. */
  wings?: string;
  buddies: WornBuddy[];
}

export const NOTHING_WORN: Worn = { hats: [], buddies: [] };

/** Ohne Launcher-Backend (alte Vorschauen) gilt: nichts ausgerüstet. */
export async function getWorn(): Promise<Worn> {
  try {
    return await invoke<Worn>("salami_worn");
  } catch {
    return NOTHING_WORN;
  }
}

/** Nur die genannten Werte ändern; jede genannte Liste gilt danach ganz, leer legt alles davon ab. */
export const setWorn = (change: Partial<Worn>) =>
  invoke<Worn>("salami_worn_set", {
    hats: change.hats ?? null,
    belts: change.belts ?? null,
    wings: change.wings ?? null,
    buddies: change.buddies ?? null,
  });
