/**
 * Mehrere Cosmetics zugleich: je Platz ein Teil. Welchen Platz ein Teil hat, steht im Katalog (`slot`, `covers`),
 * bei Buddys wählt man ihn. Dieselben Regeln wie Cape-Server (`hats.mjs`, `belts.mjs`, `server.mjs`) und Mod.
 */
import { hatsClash, type CatalogBelt, type CatalogBuddy, type CatalogHat, type CatalogWings } from "./salami-cosmetics-service";
import type { Worn, WornBuddy } from "./salami-worn-service";

/** Ein Teil, das die Figur trägt. */
export type Piece =
  | { type: "hat"; item: CatalogHat }
  | { type: "belt"; item: CatalogBelt }
  | { type: "wings"; item: CatalogWings }
  | { type: "buddy"; item: CatalogBuddy; place: WornBuddy["place"] };

export type PieceType = Piece["type"];

/** Was sich tragen lässt, aus den Katalogen. */
export interface Wardrobe {
  hats: CatalogHat[];
  belts: CatalogBelt[];
  wings: CatalogWings[];
  buddies: CatalogBuddy[];
}

const MAX_HATS = 3;
const MAX_BELTS = 4;
const MAX_BUDDIES = 3;
/** Plätze für den nächsten Buddy, der beste zuerst. */
const PLACE_ORDER: WornBuddy["place"][] = ["shoulder", "follow", "hand", "head"];

export const samePiece = (a: Piece, b: Piece) => a.type === b.type && a.item.id === b.item.id;

/** Geht nur eines von beiden? */
function piecesClash(a: Piece, b: Piece): boolean {
  if (samePiece(a, b)) return true;
  if (a.type === "hat" && b.type === "hat") return hatsClash(a.item, b.item);
  if (a.type === "belt" && b.type === "belt") return a.item.slot === b.item.slot;
  if (a.type === "buddy" && b.type === "buddy") return a.place === b.place;
  return a.type === "wings" && b.type === "wings";
}

/** Legt `piece` dazu. Was sich nicht mit ihm verträgt, fällt weg, beim vierten Buddy der, der am längsten dabei ist. */
export function putOn(outfit: Piece[], piece: Piece): Piece[] {
  const kept = outfit.filter((other) => !piecesClash(other, piece));
  const buddies = kept.filter((other) => other.type === "buddy");
  const tooMany = piece.type === "buddy" && buddies.length >= MAX_BUDDIES ? buddies[0] : null;
  return [...kept.filter((other) => other !== tooMany), piece];
}

/** Was {@link putOn} dafür ablegt. */
export function replacedBy(outfit: Piece[], piece: Piece): Piece[] {
  const next = putOn(outfit, piece);
  return outfit.filter((other) => !next.includes(other) && !samePiece(other, piece));
}

/** Wo ein Buddy ist oder hinkäme: ein freier Platz, und wenn schon alle erlaubten dabei sind, der des ersten. */
export function placeFor(outfit: Piece[], buddy: string): WornBuddy["place"] {
  const worn = outfit.flatMap((piece) => (piece.type === "buddy" ? [piece] : []));
  const own = worn.find((piece) => piece.item.id === buddy);
  if (own || worn.length >= MAX_BUDDIES) return (own ?? worn[0]).place;
  return PLACE_ORDER.find((place) => !worn.some((piece) => piece.place === place)) ?? PLACE_ORDER[0];
}

/** Die getragenen Teile mit ihren Modellen; was nicht im Katalog steht, fehlt. */
export function outfitOf(worn: Worn, wardrobe: Wardrobe): Piece[] {
  const found = <T extends { id: string }>(items: T[], ids: string[]) =>
    ids.flatMap((id) => items.find((item) => item.id === id) ?? []);
  return [
    ...found(wardrobe.hats, worn.hats).map((item): Piece => ({ type: "hat", item })),
    ...found(wardrobe.belts, worn.belts ?? []).map((item): Piece => ({ type: "belt", item })),
    ...found(wardrobe.wings, worn.wings ? [worn.wings] : []).map((item): Piece => ({ type: "wings", item })),
    ...worn.buddies.flatMap(({ id, place }) => found(wardrobe.buddies, [id]).map((item): Piece => ({ type: "buddy", item, place }))),
  ];
}

/**
 * Änderung für die Art `type`, damit der Spieler danach `after` trägt. Teile, die dieser Launcher nicht kennt
 * (Katalog ohne Verbindung), bleiben erhalten, solange Platz ist.
 */
export function wornChange(type: PieceType, worn: Worn, before: Piece[], after: Piece[]): Partial<Worn> {
  const known = new Set(before.filter((piece) => piece.type === type).map((piece) => piece.item.id));
  const next = after.filter((piece) => piece.type === type);
  const ids = (old: string[], max: number) => [...next.map((piece) => piece.item.id), ...old.filter((id) => !known.has(id))].slice(0, max);
  switch (type) {
    case "hat":
      // vorn steht, was ältere Spiele zeigen: am liebsten etwas auf dem Kopf
      next.sort((a, b) => Number(isHeadwear(b)) - Number(isHeadwear(a)));
      return { hats: ids(worn.hats, MAX_HATS) };
    case "belt":
      return { belts: ids(worn.belts ?? [], MAX_BELTS) };
    case "wings":
      return { wings: next[0]?.item.id ?? "" };
    case "buddy": {
      const mine = next.flatMap((piece) => (piece.type === "buddy" ? [{ id: piece.item.id, place: piece.place }] : []));
      const others = worn.buddies.filter((old) => !known.has(old.id) && !mine.some((buddy) => buddy.place === old.place));
      return { buddies: [...mine, ...others].slice(0, MAX_BUDDIES) };
    }
  }
}

const isHeadwear = (piece: Piece) => piece.type === "hat" && piece.item.anchor === "head" && piece.item.slot === "head";
