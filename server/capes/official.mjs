/**
 * Katalog der offiziellen Capes prüfen – wird von server.mjs eingebunden. Ein offizielles Cape ist ein
 * Bild, das der Server selbst mitbringt: ein Eintrag in official-capes.json und das Bild als
 * official-capes/<id>.png daneben (Cape-Layout wie bei eigenen Capes: PNG, Breite = 2 × Höhe, 64–2048
 * Pixel breit). So braucht ein neues Cape kein Launcher-Update: Bild und Eintrag auf den Server legen,
 * der Server lädt beides von selbst und meldet es allen Spielen.
 *
 * Ein Cape:
 *   {
 *     "id": "frost",                                   a–z, 0–9, _ (höchstens 24 Zeichen) = Dateiname
 *     "names": { "en_us": "Frost", "de_de": "Frost" }, Anzeigename je Sprache (en_us ist der Rückfall)
 *     "owners": ["0f1e2d3c-4b5a-6978-8796-a5b4c3d2e1f0"] optional: nur diese Spieler (Minecraft-UUID mit
 *   }                                                  Bindestrichen, 1–50, keine doppelten) dürfen es tragen
 *
 * Offizielle Capes gelten als freigegeben, solange sie in der Liste stehen: Jeder kann sie tragen
 * (Spiel: Cosmetics → Capes, Launcher: Galerie) und alle sehen sie sofort.
 *
 * Exklusive Capes (mit "owners") trägt nur, wer in der Liste steht: Andere bekommen beim Anziehen oder
 * Einreichen desselben Bildes 403, und wer es schon trägt, ohne Besitzer zu sein, ist für die anderen
 * ohne Cape. Katalog und Galerie zeigen es nur mit ?uuid=<Besitzer>. Ein ungültiges "owners" überspringt
 * den ganzen Eintrag (wie jeder andere Fehler). War das Cape vorher exklusiv, wird es dann (wie beim
 * Herausnehmen aus der Liste) versteckt und wartet auf der Prüf-Webseite, statt für alle offen zu sein.
 */
import { CatalogError, object, parseId, parseList, parseNames } from "./catalog.mjs";

export const MAX_OFFICIAL_CAPES = 64;
export const MAX_OWNERS = 50;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Besitzer eines exklusiven Capes: 1–MAX_OWNERS UUIDs mit Bindestrichen, kleingeschrieben, ohne doppelte. */
export function parseOwners(raw) {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_OWNERS) {
    throw new CatalogError(`owners muss eine Liste mit 1 bis ${MAX_OWNERS} UUIDs sein`);
  }
  const owners = [];
  for (const entry of raw) {
    const uuid = typeof entry === "string" ? entry.toLowerCase() : "";
    if (!UUID.test(uuid)) throw new CatalogError(`owners: ${typeof entry === "string" ? entry : "?"} ist keine UUID mit Bindestrichen`);
    if (owners.includes(uuid)) throw new CatalogError(`owners: ${uuid} doppelt`);
    owners.push(uuid);
  }
  return owners;
}

export function parseOfficialCape(raw) {
  object(raw, "Cape");
  const cape = { id: parseId(raw.id), names: parseNames(raw.names) };
  if (raw.owners !== undefined) cape.owners = parseOwners(raw.owners);
  return cape;
}

/** Prüft die Liste ({"capes":[…]}); fehlerhafte oder doppelte Einträge stehen in `skipped`. */
export function parseOfficialCatalog(root) {
  const { items, skipped } = parseList(root, "capes", MAX_OFFICIAL_CAPES, parseOfficialCape);
  return { capes: items, skipped };
}
