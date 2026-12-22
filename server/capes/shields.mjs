/**
 * Schild-Katalog prüfen – wird von server.mjs eingebunden. Ein Schild-Cosmetic ist ein Bild, das beim Träger
 * statt des normalen Schildes in der Hand zu sehen ist: ein Eintrag in shields.json und das Bild als
 * shields/<id>.png daneben. Ein neues Schild braucht deshalb kein Launcher-Update.
 *
 *   {
 *     "id": "frost",                                   a–z, 0–9, _ (höchstens 24 Zeichen) = Dateiname
 *     "names": { "en_us": "Frost", "de_de": "Frost" }, Anzeigename je Sprache (en_us ist der Rückfall)
 *     "owners": ["0f1e2d3c-…"],                        optional: nur diese Spieler dürfen es tragen (wie bei Capes)
 *     "reward": "frost_shield",                        optional: erst verdienen, wie bei einem Hut
 *     "glow": true,                                    optional: leuchtet auch im Dunkeln
 *     "anim": { "frames": 16, "ms": 90 }               optional: Animation aus shields/<id>.anim.png
 *   }
 *
 * Bild: PNG im Layout von Minecrafts Schild (64 × 64 Einheiten, 64–2048 Pixel breit): die Platte links oben
 * (26 × 23 Einheiten – Vorderseite 12 × 22 ab (1,1), Rückseite 12 × 22 ab (14,1)), der Griff 16 × 12 ab (26,0).
 * Animation: ein Streifen aus "frames" Bildern untereinander (2–64), jedes zeigt nur die 26 × 23 Einheiten der
 * Platte. Passt der Streifen nicht, gilt das Schild ohne Animation.
 */
import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { CatalogError, object, parseId, parseList, parseNames, parseReward } from "./catalog.mjs";
import { parseAnim, parseOwners } from "./official.mjs";

export const MAX_SHIELDS = 64;
/** Platten-Teil des Layouts in Einheiten (das ganze Bild hat 64 × 64). */
export const PLATE_UNITS_W = 26;
export const PLATE_UNITS_H = 23;
/** Wie in der Mod (ShieldTextures). */
export const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
export const MAX_STRIP_BYTES = 8 * 1024 * 1024;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export function parseShield(raw) {
  object(raw, "Schild");
  const shield = { id: parseId(raw.id), names: parseNames(raw.names) };
  if (shield.id === "none") throw new CatalogError('id "none" ist vergeben (kein Schild)');
  parseReward(raw, shield);
  if (raw.owners !== undefined) shield.owners = parseOwners(raw.owners);
  if (raw.glow !== undefined) {
    if (typeof raw.glow !== "boolean") throw new CatalogError("glow muss true oder false sein");
    if (raw.glow) shield.glow = true;
  }
  if (raw.anim !== undefined) shield.anim = parseAnim(raw.anim);
  return shield;
}

/** Größe und Stand (Hash) eines PNGs; wirft, wenn es keins oder zu groß ist. */
function readPng(file, maxBytes, what) {
  let png;
  try {
    if (statSync(file).size > maxBytes) throw new CatalogError(`${what} größer als ${maxBytes / 1024 / 1024} MiB`);
    png = readFileSync(file);
  } catch (e) {
    throw e instanceof CatalogError ? e : new CatalogError(`${what} nicht lesbar`);
  }
  if (png.length < 33 || !png.subarray(0, 8).equals(PNG_SIGNATURE) || png.toString("latin1", 12, 16) !== "IHDR") {
    throw new CatalogError(`${what} ist kein PNG`);
  }
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20), v: createHash("sha256").update(png).digest("hex").slice(0, 16) };
}

/**
 * Prüft die Liste ({"shields":[…]}) samt Bildern; imagePath(id) und stripPath(id) sind ihre Dateien. Jeder
 * Eintrag bekommt den Stand seines Bildes ("v") und des Streifens ("anim.v"): Ändert er sich, laden die Spiele neu.
 */
export function parseShieldCatalog(root, imagePath, stripPath) {
  const { items, skipped } = parseList(root, "shields", MAX_SHIELDS, parseShield);
  const shields = [];
  for (const shield of items) {
    try {
      const image = readPng(imagePath(shield.id), MAX_IMAGE_BYTES, "Bild");
      if (image.width !== image.height || image.width < 64 || image.width > 2048 || image.width % 64 !== 0) {
        throw new CatalogError("Bild muss quadratisch sein, 64–2048 Pixel und ein Vielfaches von 64");
      }
      shield.v = image.v;
      if (shield.anim) {
        try {
          const strip = readPng(stripPath(shield.id), MAX_STRIP_BYTES, "Streifen");
          const width = (image.width / 64) * PLATE_UNITS_W;
          const height = (image.width / 64) * PLATE_UNITS_H * shield.anim.frames;
          if (strip.width !== width || strip.height !== height) throw new CatalogError(`Streifen muss ${width} × ${height} Pixel haben`);
          shield.anim.v = strip.v;
        } catch (e) {
          // kaputter Streifen: das Schild bleibt, nur ohne Animation
          delete shield.anim;
          skipped.push(`${shield.id}: ${e.message} – ohne Animation`);
        }
      }
      shields.push(shield);
    } catch (e) {
      skipped.push(`${shield.id}: ${e.message}`);
    }
  }
  return { shields, skipped };
}
