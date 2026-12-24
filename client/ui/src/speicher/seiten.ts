import { create } from "zustand";

export const SEITEN = ["spielen", "profile", "mods", "skins", "shop", "freunde", "quests"] as const;
export type Seite = (typeof SEITEN)[number];

/** Vorschau mit `?alle=1`: auch Reiter zeigen, deren Seite noch fehlt */
export const ALLE = import.meta.env.DEV && new URLSearchParams(location.search).has("alle");

interface Verlauf {
  liste: Seite[];
  stelle: number;
}

export const useSeiten = create<Verlauf>(() => ({ liste: ["spielen"], stelle: 0 }));
export const useSeite = () => useSeiten((s) => s.liste[s.stelle] ?? "spielen");

export function gehen(seite: Seite) {
  useSeiten.setState((s) => {
    if (s.liste[s.stelle] === seite) return s;
    const liste = [...s.liste.slice(0, s.stelle + 1), seite].slice(-50);
    return { liste, stelle: liste.length - 1 };
  });
}

export function blaettern(schritt: 1 | -1) {
  useSeiten.setState((s) => ({ stelle: Math.max(0, Math.min(s.liste.length - 1, s.stelle + schritt)) }));
}
