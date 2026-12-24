import { create } from "zustand";

export const SEITEN = ["spielen", "profile", "mods", "skins", "shop", "freunde", "quests"] as const;
export type Seite = (typeof SEITEN)[number];

/** Vorschau mit `?alle=1`: auch Reiter zeigen, deren Seite noch fehlt */
export const ALLE = import.meta.env.DEV && new URLSearchParams(location.search).has("alle");

/** Seiten ohne eigenen Reiter in der Leiste */
export type Unterseite = "profil" | "logs";

/** Wo man gerade ist; die Angaben gelten nur für die genannte Seite. */
export type Ort =
  | { seite: Exclude<Seite, "mods"> }
  | { seite: "mods"; projekt?: { quelle: string; id: string }; zielprofil?: string }
  | { seite: "profil"; profil: string; reiter?: "inhalte" | "durchsuchen" | "welten" | "screenshots" | "logs" }
  | { seite: "logs"; lauf?: string };

interface Verlauf {
  liste: Ort[];
  stelle: number;
}

const START: Ort = { seite: "spielen" };
export const useSeiten = create<Verlauf>(() => ({ liste: [START], stelle: 0 }));
export const useOrt = (): Ort => useSeiten((s) => s.liste[s.stelle] ?? START);
export const useSeite = (): Seite | Unterseite => useOrt().seite;

export function gehen(ziel: Seite | Ort) {
  const ort = typeof ziel === "string" ? ({ seite: ziel } as Ort) : ziel;
  useSeiten.setState((s) => {
    if (JSON.stringify(s.liste[s.stelle]) === JSON.stringify(ort)) return s;
    const liste = [...s.liste.slice(0, s.stelle + 1), ort].slice(-50);
    return { liste, stelle: liste.length - 1 };
  });
}

export function blaettern(schritt: 1 | -1) {
  useSeiten.setState((s) => ({ stelle: Math.max(0, Math.min(s.liste.length - 1, s.stelle + schritt)) }));
}
