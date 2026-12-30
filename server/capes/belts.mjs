/**
 * Gürtel-Katalog prüfen – wird von server.mjs eingebunden. Gürtel sind Cosmetics am Oberkörper (Obi mit
 * Schwert, Schwanz …) mit eigenem Platz neben Hut und Buddy: farbige oder texturierte Würfel wie bei den
 * Hüten, als Daten in belts.json. Ein neuer Gürtel braucht deshalb kein Launcher-Update: Datei auf dem
 * Server ändern, der Server lädt sie neu und meldet es allen Spielen.
 *
 * Ein Gürtel hat dasselbe Format wie ein Hut (hats.mjs), nur ohne "anchor", "bob" und "sway":
 *
 *   {
 *     "id": "katana_belt",
 *     "names": { "en_us": "Katana belt", "de_de": "Katana-Gürtel" },
 *     "slot": "hip",             optional: Platz – neck (Schal, Kette), back (Rucksack), hip (Schwert, Tasche;
 *                                Standard) oder tail (Schwanz). Je Platz ein Teil, verschiedene Plätze zugleich
 *     "reward": "japan_katana",  optional: erst verdienen, wie bei einem Hut
 *     "scale": 1,                optional: Größe (0.1–3)
 *     "glow": true,              optional: leuchtet auch im Dunkeln
 *     "textures": { … },         optional: Texturen wie bei einem Hut
 *     "parts": [                 Teile wie bei einem Hut
 *       {
 *         "swing": [12, 0, 4],   optional: schwingt beim Gehen um "at", Grad [x, y, z] (je 0–45) – nur in
 *         …                      der obersten Ebene, höchstens 4 Teile
 *       }
 *     ]
 *   }
 *
 * Maße in Pixeln des Spielermodells. Der Gürtel folgt dem Oberkörper, der Nullpunkt liegt mitten im Hals: der
 * Körper reicht von x −4 bis 4 (x+ ist links vom Spieler), von y 0 (Schultern) bis 12 (Hüfte) und von z −2
 * (vorn) bis 2; die Beine darunter bis y 24. Genaues Format und die Formel des Schwingens:
 * scripts/cosmetics/FORMAT.md.
 */
import { CatalogError, object, parseId, parseList, parseNames, parseReward, parseSlot } from "./catalog.mjs";
import { parseLook, parseModel } from "./hats.mjs";

export const MAX_BELTS = 128;
/** Plätze am Körper. */
export const BELT_SLOTS = ["neck", "back", "hip", "tail"];
const USUAL_SLOT = "hip";

/** Prüft einen Gürtel und gibt ihn bereinigt zurück (unbekannte Felder fallen weg); wirft bei Fehlern. */
export function parseBelt(raw) {
  object(raw, "Gürtel");
  const belt = { id: parseId(raw.id), names: parseNames(raw.names) };
  if (belt.id === "none") throw new CatalogError('id "none" ist vergeben (kein Gürtel)');
  parseSlot(raw, belt, BELT_SLOTS, USUAL_SLOT);
  parseReward(raw, belt);
  // bob und sway gibt es bei Gürteln nicht: sie sitzen fest am Körper
  parseLook({ scale: raw.scale, glow: raw.glow }, belt);
  return parseModel(raw, belt, { minSwing: 0 });
}

/** Schließen sich zwei Körper-Cosmetics aus? Ja am selben Platz. */
export const beltsClash = (a, b) => (a.slot ?? USUAL_SLOT) === (b.slot ?? USUAL_SLOT);

/** Prüft den ganzen Katalog ({"belts":[…]}); fehlerhafte oder doppelte Einträge stehen in `skipped`. */
export function parseBeltCatalog(root) {
  const { items, skipped } = parseList(root, "belts", MAX_BELTS, parseBelt);
  return { belts: items, skipped };
}
