/** Regeln des Shops, ohne Oberfläche: was gesperrt ist, woher es kommt, was sich streitet. */
import type {
  Angelegtes,
  Anlegeschritt,
  Belohnungen,
  Buddyplatz,
  Bundle,
  Bundleteil,
  Emote,
  Hut,
  Katalog,
  Namen,
  Quest,
  Queststand,
  Shopteil,
  Teilart,
  Tragbar,
} from "../../bruecke/dienste";
import type { Sprache } from "../../sprache";
import type { Stueck } from "./drei/puppe";

export const BEREICHE = ["bundles", "punkte", "capes", "hat", "belt", "wings", "buddy", "emote", "mini"] as const;
export type Bereich = (typeof BEREICHE)[number];
export type Teil = Katalog["hats"][number] | Katalog["belts"][number] | Katalog["wings"][number] | Katalog["buddies"][number] | Emote;
export const PLAETZE: Buddyplatz[] = ["shoulder", "head", "hand", "follow"];
export const HOECHSTENS_BUDDYS = 3;

const SCHLUESSEL: Record<Sprache, string> = { de: "de_de", en: "en_us" };
export const nameVon = (n: Namen, s: Sprache): string => n[SCHLUESSEL[s]] ?? n.en_us;

export const liste = (k: Katalog, art: Teilart): Teil[] => ({ hat: k.hats, belt: k.belts, wings: k.wings, buddy: k.buddies, emote: k.emotes })[art];
export const teilVon = (k: Katalog, art: Teilart, id: string): Teil | undefined => liste(k, art).find((t) => t.id === id);

/** Auch wenn die Belohnungen unbekannt sind, gilt Gesperrtes als gesperrt. */
export const frei = (reward: string | undefined, b: Belohnungen | null): boolean => !reward || !!b?.rewards.includes(reward);

/** Gekauftes steht im Queststand, bevor die Belohnungen es sagen. */
export const gehoert = (reward: string | undefined, b: Belohnungen | null, q: Queststand | null): boolean =>
  frei(reward, b) || (q?.lage === "an" && !!reward && q.quests.gekauft.includes(reward));

// ---------------------------------------------------------------- Bundles

export type Bundlelage = "bald" | "laeuft" | "abholen" | "vorbei";

export function bundlelage(b: Pick<Bundle, "beginn" | "ende" | "abholbar_bis">, jetzt: number): Bundlelage {
  if (jetzt < b.beginn) return "bald";
  if (b.ende === null || jetzt < b.ende) return "laeuft";
  return jetzt < (b.abholbar_bis ?? b.ende) ? "abholen" : "vorbei";
}

/** Was bald endet, steht vorn; Dauerhaftes nach dem Befristeten, Kommendes und Vergangenes am Schluss. */
export function bundlesSortiert(bundles: Bundle[], jetzt: number): Bundle[] {
  const rang: Record<Bundlelage, number> = { laeuft: 0, abholen: 1, bald: 2, vorbei: 3 };
  return [...bundles].sort((a, b) => {
    const unterschied = rang[bundlelage(a, jetzt)] - rang[bundlelage(b, jetzt)];
    if (unterschied) return unterschied;
    return bundlelage(a, jetzt) === "bald" ? a.beginn - b.beginn : (a.ende ?? Infinity) === (b.ende ?? Infinity) ? 0 : (a.ende ?? Infinity) - (b.ende ?? Infinity);
  });
}

const TAG = 86_400_000;
/** Angebrochene Tage zählen mit: „noch 1 Tag“ heißt höchstens 24 Stunden. */
export const tageBis = (zeit: number, jetzt: number): number => Math.max(1, Math.ceil((zeit - jetzt) / TAG));

export const questVon = (q: Queststand | null, id: string): Quest | null => (q?.lage === "an" ? (q.quests.liste.find((x) => x.id === id) ?? null) : null);

