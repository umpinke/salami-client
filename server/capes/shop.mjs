/**
 * Punkte-Shop prüfen – wird von server.mjs eingebunden. Im Punkte-Shop gibt es Cosmetics für Salami-Punkte
 * (die Punkte aus Quests und Erfolgen). Ein neues Teil braucht kein Update: Eintrag in shop.json, dazu das
 * Cosmetic mit einer eigenen "reward" (üblich: shop_<id>) in seinem Katalog.
 *
 *   { "shop": [ { "type": "hat", "id": "demon_horns", "price": 800 } ] }
 *
 * type ist hat, belt, wings, buddy, emote oder cape (offizielles Cape), price eine ganze Zahl Salami-Punkte.
 * Die Reihenfolge der Datei ist die Reihenfolge im Shop. Guthaben und Käufe führt der App-Server: Er liest die
 * Liste von hier, zieht die Punkte ab und meldet den Kauf per POST /v1/app/rewards. Wer ein Teil hat, behält
 * es, auch wenn es aus der Liste verschwindet oder der Preis sich ändert.
 */
import { CatalogError, object, parseId, parseList } from "./catalog.mjs";

export const MAX_SHOP = 128;
export const MAX_PRICE = 1_000_000;
const TYPES = new Set(["hat", "belt", "wings", "buddy", "emote", "cape"]);

export function parseShopItem(raw) {
  object(raw, "Teil");
  if (!TYPES.has(raw.type)) throw new CatalogError("type muss hat, belt, wings, buddy, emote oder cape sein");
  if (!Number.isInteger(raw.price) || raw.price < 1 || raw.price > MAX_PRICE) throw new CatalogError(`price muss eine ganze Zahl von 1 bis ${MAX_PRICE} sein`);
  return { type: raw.type, id: parseId(raw.id), price: raw.price };
}

/** Prüft die Liste ({"shop":[…]}); fehlerhafte oder doppelte Einträge stehen in `skipped`. */
export function parseShopCatalog(root) {
  const { items, skipped } = parseList(root, "shop", MAX_SHOP, parseShopItem);
  return { shop: items, skipped };
}

/**
 * Der Shop so, wie Launcher und App ihn bekommen: je Teil dazu Name und Belohnung aus seinem Katalog
 * (`find(type, id)`), bei Capes die Bild-ID. Teile, die es nicht gibt oder die keine Belohnung haben
 * (jeder dürfte sie schon tragen), fehlen – ebenso solche, die nur bestimmten Spielern gehören.
 */
export function publishShop(items, find) {
  return items.flatMap((item) => {
    const found = find(item.type, item.id);
    if (!found?.reward || found.owners) return [];
    return [{ ...item, reward: found.reward, names: found.names, ...(found.cape ? { cape: found.cape } : {}) }];
  });
}
