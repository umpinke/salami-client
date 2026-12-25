import type { Teilart } from "../../bruecke/dienste";
import type { Motiv } from "./drei/bilder";
import type { Stueck } from "./drei/puppe";
import type { Teil } from "./modell";

/** Was auf der Karte eines Teils zu sehen ist: die Figur nur mit diesem Teil */
export const motivVon = (art: Teilart, teil: Teil): Motiv =>
  art === "emote"
    ? { kennung: `emote/${teil.id}`, emote: teil as Motiv["emote"] }
    : { kennung: `${art}/${teil.id}`, stuecke: [(art === "buddy" ? { art, teil, platz: "shoulder" } : { art, teil }) as Stueck] };
