import { useEffect, useSyncExternalStore } from "react";
import { create } from "zustand";
import { befehle } from "../../bruecke/befehle";
import type { Bereich, InhaltArt, Kurzinfo, Lader, Plattform, Profil } from "../../bruecke/typen";
import { hauptversion, versionVergleichen } from "../../speicher/liste";
import { gehen } from "../../speicher/seiten";
import type { Sprache } from "../../sprache";
import type { Texte } from "../../sprache/de";

export const ARTEN: Bereich[] = ["modpack", "mod", "ressourcenpaket", "shader", "datenpaket"];
export const PLATTFORM: Record<Plattform, string> = { modrinth: "Modrinth", curse_forge: "CurseForge" };

/** Ein Projekt samt dem Reiter, unter dem es gefunden wurde. Modrinth führt Datenpakete auf der Detailseite als Mod. */
export type Ware = Pick<Kurzinfo, "plattform" | "projekt" | "titel" | "bild" | "minecraft" | "lader"> & { art: InhaltArt };
export type Kennung = Pick<Kurzinfo, "plattform" | "projekt">;

export const schluessel = (k: Kennung) => `${k.plattform}:${k.projekt}`;
export const alsWare = (i: Kurzinfo, art: InhaltArt): Ware => ({
  plattform: i.plattform,
  projekt: i.projekt,
  titel: i.titel,
  bild: i.bild,
  minecraft: i.minecraft,
  lader: i.lader,
  art,
});

export const detailZeigen = (i: Kennung, art: Bereich, zielprofil?: string, versionen?: boolean) =>
  gehen({ seite: "mods", projekt: { quelle: i.plattform, id: i.projekt, art, ...(versionen && { versionen }) }, ...(zielprofil && { zielprofil }) });

/** Quilt lädt auch Fabric-Mods. */
export const passendeLader = (l: Lader): Lader[] => (l === "vanilla" ? [] : l === "quilt" ? ["quilt", "fabric"] : [l]);

export type Passung = "passt" | "version" | "lader" | "ohne_lader";

/** Läuft das in diesem Profil? Ohne Angaben der Plattform gilt es als passend; der Plan prüft es genau. */
export function passung(w: Pick<Ware, "minecraft" | "lader" | "art">, p: Pick<Profil, "game_version" | "loader">): Passung {
  if (w.art === "mod") {
    if (p.loader === "vanilla") return "ohne_lader";
    if (w.lader.length && !passendeLader(p.loader).some((l) => w.lader.includes(l))) return "lader";
  }
  return !w.minecraft.length || w.minecraft.includes(p.game_version) ? "passt" : "version";
}

const BILDRECHNER = ["cdn.modrinth.com", "media.forgecdn.net"];

/** Nur diese Rechner lässt die CSP des Programms zu. */
export function bildErlaubt(adresse: string | null | undefined): adresse is string {
  if (!adresse) return false;
  try {
    const u = new URL(adresse);
    return u.protocol === "https:" && BILDRECHNER.includes(u.hostname) && !u.username && !u.port;
  } catch {
    return false;
  }
}

/** Dazu eingebettete Bilder: Als `<img>` können sie nichts ausführen. */
export const zeigbaresBild = (adresse: string | null | undefined): adresse is string => bildErlaubt(adresse) || (adresse ?? "").startsWith("data:image/");

export const kurzzahl = (n: number, sprache: Sprache) => new Intl.NumberFormat(sprache, { notation: "compact", maximumFractionDigits: 1 }).format(n);

export function dateigroesse(bytes: number, sprache: Sprache): string {
  const stufen = ["kilobyte", "megabyte", "gigabyte"];
  let [wert, i] = [bytes / 1000, 0];
  while (wert >= 1000 && i < stufen.length - 1) {
    wert /= 1000;
    i++;
  }
  return new Intl.NumberFormat(sprache, { style: "unit", unit: stufen[i], maximumFractionDigits: wert < 10 ? 1 : 0 }).format(wert);
}

export const datum = (iso: string, sprache: Sprache): string => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : new Intl.DateTimeFormat(sprache, { dateStyle: "medium" }).format(d);
};

/** Name einer Kategorie: Modrinth schickt englische Kennungen, CurseForge fertige Namen. */
export function kategoriename(id: string, t: Texte): string {
  const bekannt = (t.modsSeite.kategorien as Record<string, string>)[id];
  return bekannt ?? id.charAt(0).toUpperCase() + id.slice(1).replaceAll("-", " ");
}

/**
 * „1.21–1.21.4, 1.20.1“, neueste zuerst. Zusammengefasst wird nur, was in `alle` (neueste zuerst) lückenlos aufeinanderfolgt.
 * Vorabversionen zählen nur, wenn es sonst nichts gibt.
 */
export function versionsbereiche(versionen: string[], alle: string[]): string[] {
  const fertige = versionen.filter((v) => /^\d+(\.\d+)+$/.test(v));
  const liste = [...new Set(fertige.length ? fertige : versionen)].sort((a, b) => versionVergleichen(b, a));
  const raus: { neu: string; alt: string }[] = [];
  for (const v of liste) {
    const letzte = raus.at(-1);
    const stelle = alle.indexOf(v);
    if (letzte && stelle > 0 && alle[stelle - 1] === letzte.alt && hauptversion(v) === hauptversion(letzte.neu)) letzte.alt = v;
    else raus.push({ neu: v, alt: v });
  }
  return raus.map(({ neu, alt }) => (neu === alt ? neu : `${alt}–${neu}`));
}

/** Fertige Minecraft-Versionen, neueste zuerst; einmal geladen, ohne Netz leer */
const useVersionen = create<{ liste: string[]; laedt: boolean }>(() => ({ liste: [], laedt: false }));
export function useMinecraftVersionen(): string[] {
  const liste = useVersionen((s) => s.liste);
  useEffect(() => {
    const { liste, laedt } = useVersionen.getState();
    if (liste.length || laedt) return;
    useVersionen.setState({ laedt: true });
    befehle
      .minecraft_versionen()
      .then((l) => useVersionen.setState({ liste: l.versions.filter((v) => v.type === "release").map((v) => v.id) }))
      .catch(() => {})
      .finally(() => useVersionen.setState({ laedt: false }));
  }, []);
  return liste;
}

const hoereNetz = (neu: () => void) => {
  window.addEventListener("online", neu);
  window.addEventListener("offline", neu);
  return () => {
    window.removeEventListener("online", neu);
    window.removeEventListener("offline", neu);
  };
};
export const useOnline = () => useSyncExternalStore(hoereNetz, () => navigator.onLine);
