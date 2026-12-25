// Reine Regeln: was beim Kopieren und Exportieren mitkommt und wer abgelegte Dateien bekommt.
import type { Datei, Ordnereintrag } from "../../bruecke/typen";

// ---------------------------------------------------------------- Duplizieren

export const TEILE = {
  welten: ["saves"],
  mods: ["mods", "config"],
  pakete: ["resourcepacks", "shaderpacks"],
  einstellungen: ["options.txt", "optionsof.txt", "optionsshaders.txt", "servers.dat"],
  screenshots: ["screenshots"],
};
export type Teil = keyof typeof TEILE;
export const ALLE_TEILE = Object.keys(TEILE) as Teil[];

/** Abgewähltes fehlt, alles Unbekannte im Spielordner kommt immer mit. */
export function kopierauswahl(vorhanden: Pick<Ordnereintrag, "pfad">[], an: Record<Teil, boolean>): string[] | null {
  const ohne = new Set(ALLE_TEILE.filter((k) => !an[k]).flatMap((k) => TEILE[k]));
  return ohne.size ? vorhanden.map((e) => e.pfad).filter((p) => !ohne.has(p)) : null;
}

// ---------------------------------------------------------------- Exportieren

/** Von allein dabei; Welten, Logs und Bilder nur auf Wunsch */
const UEBLICH = new Set(["mods", "config", "options.txt", "resourcepacks", "shaderpacks", "datapacks", "kubejs", "defaultconfigs"]);
const PRIVAT = ["saves", "screenshots", "servers.dat", "logs", "crash-reports", "command_history.txt"] as const;

/** Bewusst Umgestelltes; alles darunter folgt, solange es selbst nicht genannt ist. */
export type Wahl = Readonly<Record<string, boolean>>;
export type Kinder = Readonly<Record<string, Ordnereintrag[] | undefined>>;

const darunter = (wahl: Wahl, pfad: string) => Object.keys(wahl).some((k) => k.startsWith(`${pfad}/`));

function geerbt(wahl: Wahl, pfad: string): boolean {
  for (let p = pfad; p; p = p.slice(0, Math.max(0, p.lastIndexOf("/")))) {
    const w = wahl[p];
    if (w !== undefined) return w;
  }
  return UEBLICH.has(pfad.split("/")[0] ?? "");
}

export function stand(wahl: Wahl, kinder: Kinder, pfad: string): boolean | "teils" {
  if (!darunter(wahl, pfad)) return geerbt(wahl, pfad);
  const alle = new Set((kinder[pfad] ?? []).map((k) => stand(wahl, kinder, k.pfad)));
  return alle.size === 1 ? ([...alle][0] ?? "teils") : "teils";
}

export function umstellen(wahl: Wahl, kinder: Kinder, pfad: string): Wahl {
  const neu = stand(wahl, kinder, pfad) !== true;
  return { ...Object.fromEntries(Object.entries(wahl).filter(([k]) => !k.startsWith(`${pfad}/`))), [pfad]: neu };
}

/** Pfade für das Programm: ganze Ordner, wo alles mitkommt, sonst die einzelnen Teile darin */
export function gewaehlte(wahl: Wahl, kinder: Kinder, pfade: string[]): string[] {
  return pfade.flatMap((p) => {
    const s = stand(wahl, kinder, p);
    return s === "teils" ? gewaehlte(wahl, kinder, (kinder[p] ?? []).map((k) => k.pfad)) : s ? [p] : [];
  });
}

export const privates = (auswahl: string[]) => PRIVAT.filter((p) => auswahl.some((a) => a === p || a.startsWith(`${p}/`)));

// ---------------------------------------------------------------- Ablegen

export interface Verteilung {
  packs: Datei[];
  /** Mods, Pakete und Welten: gehören in ein Profil */
  inhalte: Datei[];
  skins: Datei[];
  bilder: Datei[];
  fremd: Datei[];
}

export function verteilen(dateien: Datei[]): Verteilung {
  const v: Verteilung = { packs: [], inhalte: [], skins: [], bilder: [], fremd: [] };
  for (const d of dateien) {
    if (d.art === "modpack") v.packs.push(d);
    else if (d.art === "skin") v.skins.push(d);
    else if (d.art === "bild") v.bilder.push(d);
    else if (d.art === null || d.art === "clip" || d.art === "unbekannt") v.fremd.push(d);
    else v.inhalte.push(d);
  }
  return v;
}

export type Ort = "profil" | "skins" | "shop" | "sonst";

/** Solange die Datei schwebt, ist manches noch unklar; im Zweifel gilt es als passend. */
export function passtHier(dateien: Datei[], ort: Ort, dialogOffen: boolean): boolean {
  return dateien.some((d) => {
    if (d.art === null || d.art === "modpack") return true;
    if (dialogOffen) return false;
    if (ort === "profil") return !["skin", "bild", "clip", "unbekannt"].includes(d.art);
    // Ein Cape mit 64 × 32 Bildpunkten sieht aus wie ein alter Skin.
    if (ort === "shop") return d.art === "bild" || d.art === "skin";
    return ort === "skins" && d.art === "skin";
  });
}
