import { useAnsicht } from "../speicher/ansicht";
import { de, type Texte } from "./de";
import { en } from "./en";

export const SPRACHEN = { de: "Deutsch", en: "English" } as const;
export type Sprache = keyof typeof SPRACHEN;

const TEXTE: Record<Sprache, Texte> = { de, en };

export const useT = (): Texte => TEXTE[useAnsicht((s) => s.sprache)];
/** Für Handlungen außerhalb der Bauteile */
export const texte = (): Texte => TEXTE[useAnsicht.getState().sprache];

/** Systemsprache, wenn es sie gibt, sonst Englisch */
export function systemsprache(liste: readonly string[] = navigator.languages): Sprache {
  for (const s of liste) {
    const kurz = s.slice(0, 2).toLowerCase();
    if (kurz in SPRACHEN) return kurz as Sprache;
  }
  return "en";
}

const TAG = 86_400_000;

/** „gerade eben“, „vor 5 Minuten“, „gestern“, „vor 2 Wochen“; `null` heißt nie. */
export function wann(zeit: number | null | undefined, sprache: Sprache, jetzt = Date.now()): string {
  const t = TEXTE[sprache].zeit;
  if (!zeit) return t.nie;
  const vorbei = Math.max(0, jetzt - zeit);
  const f = new Intl.RelativeTimeFormat(sprache, { numeric: "auto" });
  if (vorbei < 120_000) return t.geradeEben;
  if (vorbei < 3_600_000) return f.format(-Math.floor(vorbei / 60_000), "minute");
  const mitternacht = (ms: number) => new Date(ms).setHours(0, 0, 0, 0);
  const tage = Math.round((mitternacht(jetzt) - mitternacht(zeit)) / TAG);
  if (tage <= 0) return f.format(-Math.floor(vorbei / 3_600_000), "hour");
  if (tage < 7) return f.format(-tage, "day");
  if (tage < 31) return f.format(-Math.floor(tage / 7), "week");
  if (tage < 365) return f.format(-Math.max(1, Math.floor(tage / 30.5)), "month");
  return f.format(-Math.floor(tage / 365), "year");
}

/** Einen `NumberFormat` anzulegen ist teuer, und Listen mit Zeiten brauchen bei jedem Bild viele. */
const EINHEITEN = new Map<string, Intl.NumberFormat>();
function einheit(sprache: Sprache, unit: string): Intl.NumberFormat {
  const schluessel = `${sprache}/${unit}`;
  let f = EINHEITEN.get(schluessel);
  if (!f) EINHEITEN.set(schluessel, (f = new Intl.NumberFormat(sprache, { style: "unit", unit, unitDisplay: "short" })));
  return f;
}

/** „3 Std. 25 Min.“, unter einer Minute in Sekunden */
export function dauer(sekunden: number, sprache: Sprache): string {
  const teil = (wert: number, unit: string) => einheit(sprache, unit).format(wert);
  if (sekunden < 60) return teil(Math.floor(sekunden), "second");
  const minuten = Math.floor(sekunden / 60);
  const stunden = Math.floor(minuten / 60);
  const rest = minuten % 60;
  if (!stunden) return teil(minuten, "minute");
  return rest ? `${teil(stunden, "hour")} ${teil(rest, "minute")}` : teil(stunden, "hour");
}

export const prozent = (anteil: number, sprache: Sprache) =>
  new Intl.NumberFormat(sprache, { style: "percent", maximumFractionDigits: 0 }).format(anteil);
