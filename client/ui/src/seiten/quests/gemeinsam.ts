import type { Quest } from "../../bruecke/dienste";
import { dauer, texte, type Sprache } from "../../sprache";
import type { Texte } from "../../sprache/de";

type Einheit = "minuten" | "stunden" | "tage" | "fotos" | "clips" | "capes";
/** Einheit und ob ein Handy nötig ist; der Server schickt beides nicht mit. */
const ANGABEN: Record<string, { einheit: Einheit; handy?: true }> = {
  "d-play5": { einheit: "minuten" },
  "d-play30": { einheit: "minuten" },
  "d-shot": { einheit: "fotos", handy: true },
  "w-play5h": { einheit: "minuten" },
  "w-days3": { einheit: "tage" },
  "w-clip": { einheit: "clips", handy: true },
  "a-shot1": { einheit: "fotos", handy: true },
  "a-shot25": { einheit: "fotos", handy: true },
  "a-shot100": { einheit: "fotos", handy: true },
  "a-clip1": { einheit: "clips", handy: true },
  "a-cape1": { einheit: "capes" },
  "a-cape-ok": { einheit: "capes" },
  "a-hours10": { einheit: "stunden" },
  "a-hours50": { einheit: "stunden" },
  "a-hours200": { einheit: "stunden" },
  "a-streak7": { einheit: "tage" },
  "a-streak30": { einheit: "tage" },
};

const inMinuten = (q: Quest) => q.art === "sonder" || q.art === "bundle";

/** Unbekannte Quests zeigt der Launcher nicht: Er wüsste nicht, was zu tun ist. */
export const bekannt = (q: Quest): boolean => (inMinuten(q) ? !!q.names || q.id in texte().gemein.quests.texte : q.id in ANGABEN);
/** Bundles stehen mit ihren Etappen im Shop, nicht bei den Quests. */
export const aufQuestseite = (q: Quest): boolean => q.art !== "bundle" && bekannt(q);
export const bereit = (q: Quest): boolean => q.geschafft && !q.abgeholt;
export const brauchtHandy = (q: Quest): boolean => ANGABEN[q.id]?.handy === true;

const eigenerName = (q: Quest, sprache: Sprache) => (q.names ? ((sprache === "de" ? q.names.de_de : undefined) ?? q.names.en_us) : null);
const zeit = (minuten: number, sprache: Sprache) => dauer(minuten * 60, sprache);
/** Unter einer Minute zeigt `dauer` Sekunden; hier zählen nur ganze Minuten. */
const nullMinuten = (sprache: Sprache) => new Intl.NumberFormat(sprache, { style: "unit", unit: "minute", unitDisplay: "short" }).format(0);

export function questname(q: Quest, t: Texte, sprache: Sprache): string {
  return eigenerName(q, sprache) ?? t.gemein.quests.texte[q.id]?.[0] ?? q.id;
}

export function questtext(q: Quest, t: Texte, sprache: Sprache): string {
  return t.gemein.quests.texte[q.id]?.[1] ?? t.gemein.quests.sonderAllgemein(zeit(q.ziel, sprache));
}

/** „3 Std. 25 Min. von 10 Std.“ oder „11 von 25 Bildern“ */
export function fortschritt(q: Quest, t: Texte, sprache: Sprache): string {
  const x = t.gemein.quests;
  const einheit = inMinuten(q) ? "minuten" : (ANGABEN[q.id]?.einheit ?? "minuten");
  if (einheit === "minuten" || einheit === "stunden") {
    const mal = einheit === "stunden" ? 60 : 1;
    const da = Math.floor(q.fortschritt * mal);
    return x.von(da ? zeit(da, sprache) : nullMinuten(sprache), zeit(q.ziel * mal, sprache));
  }
  return x.von(String(Math.floor(q.fortschritt)), x.anzahl[einheit](q.ziel));
}

export const anteil = (q: Quest) => (q.geschafft ? 1 : q.ziel > 0 ? Math.min(1, Math.max(0, q.fortschritt / q.ziel)) : 0);

