/**
 * Flügel-Katalog prüfen – wird von server.mjs eingebunden. Flügel sind Cosmetics am Rücken mit eigenem Platz
 * neben Hut, Gürtel, Buddy und Cape: farbige oder texturierte Würfel wie bei den Hüten, als Daten in wings.json.
 * Neue Flügel brauchen deshalb kein Launcher-Update: Datei auf dem Server ändern, der Server lädt sie neu und
 * meldet es allen Spielen.
 *
 * Format und Maße wie beim Gürtel (belts.mjs), mit einem Unterschied: "swing" darf je Achse −45 bis 45 Grad sein,
 * damit der rechte Flügel spiegelverkehrt zum linken schlägt. Die Rückseite des Oberkörpers liegt bei z 2, die
 * Flügel setzen zwischen den Schulterblättern an (y 2 bis 6). Genaues Format und Takt: scripts/cosmetics/FORMAT.md.
 */
import { CatalogError, object, parseId, parseList, parseNames, parseReward } from "./catalog.mjs";
import { MAX_SWING, parseLook, parseModel } from "./hats.mjs";

export const MAX_WINGS = 128;

/** Prüft ein Paar Flügel und gibt es bereinigt zurück (unbekannte Felder fallen weg); wirft bei Fehlern. */
export function parseWings(raw) {
  object(raw, "Flügel");
  const wings = { id: parseId(raw.id), names: parseNames(raw.names) };
  if (wings.id === "none") throw new CatalogError('id "none" ist vergeben (keine Flügel)');
  parseReward(raw, wings);
  // bob und sway gibt es bei Flügeln nicht: sie sitzen fest am Körper
  parseLook({ scale: raw.scale, glow: raw.glow }, wings);
  return parseModel(raw, wings, { minSwing: -MAX_SWING });
}

/** Prüft den ganzen Katalog ({"wings":[…]}); fehlerhafte oder doppelte Einträge stehen in `skipped`. */
export function parseWingsCatalog(root) {
  const { items, skipped } = parseList(root, "wings", MAX_WINGS, parseWings);
  return { wings: items, skipped };
}
