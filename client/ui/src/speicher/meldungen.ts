import { create } from "zustand";

export interface Meldung {
  nr: number;
  art: "gut" | "hinweis" | "fehler";
  text: string;
  mehr?: string;
  /** eine Handlung, zum Beispiel „Rückgängig“ */
  knopf?: { text: string; tun: () => void };
}

let nr = 0;
export const useMeldungen = create<{ liste: Meldung[] }>(() => ({ liste: [] }));

export function weg(nummer: number) {
  useMeldungen.setState((s) => ({ liste: s.liste.filter((m) => m.nr !== nummer) }));
}

/** Kurze Meldung unten rechts. Fehler bleiben länger stehen. */
export function melden(art: Meldung["art"], text: string, mehr?: string, knopf?: Meldung["knopf"]) {
  const neu = { nr: ++nr, art, text, mehr, knopf };
  useMeldungen.setState((s) => ({ liste: [...s.liste.filter((m) => m.text !== text), neu].slice(-3) }));
  setTimeout(() => weg(neu.nr), art === "gut" && !knopf ? 4000 : 9000);
}