/** Ab zwei Tagen wie `tageBis` im Shop: der angefangene Tag zählt mit. */
const teile = (ms: number): [number, "day" | "hour" | "minute"] => {
  const minuten = Math.max(1, Math.ceil(ms / 60_000));
  if (minuten < 60) return [minuten, "minute"];
  const stunden = Math.round(minuten / 60);
  return stunden < 48 ? [stunden, "hour"] : [Math.ceil(minuten / 1440), "day"];
};
/** „3 Tage“, „5 Stunden“ */
export function rest(ms: number, sprache: Sprache): string {
  const [wert, unit] = teile(ms);
  return new Intl.NumberFormat(sprache, { style: "unit", unit, unitDisplay: "long" }).format(wert);
}
/** „in 3 Tagen“ */
export function inZeit(ms: number, sprache: Sprache): string {
  const [wert, unit] = teile(ms);
  return new Intl.RelativeTimeFormat(sprache).format(wert, unit);
}

/** Bis wann man noch etwas davon hat; `null`: für immer */
export function frist(q: Quest, t: Texte, sprache: Sprache, jetzt: number): string | null {
  const x = t.gemein.quests;
  if (q.ende !== null && jetzt < q.ende) return x.nochBis(rest(q.ende - jetzt, sprache));
  if (q.ende !== null && q.abholbar_bis !== null && jetzt < q.abholbar_bis) return x.abholenBis(rest(q.abholbar_bis - jetzt, sprache));
  return null;
}

/** Die Quest für die Startseite: läuft noch oder wartet aufs Abholen. */
export function sonderquest(liste: Quest[], jetzt: number): Quest | null {
  const offen = liste.filter((q) => q.art === "sonder" && bekannt(q) && !q.abgeholt && (q.beginn ?? 0) <= jetzt && ((q.ende ?? Infinity) > jetzt || (q.geschafft && (q.abholbar_bis ?? Infinity) > jetzt)));
  return offen.sort((a, b) => (a.ende ?? Infinity) - (b.ende ?? Infinity))[0] ?? null;
}

export type Abschnittsart = "bereit" | Exclude<Quest["art"], "bundle">;

/** Alles Abholbare steht gemeinsam ganz oben, der Rest darunter nach Art. */
export function aufgeteilt(liste: Quest[]): [Abschnittsart, Quest[]][] {
  const alle = liste.filter(aufQuestseite);
  const arten = ["sonder", "taeglich", "woechentlich", "erfolg"] as const;
  const raus: [Abschnittsart, Quest[]][] = [["bereit", arten.flatMap((a) => alle.filter((q) => q.art === a && bereit(q)))]];
  for (const a of arten) raus.push([a, sortiert(alle.filter((q) => q.art === a && !bereit(q)))]);
  return raus.filter(([, quests]) => quests.length);
}

/** Laufendes nach Fortschritt, Erledigtes ans Ende */
function sortiert(liste: Quest[]): Quest[] {
  const rang = (q: Quest) => (q.abgeholt ? 1 : 0);
  return [...liste].sort((a, b) => rang(a) - rang(b) || (a.abgeholt ? 0 : anteil(b) - anteil(a)));
}

/** Was es außer Punkten gibt */
export function belohnungen(q: Quest, t: Texte): string[] {
  const x = t.gemein.quests;
  const { sticker, titel, teile: sachen } = q.belohnung;
  const rang = titel ? x.raenge[titel as keyof typeof x.raenge] : undefined;
  const bild = sticker ? x.stickernamen[sticker as keyof typeof x.stickernamen] : undefined;
  return [
    ...sachen.map((s) => {
      const name = x.teilnamen[s.id];
      return name ? x.benannt(x.teil[s.type], name) : x.teil[s.type];
    }),
    ...(bild ? [x.benannt(x.sticker, bild)] : []),
    ...(rang ? [x.titelBelohnung(rang)] : []),
  ];
}
