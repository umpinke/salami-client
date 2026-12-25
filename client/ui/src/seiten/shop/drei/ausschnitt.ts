/** Von wo und wie nah etwas zu sehen ist: Was gezeigt wird, passt immer ganz ins Bild. */
import { Box3 } from "three";
import type { Emote } from "../../../bruecke/dienste";
import { standzeit } from "./bewegung";
import type { Puppe, Stueck } from "./puppe";

export type Blick =
  | { art: "ganz" }
  | { art: "stueck"; stueck: Stueck }
  | { art: "cape" }
  | { art: "emote"; emote: Emote }
  | { art: "mini" };

export interface Aufnahme {
  quer: number;
  kasten: Box3;
  /** Die Figur selbst steht seitlich in der Mitte, nicht das Ganze. */
  mitte: boolean;
}

export const HOCH = 0.06;
const HINTEN = Math.PI;

/** Hängt das Teil überwiegend am Rücken? */
const hinten = (p: Puppe, s: Stueck) => {
  p.drehen(0, 0);
  const k = p.raum(s);
  // Ein Gurt läuft auch vorn herum: Beim Rückenplatz zählt, wohin das Teil weiter absteht.
  return s.art === "belt" && s.teil.slot === "back" ? -k.min.z > k.max.z : (k.min.z + k.max.z) / 2 < -1.5;
};

/** `nah`: für Karten; auf der Bühne ist mehr von der Figur zu sehen. Dreht die Puppe, wie sie dann stehen soll. */
export function aufnehmen(p: Puppe, b: Blick, nah: boolean): Aufnahme {
  const von = (quer: number) => {
    p.drehen(quer, HOCH);
    return quer;
  };
  const mit = (unten: number, oben: number, halb: number, dazu?: Box3) => {
    const k = p.koerperraum(unten, oben, halb);
    if (dazu) k.union(dazu);
    // Auf der Bühne trägt die Figur noch anderes; ein hoher Hut soll nicht oben anstoßen.
    if (!nah && oben === 8) k.max.y = Math.max(k.max.y, p.raum("alles").max.y);
    return k;
  };

  if (b.art === "ganz") {
    const quer = von(-0.4);
    return { quer, kasten: mit(-24, 8, 8, p.raum("alles")), mitte: true };
  }
  if (b.art === "cape") {
    const quer = von(HINTEN - 0.5);
    return { quer, kasten: mit(-24, 8, 8, p.raum("ruecken")), mitte: true };
  }
  if (b.art === "mini") {
    const quer = von(-0.4);
    return { quer, kasten: mit(nah ? -20 : -24, 8, 8, p.raum("mini")), mitte: false };
  }
  if (b.art === "emote") {
    const e = b.emote;
    const quer = von(e.costume ? 0.6 : 0.35);
    const kasten = new Box3();
    // Karten zeigen nur einen Augenblick, die Bühne den ganzen Ablauf.
    const ende = e.duration ?? 2;
    const zeiten = nah ? [standzeit(e)] : [0, 0.12, 0.25, 0.37, 0.5, 0.62, 0.75, 0.87, 1].map((x) => x * ende);
    for (const t of zeiten) {
      p.bewegen(0, { t, kraft: 1 });
      kasten.union(p.raum("alles"));
    }
    return { quer, kasten, mitte: !nah };
  }

  const { stueck: s } = b;
  if (s.art === "wings") {
    const quer = von(HINTEN - 0.35);
    return { quer, kasten: mit(-24, 8, 7, p.raum(s)), mitte: true };
  }
  if (s.art === "belt") {
    const platz = s.teil.slot ?? "hip";
    const quer = von(hinten(p, s) ? HINTEN - 0.55 : -0.45);
    const [unten, oben] = nah ? ({ neck: [-9, 6], back: [-14, 4], hip: [-20, -4], tail: [-22, -6] } as const)[platz] : platz === "neck" ? [-14, 8] : [-24, 8];
    return { quer, kasten: mit(unten, oben, nah ? 6 : 7, p.raum(s)), mitte: !nah };
  }
  if (s.art === "buddy") {
    const quer = von({ hand: -0.55, shoulder: -0.5, head: -0.35, follow: -0.4 }[s.platz]);
    const unten = { hand: -24, shoulder: nah ? -6 : -14, head: nah ? -4 : -12, follow: -24 }[s.platz];
    return { quer, kasten: mit(unten, 8, nah ? 5 : 7, p.raum(s)), mitte: false };
  }
  const quer = von(-0.35);
  return { quer, kasten: mit(nah ? -5 : -10, nah ? 11 : 8, nah ? 5 : 7, p.raum(s)), mitte: true };
}