export type Etappe =
  | { art: "meins" }
  | { art: "abholbar" }
  | { art: "laeuft"; minuten: number; ziel: number }
  /** Fortschritt unbekannt oder das Bundle läuft nicht */
  | { art: "zu"; ziel: number };

/** Gehört einem, auch wenn die Belohnungen das noch nicht sagen */
export const meinTeil = (i: Bundleteil, b: Belohnungen | null, q: Queststand | null): boolean => gehoert(i.reward, b, q) || !!questVon(q, i.quest)?.abgeholt;

export function etappe(i: Bundle["items"][number], b: Belohnungen | null, q: Queststand | null): Etappe {
  const quest = questVon(q, i.quest);
  if (meinTeil(i, b, q)) return { art: "meins" };
  if (!quest) return { art: "zu", ziel: i.minutes };
  return quest.geschafft ? { art: "abholbar" } : { art: "laeuft", minuten: quest.fortschritt, ziel: quest.ziel };
}

/** Reihenfolge auf der Seite: Abholbares zuerst, dann was gerade zählt (das Nächste vorn), Eigenes ans Ende –
 *  große Bundles haben mehr Teile, als auf einen Blick passen. */
const RANG: Record<Etappe["art"], number> = { abholbar: 0, laeuft: 1, zu: 2, meins: 3 };
export const etappenSortiert = <T extends { e: Etappe }>(liste: T[]): T[] => [...liste].sort((x, y) => RANG[x.e.art] - RANG[y.e.art]);

/** Abschnitte im Punkte-Shop: nach Preis, was einem schon gehört zuletzt. Leere fehlen. */
export type Preisstufe = "klein" | "mittel" | "gross" | "legendaer" | "meins";
const BIS: [Preisstufe, number][] = [["klein", 1000], ["mittel", 3000], ["gross", 7500], ["legendaer", Infinity]];
export function preisstufen(shop: Shopteil[], meins: (i: Shopteil) => boolean): [Preisstufe, Shopteil[]][] {
  const kisten = new Map<Preisstufe, Shopteil[]>([...BIS.map(([s]): [Preisstufe, Shopteil[]] => [s, []]), ["meins", []]]);
  for (const i of [...shop].sort((x, y) => x.price - y.price)) kisten.get(meins(i) ? "meins" : (BIS.find(([, bis]) => i.price <= bis) as [Preisstufe, number])[0])?.push(i);
  return [...kisten].filter(([, teile]) => teile.length > 0);
}

/** Woher ein gesperrtes Teil kommt; `null`: gerade gar nicht zu bekommen */
export type Herkunft = { art: "bundle"; bundle: Bundle; minuten: number; lage: Bundlelage } | { art: "quest"; quest: Quest } | { art: "punkte"; teil: Shopteil };

export function herkunft(k: Katalog, art: Teilart, id: string, q: Queststand | null, jetzt: number): Herkunft | null {
  const kaufbar = k.shop.find((x) => x.type === art && x.id === id);
  if (kaufbar) return { art: "punkte", teil: kaufbar };
  for (const b of bundlesSortiert(k.bundles, jetzt)) {
    const i = b.items.find((x) => x.type === art && x.id === id);
    if (i) return { art: "bundle", bundle: b, minuten: i.minutes, lage: bundlelage(b, jetzt) };
  }
  const quest = q?.lage === "an" ? q.quests.liste.find((x) => x.art === "sonder" && !x.abgeholt && x.belohnung.teile.some((t) => t.type === art && t.id === id)) : undefined;
  return quest ? { art: "quest", quest } : null;
}

// ---------------------------------------------------------------- Angelegtes

export const platzVon = (h: Pick<Hut, "slot">) => h.slot ?? "head";
export function streiten(a: Pick<Hut, "slot" | "covers">, b: Pick<Hut, "slot" | "covers">): boolean {
  return platzVon(a) === platzVon(b) || !!a.covers?.includes(platzVon(b)) || !!b.covers?.includes(platzVon(a));
}

