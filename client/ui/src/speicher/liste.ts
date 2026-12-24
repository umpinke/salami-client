import type { Profil } from "../bruecke/typen";
import type { Sortierung } from "./ansicht";
import { zuletztZuerst } from "./daten";

/** „1.21.11“ → „1.21“, „26.3-snapshot-2“ → „26.3“, „25w14a“ → „25w“, „b1.7.3“ → „b1.7“ */
export const hauptversion = (v: string) => /^\d\dw/.exec(v)?.[0] ?? /^[a-z]*\d+\.\d+/i.exec(v)?.[0] ?? v;

/** Zahlen zum Vergleichen. Wochenfassungen liegen ungefähr bei der Version ihres Jahres. */
function zahlen(v: string): number[] {
  const woche = /^(\d\d)w(\d\d)/.exec(v);
  if (woche) return [1, Math.min(21, Number(woche[1]) - 3), Number(woche[2]) / 100];
  // Beta und Alpha sind älter als alles andere.
  const vorne = /^b/i.test(v) ? [0, 1] : /^[a-z]/i.test(v) ? [0, 0] : [];
  const vorab = /-/.test(v) ? -0.5 : 0;
  const teile = (/\d+(\.\d+)*/.exec(v)?.[0] ?? "0").split(".").map(Number);
  return [...vorne, teile[0] ?? 0, teile[1] ?? 0, (teile[2] ?? 0) + vorab];
}

export function versionVergleichen(a: string, b: string): number {
  const [x, y] = [zahlen(a), zahlen(b)];
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

export interface Listenwunsch {
  suche: string;
  sortierung: Sortierung;
  /** Hauptversionen; solche ohne Profil zählen nicht */
  versionen: string[];
  gruppe: string | null;
}

export type Zeile = { art: "profil"; profil: Profil; nr: number } | { art: "version"; name: string };

export interface Profilansicht {
  zeilen: Zeile[];
  treffer: number;
  /** Hauptversion → Anzahl, neueste zuerst */
  versionen: [string, number][];
  gruppen: [string, number][];
  /** tatsächlich wirksame Filter */
  aktiveVersionen: string[];
  aktiveGruppe: string | null;
}

function zaehlen(werte: Iterable<string>): Map<string, number> {
  const m = new Map<string, number>();
  for (const w of werte) m.set(w, (m.get(w) ?? 0) + 1);
  return m;
}

export function ordnen(profile: Profil[], w: Listenwunsch, sprache: string): Profilansicht {
  const namen = new Intl.Collator(sprache, { numeric: true, sensitivity: "base" });
  const versionen = [...zaehlen(profile.map((p) => hauptversion(p.game_version)))].sort((a, b) => versionVergleichen(b[0], a[0]));
  const gruppen = [...zaehlen(profile.flatMap((p) => (p.group ? [p.group] : [])))].sort((a, b) => namen.compare(a[0], b[0]));
  const aktiveVersionen = w.versionen.filter((v) => versionen.some(([n]) => n === v));
  const aktiveGruppe = gruppen.some(([n]) => n === w.gruppe) ? w.gruppe : null;

  const worte = w.suche.toLocaleLowerCase(sprache).split(/\s+/).filter(Boolean);
  const passt = (p: Profil) => {
    if (aktiveGruppe && p.group !== aktiveGruppe) return false;
    if (aktiveVersionen.length && !aktiveVersionen.includes(hauptversion(p.game_version))) return false;
    const text = `${p.name} ${p.group ?? ""}`.toLocaleLowerCase(sprache);
    return worte.every((wort) => text.includes(wort));
  };
  const nachName = (a: Profil, b: Profil) => namen.compare(a.name, b.name);
  const reihe: Record<Sortierung, (a: Profil, b: Profil) => number> = {
    zuletzt: zuletztZuerst,
    name: nachName,
    erstellt: (a, b) => b.created - a.created,
    neueste: (a, b) => versionVergleichen(b.game_version, a.game_version) || nachName(a, b),
    aelteste: (a, b) => versionVergleichen(a.game_version, b.game_version) || nachName(a, b),
  };
  const treffer = profile.filter(passt).sort((a, b) => Number(b.pinned) - Number(a.pinned) || reihe[w.sortierung](a, b));

  let nr = 0;
  const alsZeile = (profil: Profil): Zeile => ({ art: "profil", profil, nr: ++nr });
  const zeilen: Zeile[] = [];
  if (aktiveVersionen.length) {
    const richtung = w.sortierung === "aelteste" ? [...versionen].reverse() : versionen;
    for (const [name] of richtung) {
      const teil = treffer.filter((p) => hauptversion(p.game_version) === name);
      if (teil.length) zeilen.push({ art: "version", name }, ...teil.map(alsZeile));
    }
  } else zeilen.push(...treffer.map(alsZeile));
  return { zeilen, treffer: treffer.length, versionen, gruppen, aktiveVersionen, aktiveGruppe };
}
