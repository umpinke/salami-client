// Rechnen und Ordnen für den Reiter „Inhalte“, ohne Oberfläche.
import type { Aktualisierung, EigeneDatei, Inhalt, InhaltArt, Kurzinfo, Plattform, Profilinhalte } from "../../bruecke/typen";

export interface Eintrag {
  /** ID des Inhalts oder Kennung der eigenen Datei */
  id: string;
  eigen: boolean;
  art: InhaltArt;
  name: string;
  datei: string;
  version: string | null;
  an: boolean;
  pausiert: boolean;
  ausPack: boolean;
  plattform: Plattform | null;
  projekt: string | null;
  bild: string | null;
}

export type Filter = "alle" | "an" | "aus" | "neu" | "pack" | "eigene";
export type Reihe = "name" | "neu" | "an";

export const kurzSchluessel = (plattform: Plattform, projekt: string) => `${plattform}:${projekt}`;

function dateiname(i: Inhalt): string {
  if (i.file_name_override) return i.file_name_override;
  const q = i.source;
  if ("file_name" in q) return q.file_name;
  return q.type === "maven" ? q.coordinates : q.name;
}

/** `sodium-fabric-0.6.jar.disabled` → `sodium-fabric-0.6` */
const ohneEndung = (name: string) => name.replace(/\.disabled$/, "").replace(/\.(jar|zip)$/, "");

function vomInhalt(i: Inhalt, kurz: Record<string, Kurzinfo | null>): Eintrag {
  const q = i.source;
  const plattform = q.type === "modrinth" || q.type === "curse_forge" ? q.type : null;
  const projekt = plattform && "project_id" in q ? String(q.project_id) : null;
  const info = plattform && projekt ? kurz[kurzSchluessel(plattform, projekt)] : null;
  const datei = dateiname(i);
  return {
    id: i.id,
    eigen: false,
    art: i.kind,
    name: i.display_name ?? info?.titel ?? ohneEndung(datei),
    datei,
    version: i.version,
    an: i.enabled,
    pausiert: !i.updates_enabled,
    ausPack: i.modpack_origin !== null,
    plattform,
    projekt,
    bild: info?.bild ?? null,
  };
}

function vonDerDatei(d: EigeneDatei): Eintrag {
  const [a] = d.angaben;
  return {
    id: d.kennung,
    eigen: true,
    art: d.art,
    name: a?.name || ohneEndung(d.name),
    datei: d.name,
    version: a?.version || null,
    an: d.an,
    pausiert: false,
    ausPack: false,
    plattform: null,
    projekt: null,
    bild: null,
  };
}

export const eintraege = (l: Profilinhalte, kurz: Record<string, Kurzinfo | null>): Eintrag[] => [
  ...l.inhalte.map((i) => vomInhalt(i, kurz)),
  ...l.eigene.map(vonDerDatei),
];

export type Updates = Record<string, Aktualisierung>;

export function auswaehlen(liste: Eintrag[], w: { suche: string; filter: Filter; reihe: Reihe }, updates: Updates, sprache: string): Eintrag[] {
  const namen = new Intl.Collator(sprache, { numeric: true, sensitivity: "base" });
  const worte = w.suche.toLocaleLowerCase(sprache).split(/\s+/).filter(Boolean);
  const geht: Record<Filter, (e: Eintrag) => boolean> = {
    alle: () => true,
    an: (e) => e.an,
    aus: (e) => !e.an,
    neu: (e) => e.id in updates,
    pack: (e) => e.ausPack,
    eigene: (e) => e.eigen,
  };
  const vorn: Record<Reihe, (e: Eintrag) => boolean> = { name: () => false, neu: (e) => e.id in updates, an: (e) => e.an };
  return liste
    .filter((e) => {
      if (!geht[w.filter](e)) return false;
      const text = `${e.name} ${e.datei}`.toLocaleLowerCase(sprache);
      return worte.every((wort) => text.includes(wort));
    })
    .sort((a, b) => Number(vorn[w.reihe](b)) - Number(vorn[w.reihe](a)) || namen.compare(a.name, b.name));
}

/** Umschalt + Klick: alles zwischen dem letzten und diesem Eintrag */
export function bereich(ids: string[], von: string | null, bis: string): string[] {
  const [a, b] = [ids.indexOf(von ?? ""), ids.indexOf(bis)];
  if (a < 0 || b < 0) return [bis];
  return ids.slice(Math.min(a, b), Math.max(a, b) + 1);
}

/** Salami-Mods, die wirklich laufen: Fehlt oder ruht eine benötigte, fällt auch die weg, die sie braucht. */
export function salamiAktiv(mods: { id: string; braucht: string[]; verfuegbar: boolean }[], aus: Set<string>): Set<string> {
  let da = mods.filter((m) => m.verfuegbar && !aus.has(m.id));
  for (;;) {
    const ids = new Set(da.map((m) => m.id));
    const rest = da.filter((m) => m.braucht.every((b) => ids.has(b)));
    if (rest.length === da.length) return ids;
    da = rest;
  }
}

/** Minecraft-Farbcodes wie `§a` */
export const ohneFarbcodes = (text: string) => text.replace(/§./gu, "").trim() || text;

/** Vier Stufen wie im Spiel, 4 ist die beste */
export const pingstufe = (ms: number): 1 | 2 | 3 | 4 => (ms < 80 ? 4 : ms < 160 ? 3 : ms < 320 ? 2 : 1);
