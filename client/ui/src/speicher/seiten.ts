import { create } from "zustand";
import type { InhaltArt } from "../bruecke/typen";
import type { Bereich } from "../seiten/shop/modell";

export const SEITEN = ["spielen", "profile", "mods", "skins", "shop", "freunde", "quests", "clips"] as const;
export type Seite = (typeof SEITEN)[number];

/** Vorschau mit `?alle=1`: auch Reiter zeigen, deren Seite noch fehlt */
export const ALLE = import.meta.env.DEV && new URLSearchParams(location.search).has("alle");

/** Seiten ohne eigenen Reiter in der Leiste */
export type Unterseite = "profil" | "logs";

export type Profilreiter = "inhalte" | "durchsuchen" | "welten" | "screenshots" | "logs";
/** Teil des Reiters „Inhalte“; `salami` sind die Mods des Salami-Pakets. Beim Durchsuchen die gesuchte Art. */
export type Inhaltsteil = InhaltArt | "salami";

/** Wo man gerade ist; die Angaben gelten nur für die genannte Seite. */
export type Ort =
  | { seite: Exclude<Seite, "mods" | "shop"> }
  | { seite: "shop"; bereich?: Bereich; bundle?: string }
  | { seite: "mods"; projekt?: { quelle: string; id: string; art?: string; versionen?: boolean }; zielprofil?: string }
  | { seite: "profil"; profil: string; reiter?: Profilreiter; art?: Inhaltsteil }
  | { seite: "logs"; lauf?: string; stelle?: string };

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

/** Angaben zur jetzigen Seite nachtragen, ohne einen Schritt im Verlauf */
export const ortErgaenzen = (ort: Ort) => useSeiten.setState((s) => ({ liste: s.liste.map((o, i) => (i === s.stelle ? ort : o)) }));

export function blaettern(schritt: 1 | -1) {
  useSeiten.setState((s) => ({ stelle: Math.max(0, Math.min(s.liste.length - 1, s.stelle + schritt)) }));
}
