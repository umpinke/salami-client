import { create } from "zustand";
import type { InhaltArt, Lader } from "../../bruecke/typen";
import { schluessel, type Kennung, type Ware } from "./gemeinsam";

const NAME = "salami-merkliste";
const HOECHSTENS = 200;

const text = (w: unknown): w is string => typeof w === "string" && w !== "";
const texte = (w: unknown): string[] => (Array.isArray(w) ? w.filter(text) : []);

/** Nimmt nur Einträge, deren Form stimmt; ein kaputter kostet nur sich selbst. */
export function merklisteLesen(roh: string | null): Ware[] {
  try {
    const daten: unknown = JSON.parse(roh ?? "[]");
    if (!Array.isArray(daten)) return [];
    const gut = daten.flatMap((e: Partial<Record<keyof Ware, unknown>> | null): Ware[] => {
      if (!e || !text(e.projekt) || !text(e.titel)) return [];
      if (e.plattform !== "modrinth" && e.plattform !== "curse_forge") return [];
      if (!["mod", "ressourcenpaket", "shader", "datenpaket"].includes(String(e.art))) return [];
      return [
        {
          plattform: e.plattform,
          projekt: e.projekt,
          titel: e.titel,
          bild: text(e.bild) ? e.bild : null,
          minecraft: texte(e.minecraft),
          lader: texte(e.lader) as Lader[],
          art: e.art as InhaltArt,
        },
      ];
    });
    return gut.filter((e, i) => gut.findIndex((x) => schluessel(x) === schluessel(e)) === i).slice(0, HOECHSTENS);
  } catch {
    return [];
  }
}

const gespeichert = () => {
  try {
    return localStorage.getItem(NAME);
  } catch {
    return null;
  }
};

export const useMerkliste = create<{ liste: Ware[] }>(() => ({ liste: merklisteLesen(gespeichert()) }));

useMerkliste.subscribe(({ liste }) => {
  try {
    localStorage.setItem(NAME, JSON.stringify(liste));
  } catch {
    // voll oder gesperrt: Dann gilt es nur bis zum Schließen.
  }
});

export const useGemerkt = (k: Kennung) => useMerkliste((s) => s.liste.some((x) => schluessel(x) === schluessel(k)));

export function merken(w: Ware) {
  useMerkliste.setState(({ liste }) => ({
    liste: liste.some((x) => schluessel(x) === schluessel(w)) ? liste.filter((x) => schluessel(x) !== schluessel(w)) : [...liste, w].slice(-HOECHSTENS),
  }));
}

export function vergessen(weg: Kennung[]) {
  const namen = new Set(weg.map(schluessel));
  useMerkliste.setState(({ liste }) => ({ liste: liste.filter((x) => !namen.has(schluessel(x))) }));
}
