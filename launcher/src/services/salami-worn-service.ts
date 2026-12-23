import { invoke } from "@tauri-apps/api/core";

/**
 * Was der Spieler trägt (Shop → Hüte/Körper/Flügel/Buddys). Der Launcher schreibt es in eine Datei neben den
 * Capes, die Mod liest sie im laufenden Spiel und schreibt sie auch selbst, wenn man im
 * Cosmetics-Menü des Spiels wählt (`LauncherCosmetics`). Leerer Name = nichts.
 */
export interface Worn {
  hat: string;
  /** Fehlt, solange die Datei keinen Gürtel nennt (ältere Mod) – dann ist nicht bekannt, ob einer getragen wird. */
  belt?: string;
  /** Flügel, fehlt wie der Gürtel bei einer älteren Mod. */
  wings?: string;
  buddy: string;
  place: "hand" | "shoulder" | "head" | "follow";
}

export const NOTHING_WORN: Worn = { hat: "", buddy: "", place: "shoulder" };

/** Ohne Launcher-Backend (alte Vorschauen) gilt: nichts ausgerüstet. */
export async function getWorn(): Promise<Worn> {
  try {
    return await invoke<Worn>("salami_worn");
  } catch {
    return NOTHING_WORN;
  }
}

/** Nur die genannten Werte ändern; ein leerer Name legt ab. */
export const setWorn = (change: Partial<Worn>) =>
  invoke<Worn>("salami_worn_set", {
    hat: change.hat ?? null,
    buddy: change.buddy ?? null,
    place: change.place ?? null,
    belt: change.belt ?? null,
    wings: change.wings ?? null,
  });
