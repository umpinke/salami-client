/** Alles, was man als Cape wählen kann, in einer Form */
import {
  type Bundleteil,
  bildVomCapestreifen,
  bildVomEigenenCape,
  bildVomGaleriecape,
  type Belohnungen,
  type Capesammlung,
  type EigenesCape,
  type Galerie,
  type Galeriecape,
  bildZumPruefen,
  type Wartend,
} from "../../bruecke/dienste";
import type { Sprache } from "../../sprache";
import type { Texte } from "../../sprache/de";
import { MITGELIEFERT, streifen, type Mitgeliefert, type Umhang } from "./drei/umhaenge";
import { nameVon } from "./modell";

export interface Capewahl {
  /** „“: kein Cape */
  id: string;
  name: string;
  umhang: Umhang | null;
  bewegt: boolean;
  /** getragen; `null`: unbekannt */
  an: boolean | null;
  /** fehlende Belohnung eines mitgelieferten Capes */
  gesperrt: string | null;
  mitgeliefert?: Mitgeliefert;
  eigen?: EigenesCape;
  galerie?: Galeriecape;
  wartend?: Wartend;
}

const eigenerUmhang = (c: EigenesCape): Umhang | null =>
  c.bild === null ? null : { kennung: `eigen:${c.id}`, bild: bildVomEigenenCape(c.id), bogen: c.bewegung ? streifen(bildVomCapestreifen(c.bild, c.bewegung), c.bewegung) : undefined };

export function salamiCapes(t: Texte["shopSeite"]["capes"], sprache: Sprache, s: Capesammlung | undefined, g: Galerie | undefined, b: Belohnungen | undefined): Capewahl[] {
  const an = (id: string | null) => (s ? s.selected === id : null);
  return [
    { id: "", name: t.keins, umhang: null, bewegt: false, an: an(null), gesperrt: null },
    ...MITGELIEFERT.map((m): Capewahl => {
      const reward = b?.capes[m.id];
      return {
        id: `builtin:${m.id}`,
        name: m.id === "neon" ? t.neon : t.prisma,
        umhang: m.umhang,
        bewegt: true,
        an: an(`builtin:${m.id}`),
        gesperrt: reward && !b?.rewards.includes(reward) ? reward : null,
        mitgeliefert: m,
      };
    }),
    ...(g?.capes ?? []).filter((c) => c.offiziell).map((c, i) => ausGalerie(c, c.names ? nameVon(c.names, sprache) : t.galerieName(i + 1), s)),
  ];
}

const ausGalerie = (c: Galeriecape, name: string, s: Capesammlung | undefined): Capewahl => ({
  id: `galerie:${c.bild}`,
  name,
  umhang: { kennung: `galerie:${c.bild}`, bild: bildVomGaleriecape(c.bild), bogen: c.bewegung ? streifen(bildVomCapestreifen(c.bild, c.bewegung), c.bewegung) : undefined },
  bewegt: !!c.bewegung,
  an: s ? !!c.eigenes && s.selected === c.eigenes : null,
  gesperrt: null,
  galerie: c,
});

/** Ein Cape, das es in einem Bundle oder im Punkte-Shop gibt. In der Galerie steht es erst, wenn es einem gehört. */
export function bundleCape(i: Pick<Bundleteil, "id" | "names" | "reward" | "cape">, name: string, meins: boolean, s: Capesammlung | undefined, g: Galerie | undefined): Capewahl {
  const gesperrt = meins ? null : i.reward;
  if (!i.cape) return { id: `bundle:${i.id}`, name, umhang: null, bewegt: false, an: null, gesperrt: gesperrt ?? i.reward };
  const da = g?.capes.find((c) => c.bild === i.cape);
  const eigenes = s?.capes.find((c) => c.bild === i.cape)?.id ?? null;
  const c: Galeriecape = da ?? { bild: i.cape, offiziell: true, names: i.names, seit: 0, traeger: 0, bewegung: g?.bewegungen?.[i.cape] ?? null, eigenes };
  return { ...ausGalerie(c, name, s), gesperrt };
}

/** Namen gibt es dort nicht; das älteste ist die Nummer 1, damit neue die Nummern nicht verschieben. */
export function galerieCapes(t: Texte["shopSeite"]["capes"], s: Capesammlung | undefined, g: Galerie | undefined): Capewahl[] {
  const l = (g?.capes ?? []).filter((c) => !c.offiziell);
  return l.map((c, i) => ausGalerie(c, t.galerieName(l.length - i), s));
}

export const wartendeCapes = (t: Texte["shopSeite"]["capes"], l: Wartend[]): Capewahl[] =>
  l.map((c) => ({
    id: `pruefen:${c.bild}`,
    name: c.von ? t.pruefen.von(c.von) : t.pruefen.unbekannt,
    umhang: { kennung: `pruefen:${c.bild}`, bild: bildZumPruefen(c.bild) },
    bewegt: false,
    an: null,
    gesperrt: null,
    wartend: c,
  }));

export const eigeneCapes = (s: Capesammlung | undefined): Capewahl[] =>
  (s?.capes ?? []).map((c) => ({ id: `eigen:${c.id}`, name: c.name, umhang: eigenerUmhang(c), bewegt: !!c.bewegung, an: s?.selected === c.id, gesperrt: null, eigen: c }));

/** Was die Figur gerade am Rücken hat, soweit es vom Salami Client kommt */
export function getragenesCape(s: Capesammlung | undefined): Umhang | null {
  if (!s?.selected) return null;
  const mit = MITGELIEFERT.find((m) => s.selected === `builtin:${m.id}`);
  if (mit) return mit.umhang;
  const eigen = s.capes.find((c) => c.id === s.selected);
  return eigen ? eigenerUmhang(eigen) : null;
}