/** `null`: Das Programm weiß es nicht. */
export function traegt(a: Angelegtes | null, art: Teilart, id: string): boolean | null {
  if (art === "emote" || !a) return null;
  if (art === "wings") return a.wings === null ? null : a.wings === id;
  if (art === "buddy") return a.buddies === null ? null : a.buddies.some((b) => b.id === id);
  const l = art === "hat" ? a.hats : a.belts;
  return l === null ? null : l.includes(id);
}

/** Alles Getragene, das der Katalog kennt */
export function outfit(k: Katalog | null, a: Angelegtes | null): Stueck[] {
  if (!k || !a) return [];
  const aus = <T extends { id: string }>(l: T[], ids: string[]) => ids.flatMap((id) => l.find((t) => t.id === id) ?? []);
  return [
    ...aus(k.hats, a.hats ?? []).map((teil): Stueck => ({ art: "hat", teil })),
    ...aus(k.belts, a.belts ?? []).map((teil): Stueck => ({ art: "belt", teil })),
    ...aus(k.wings, a.wings ? [a.wings] : []).map((teil): Stueck => ({ art: "wings", teil })),
    ...(a.buddies ?? []).flatMap((b): Stueck[] => {
      const teil = k.buddies.find((x) => x.id === b.id);
      return teil ? [{ art: "buddy", teil, platz: b.place }] : [];
    }),
  ];
}

/** `neu` dazu anprobieren; was denselben Platz braucht, geht ab. */
export function anprobieren(davor: Stueck[], neu: Stueck): Stueck[] {
  const bleibt = davor.filter((s) => {
    if (s.art !== neu.art) return true;
    if (s.art === "hat" && neu.art === "hat") return !streiten(s.teil, neu.teil);
    if (s.art === "belt" && neu.art === "belt") return (s.teil.slot ?? "hip") !== (neu.teil.slot ?? "hip");
    if (s.art === "buddy" && neu.art === "buddy") return s.teil.id !== neu.teil.id && s.platz !== neu.platz;
    return false;
  });
  return [...bleibt, neu];
}

/** Ab so vielen Teilen sähe man vor lauter Teilen die Figur nicht mehr. */
const GROSSES_SET = 12;

/**
 * Das ganze Set auf einmal: Streitet sich etwas, gewinnt das Teil, für das man länger spielt.
 * Große Sets zeigen von jeder Art nur das wertvollste Teil und nichts auf dem Rücken, wenn Flügel dabei sind.
 */
export function setAnprobe(k: Katalog, b: Bundle): Stueck[] {
  const alle = b.items.flatMap((i) => (i.type === "cape" ? [] : (stueckVon(k, i.type, i.id) ?? [])));
  if (b.items.length <= GROSSES_SET) return alle.reduce(anprobieren, []);
  const fluegel = alle.some((s) => s.art === "wings");
  const passt = alle.filter((s) => !(fluegel && s.art === "belt" && s.teil.slot === "back"));
  return passt.filter((s, i) => !passt.slice(i + 1).some((x) => x.art === s.art));
}

export function stueckVon(k: Katalog, art: Teilart, id: string, platz: Buddyplatz = "shoulder"): Stueck | null {
  const teil = teilVon(k, art, id);
  if (!teil || art === "emote") return null;
  return art === "buddy" ? { art, teil, platz } as Stueck : ({ art, teil } as Stueck);
}

export const anlegen = (teil: Tragbar, id: string, platz?: Buddyplatz): Anlegeschritt => ({ art: "anlegen", teil, id, ...(platz ? { platz } : {}) });

/** Was beim Anlegen von `neu` ab muss, für den Hinweis davor */
export const gehtAb = (davor: Stueck[], neu: Stueck): Stueck[] => {
  const danach = anprobieren(davor, neu);
  return davor.filter((s) => !danach.includes(s) && s.teil.id !== neu.teil.id);
};
