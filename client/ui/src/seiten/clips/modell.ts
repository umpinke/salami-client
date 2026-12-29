import type { Clip, Clipeinstellungen, Clipstand } from "../../bruecke/clips";

export type Clipsortierung = "neu" | "alt" | "gross";

export function gefiltert(alle: Clip[], suche: string, sortierung: Clipsortierung, nurFavoriten: boolean): Clip[] {
  const worte = suche.toLowerCase().split(/\s+/).filter(Boolean);
  const passt = (c: Clip) => {
    const text = `${c.name} ${c.spiel ?? ""}`.toLowerCase();
    return (!nurFavoriten || c.favorit) && worte.every((w) => text.includes(w));
  };
  const ordnung = { neu: (a: Clip, b: Clip) => b.zeit - a.zeit, alt: (a: Clip, b: Clip) => a.zeit - b.zeit, gross: (a: Clip, b: Clip) => b.groesse - a.groesse };
  return alle.filter(passt).sort(ordnung[sortierung]);
}

/** Was der Spieler sieht: „aus“ meldet das Programm auch, solange nur kein Spiel läuft. */
export type Anzeige = "aus" | "bereit" | "sucht" | "laeuft" | "pausiert" | "fehler";
export function anzeige(stand: Clipstand | null, e: Clipeinstellungen | null): Anzeige {
  if (!stand?.verfuegbar || !e?.enabled) return "aus";
  const art = stand.stand.art;
  return art === "aus" ? "bereit" : art === "wartet" ? "sucht" : art;
}

/** Läuft das Mikrofon gerade mit? In der Pause gibt das Programm es frei. */
export const mikrofonAn = (stand: Clipstand | null, e: Clipeinstellungen | null) =>
  ["sucht", "laeuft"].includes(anzeige(stand, e)) && !!e?.capture_microphone && !stand?.hinweise.includes("kein_mikrofon");

/** „0:30“, mit `genau` „0:30,4“ */
export function uhr(sekunden: number, komma?: string): string {
  const zehntel = Math.round(sekunden * 10);
  const ganz = komma ? Math.floor(zehntel / 10) : Math.round(sekunden);
  const s = `${Math.floor(ganz / 60)}:${String(ganz % 60).padStart(2, "0")}`;
  return komma ? `${s}${komma}${zehntel % 10}` : s;
}

/** Arbeitsspeicher während der Aufnahme, in Bytes: Bild und höchstens zwei Tonspuren */
export const ringgroesse = (e: Pick<Clipeinstellungen, "bitrate_kbps" | "pre_roll_seconds" | "post_roll_seconds">) => ((e.bitrate_kbps + 400) * 125 * (e.pre_roll_seconds + e.post_roll_seconds + 2) * 11) / 10;

/** Hier entsteht das Vorschaubild: kurz vor dem Ende, dort ist meist das passiert, weswegen gespeichert wurde. */
export const titelstelle = (laenge: number) => (laenge > 6 ? laenge - 3 : laenge / 2);

// ---- Schneiden

export const KUERZESTE = 1;

export interface Schnitt {
  ab: number;
  bis: number;
}

/** Der Anfang liegt immer auf einer Schnittstelle, der nächsten in der Nähe. */
export function anfangAuf(stellen: number[], wunsch: number, bis: number): number {
  const erlaubt = stellen.filter((s) => s <= bis - KUERZESTE);
  return erlaubt.reduce((beste, s) => (Math.abs(s - wunsch) < Math.abs(beste - wunsch) ? s : beste), stellen[0] ?? 0);
}

export const endeAuf = (wunsch: number, ab: number, laenge: number) => Math.min(laenge, Math.max(wunsch, Math.min(laenge, ab + KUERZESTE)));

/** Pfeiltasten am Griff: links/rechts ein Schritt, mit Umschalt fünf, Pos1/Ende bis zum Anschlag. `null`: andere Taste */
export function griffTaste(griff: "ab" | "bis", taste: string, umschalt: boolean, s: Schnitt, stellen: number[], laenge: number): Schnitt | null {
  const richtung = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[taste];
  if (!richtung && taste !== "Home" && taste !== "End") return null;
  if (griff === "bis") {
    const wunsch = taste === "Home" ? 0 : taste === "End" ? laenge : s.bis + (richtung ?? 0) * (umschalt ? 1 : 0.1);
    return { ...s, bis: endeAuf(Math.round(wunsch * 1000) / 1000, s.ab, laenge) };
  }
  if (taste === "Home") return { ...s, ab: stellen[0] ?? 0 };
  const erlaubt = stellen.filter((x) => x <= s.bis - KUERZESTE);
  if (!erlaubt.length) return s;
  if (taste === "End") return { ...s, ab: erlaubt.at(-1) ?? 0 };
  const jetzt = erlaubt.findLastIndex((x) => x <= s.ab + 0.001);
  const ziel = Math.max(0, Math.min(erlaubt.length - 1, jetzt + (richtung ?? 0) * (umschalt ? 5 : 1)));
  return { ...s, ab: erlaubt[ziel] ?? 0 };
}

// ---- Tasten

const BESONDERE = ["Insert", "Delete", "Home", "End", "PageUp", "PageDown", "Pause", "ScrollLock"];
const ZUSATZ = ["Control", "Alt", "Shift", "Meta", "AltGraph"];

type Tastendruck = Pick<KeyboardEvent, "key" | "code" | "ctrlKey" | "altKey" | "shiftKey" | "metaKey">;

/** `null`: noch keine richtige Taste, nur Strg oder Ähnliches; `falsch`: geht nicht als Belegung */
export function kuerzelVon(e: Tastendruck, mac: boolean): string | "falsch" | null {
  if (ZUSATZ.includes(e.key)) return null;
  const buchstabe = /^(?:Key([A-Z])|Digit(\d))$/.exec(e.code);
  const taste = /^F([1-9]|1\d|2[0-4])$/.test(e.code) ? e.code : BESONDERE.includes(e.code) && !(mac && ["Pause", "ScrollLock"].includes(e.code)) ? e.code : (buchstabe?.[1] ?? buchstabe?.[2]);
  if (!taste || (buchstabe && !(e.ctrlKey || e.altKey || e.metaKey))) return "falsch";
  return [e.ctrlKey && "Ctrl", e.altKey && "Alt", e.shiftKey && "Shift", e.metaKey && "Meta", taste].filter(Boolean).join("+");
}

const DEUTSCH: Record<string, string> = { Ctrl: "Strg", Shift: "Umschalt", Insert: "Einfg", Delete: "Entf", Home: "Pos1", End: "Ende", PageUp: "Bild auf", PageDown: "Bild ab", ScrollLock: "Rollen", Meta: "Win" };
const MAC: Record<string, string> = { Ctrl: "⌃", Alt: "⌥", Shift: "⇧", Meta: "⌘" };

/** So steht die Taste auf der Tastatur. */
export function tasteZeigen(kuerzel: string, sprache: "de" | "en", mac: boolean): string {
  const teile = kuerzel.split("+").map((t) => (mac && MAC[t]) || (sprache === "de" && DEUTSCH[t]) || (t === "Meta" ? "Win" : t));
  return teile.join(mac ? " " : "+");
}
