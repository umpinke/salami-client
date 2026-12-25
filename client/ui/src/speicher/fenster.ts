import { create } from "zustand";

export type Einstellungsbereich = "allgemein" | "spiel" | "gemeinsam" | "updates" | "clips" | "dienste" | "konten" | "daten" | "erweitert" | "ueber";

/** Fenster, die sich von mehreren Stellen aus öffnen lassen. */
interface Fenster {
  /** Bereich, mit dem die Einstellungen aufgehen; `null`: zu */
  einstellungen: Einstellungsbereich | null;
  koppeln: boolean;
  update: boolean;
}

export const useFenster = create<Fenster>(() => ({ einstellungen: null, koppeln: false, update: false }));
export const oeffnen = (teil: Partial<Fenster>) => useFenster.setState(teil);
