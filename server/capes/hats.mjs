/**
 * Hut-Katalog prüfen – wird von server.mjs eingebunden. Die Hüte stehen als Daten in hats.json (Würfel
 * mit Farbe), damit ein neuer Hut kein Launcher-Update braucht: Datei auf dem Server ändern, der Server
 * lädt sie neu und meldet es allen Spielen. Das Symbol im Menü zeichnet das Spiel selbst aus dem Modell.
 *
 * Ein Hut:
 *   {
 *     "id": "horns",                                   a–z, 0–9, _ (höchstens 24 Zeichen)
 *     "names": { "en_us": "Horns", "de_de": "Hörner" }, Anzeigename je Sprache (en_us ist der Rückfall)
 *     "anchor": "head",                                head (Standard): sitzt auf dem Kopf und folgt ihm ·
 *                                                      shoulder: schwebt über der Schulter
 *     "slot": "face",                                  optional: Platz – head (Mützen, Helme; Standard), face
 *                                                      (Brillen, Masken) oder top (Ringe, Ohren, Geweih). Je Platz
 *                                                      trägt man einen Hut, verschiedene Plätze zugleich
 *     "covers": ["face"],                              optional: füllt diese Plätze mit aus (Kapuze) – was dort
 *                                                      sitzt, wird beim Aufsetzen abgelegt, und umgekehrt
 *     "reward": "japan_kabuto",                        optional: nur für Spieler, die diese Belohnung abgeholt
 *                                                      haben (Bundles, bundles.mjs) – Format wie id
 *     "scale": 1,                                      optional: Größe (0.1–3)
 *     "glow": true,                                    optional: leuchtet auch im Dunkeln
 *     "bob": 0.5,                                      optional: schwebt so viele Pixel auf und ab (0–4)
 *     "sway": 8,                                       optional: pendelt so viele Grad hin und her (0–45)
 *     "parts": [                                       Teile: Würfel einer Farbe, gemeinsam verschoben/gedreht
 *       {
 *         "color": "#96181e",                          Farbe der Würfel (#rrggbb)
 *         "at": [2.5, -7.5, -1.5],                     optional: Drehpunkt [x, y, z]
 *         "rot": [-14, 0, 20],                         optional: Drehung um den Drehpunkt [x, y, z] in Grad
 *         "boxes": [[-1, -2.5, -1, 2, 2.5, 2]],        Würfel [x, y, z, Breite, Höhe, Tiefe] ab dem Drehpunkt
 *         "texture": "bone",                           optional: Textur aller Flächen oder je Fläche
 *                                                      ({ "all": "bone", "front": "face" })
 *         "parts": [ … ]                               optional: Unterteile, hängen an diesem Teil
 *       }
 *     ],
 *     "textures": {                                    optional: Pixelbilder für "texture", höchstens 16
 *       "bone": {
 *         "palette": { "a": "#e8dcc0", "b": "#cbbd9c" }, ein Zeichen je Farbe (höchstens 24)
 *         "rows": ["aab", "aba"],                      bis 32 × 32 Zeichen, "." ist durchsichtig
 *         "texel": 0.5,                                optional: Kantenlänge eines Bildpunkts (0.25–8, Standard 1)
 *         "fit": true                                  optional: Bild einmal genau auf die Fläche ziehen
 *       }
 *     }
 *   }
 *
 * Texturen gibt es an Hüten, Buddys, Gürteln, Flügeln und an allem, was Emotes mitbringen. Ältere Spiele kennen sie nicht und zeigen
 * nur "color". Genaues Format (Seiten, Kacheln, Zählweise der Bildpunkte): scripts/cosmetics/FORMAT.md.
 *
 * Maße in Pixeln des Spielermodells. Beim Kopf (anchor head) liegt der Nullpunkt mitten im Hals: der
 * Kopf reicht von x −4 bis 4, von y −8 (Scheitel) bis 0 und von z −4 (Gesicht) bis 4 – oben ist also
 * negativ. Bei shoulder ist y = 0 die Unterkante des Hutes über der Schulter.
 *
 * Dieselben Grenzen prüft das Spiel beim Laden noch einmal (salami-core: cosmetics/Hat.java).
 */
import { CatalogError, number, object, parseId, parseList, parseNames, parseReward, parseSlot } from "./catalog.mjs";

export const MAX_HATS = 128;
const ANCHORS = ["head", "shoulder"];
/** Plätze am Kopf; der erste ist der übliche. */
export const HAT_SLOTS = ["head", "face", "top"];
const COLOR = /^#[0-9a-fA-F]{6}$/;
const MAX_BOXES = 64;
const MAX_PARTS = 32;
const MAX_DEPTH = 3;
const MAX_PIXELS = 32;
const MAX_DEGREES = 360;
const TEXTURE_NAME = /^[a-z0-9_]{1,24}$/;
/** Ein Zeichen einer Palette: druckbares ASCII ohne Leerzeichen und ohne "." (durchsichtig). */
const PALETTE_KEY = /^[!-\-/-~]$/;
const FACES = ["front", "back", "left", "right", "top", "bottom"];
const MAX_TEXTURES = 16;
const MAX_COLORS = 24;
const MAX_ROWS = 32;
/** Bildpunkte aller texturierten Flächen eines Modells zusammen, gezählt wie in scripts/cosmetics/baker.py. */
const MAX_TEXTURE_PIXELS = 6000;
const MAX_SWINGS = 4;
export const MAX_SWING = 45;

function triple(raw, min, max, what) {
  if (!Array.isArray(raw) || raw.length !== 3) throw new CatalogError(`${what} braucht [x, y, z]`);
  return raw.map((value) => number(value, min, max, what));
}

function parseTexture(raw, name) {
  if (!TEXTURE_NAME.test(name)) throw new CatalogError("Name einer Textur ungültig");
  const what = `Textur ${name}`;
  object(raw, what);
  const colors = Object.entries(object(raw.palette, `${what}: palette`));
  if (colors.length === 0 || colors.length > MAX_COLORS) throw new CatalogError(`${what}: 1 bis ${MAX_COLORS} Farben nötig`);
  for (const [key, color] of colors) {
    if (!PALETTE_KEY.test(key)) throw new CatalogError(`${what}: Zeichen in palette ungültig`);
    if (typeof color !== "string" || !COLOR.test(color)) throw new CatalogError(`${what}: Farbe für ${key} ungültig (#rrggbb)`);
  }
  const palette = Object.fromEntries(colors.map(([key, color]) => [key, color.toLowerCase()]));
  const rows = raw.rows;
  if (!Array.isArray(rows) || rows.length === 0 || rows.length > MAX_ROWS) {
    throw new CatalogError(`${what}: 1 bis ${MAX_ROWS} Zeilen nötig`);
  }
  for (const row of rows) {
    if (typeof row !== "string" || row.length === 0 || row.length > MAX_ROWS) {
      throw new CatalogError(`${what}: Zeilen mit 1 bis ${MAX_ROWS} Zeichen nötig`);
    }
    if (row.length !== rows[0].length) throw new CatalogError(`${what}: Zeilen sind nicht gleich lang`);
    for (const char of row) {
      if (char !== "." && !Object.hasOwn(palette, char)) throw new CatalogError(`${what}: ein Zeichen fehlt in palette`);
    }
  }
  const texture = { palette, rows: [...rows] };
  if (raw.texel !== undefined) {
    // nicht gerundet: 1/3 statt 0.333 entscheidet, ob eine Fläche genau aufgeht
    number(raw.texel, 0.25, 8, `${what}: texel`);
    if (raw.texel !== 1) texture.texel = raw.texel;
  }
  if (raw.fit !== undefined && typeof raw.fit !== "boolean") throw new CatalogError(`${what}: fit muss true oder false sein`);
  if (raw.fit) texture.fit = true;
  return texture;
}

/** Prüft "textures" eines Eintrags ({ Name: Textur }); fehlt es, ist das Ergebnis leer. */
export function parseTextures(raw) {
  if (raw === undefined) return {};
  const entries = Object.entries(object(raw, "textures"));
  if (entries.length > MAX_TEXTURES) throw new CatalogError(`mehr als ${MAX_TEXTURES} Texturen`);
  return Object.fromEntries(entries.map(([name, texture]) => [name, parseTexture(texture, name)]));
}

/** "texture" eines Teils: ein Name für alle Flächen oder { all, front, … }; nur Namen aus `textures`. */
function parseTextureUse(raw, textures) {
  const byFace = Object.entries(typeof raw === "string" ? { all: raw } : object(raw, "texture"));
  for (const [face, name] of byFace) {
    if (face !== "all" && !FACES.includes(face)) throw new CatalogError("texture: diese Fläche gibt es nicht");
    if (typeof name !== "string" || !Object.hasOwn(textures, name)) throw new CatalogError("texture: diese Textur gibt es nicht");
  }
  return typeof raw === "string" ? raw : Object.fromEntries(byFace);
}

/** Bildpunkte (Spalten × Zeilen) aller texturierten Flächen eines Würfels – rechnet wie baker.py (`_cells`). */
function texturePixels([, , , width, height, depth], use, textures) {
  const steps = (length, texel) => Math.max(1, Math.ceil(length / texel - 0.001));
  let pixels = 0;
  for (const face of FACES) {
    const name = typeof use === "string" ? use : (use[face] ?? use.all);
    if (name === undefined) continue;
    const { rows, texel = 1, fit } = textures[name];
    const across = face === "left" || face === "right" ? depth : width;
    const down = face === "top" || face === "bottom" ? depth : height;
    pixels += fit ? rows[0].length * rows.length : steps(across, texel) * steps(down, texel);
  }
  return pixels;
}

/**
 * Prüft ein Teil samt Unterteilen; `count` ({ parts, boxes }) zählt Teile und Würfel des ganzen Modells mit.
 * Auch für Buddys (buddies.mjs) und alles, was Emotes mitbringen (emotes.mjs): dasselbe Würfel-Format.
 * Texturen und Schwingen gibt es nur mit `count.textures` (siehe parseParts), `count.noSwing` überliest Schwingen (Emotes).
 */
export function parsePart(raw, depth, count) {
  object(raw, "Teil");
  if (depth > MAX_DEPTH) throw new CatalogError(`Teile höchstens ${MAX_DEPTH} Ebenen tief`);
  if (++count.parts > MAX_PARTS) throw new CatalogError(`mehr als ${MAX_PARTS} Teile`);
  const part = {};
  if (raw.at !== undefined) part.at = triple(raw.at, -MAX_PIXELS, MAX_PIXELS, "at");
  if (raw.rot !== undefined) part.rot = triple(raw.rot, -MAX_DEGREES, MAX_DEGREES, "rot");
  if (count.textures && !count.noSwing && raw.swing !== undefined) {
    if (count.minSwing === undefined || depth !== 1) {
      throw new CatalogError("swing gibt es nur bei Gürteln und Flügeln in der obersten Ebene");
    }
    if (++count.swings > MAX_SWINGS) throw new CatalogError(`mehr als ${MAX_SWINGS} schwingende Teile`);
    part.swing = triple(raw.swing, count.minSwing, MAX_SWING, "swing");
  }
  const texture = count.textures && raw.texture !== undefined ? parseTextureUse(raw.texture, count.textures) : undefined;
  const boxes = raw.boxes ?? [];
  if (!Array.isArray(boxes)) throw new CatalogError("boxes ist keine Liste");
  if (boxes.length > 0) {
    if (typeof raw.color !== "string" || !COLOR.test(raw.color)) throw new CatalogError("color fehlt (#rrggbb)");
    part.color = raw.color.toLowerCase();
    part.boxes = boxes.map((box) => {
      if (!Array.isArray(box) || box.length !== 6) throw new CatalogError("Würfel braucht [x, y, z, Breite, Höhe, Tiefe]");
      if (++count.boxes > MAX_BOXES) throw new CatalogError(`mehr als ${MAX_BOXES} Würfel`);
      return [
        ...box.slice(0, 3).map((value) => number(value, -MAX_PIXELS, MAX_PIXELS, "Würfel-Position")),
        ...box.slice(3).map((value) => number(value, 0.05, MAX_PIXELS, "Würfel-Größe")),
      ];
    });
    if (texture !== undefined) {
      part.texture = texture;
      for (const box of part.boxes) count.pixels += texturePixels(box, texture, count.textures);
      if (count.pixels > MAX_TEXTURE_PIXELS) throw new CatalogError(`mehr als ${MAX_TEXTURE_PIXELS} Bildpunkte`);
    }
  }
  if (raw.parts !== undefined) {
    if (!Array.isArray(raw.parts)) throw new CatalogError("parts ist keine Liste");
    if (raw.parts.length > 0) part.parts = raw.parts.map((child) => parsePart(child, depth + 1, count));
  }
  if (!part.boxes && !part.parts) throw new CatalogError("Teil ohne Würfel und ohne Unterteile");
  return part;
}

/** Plätze, die ein Hut zusätzlich zu seinem eigenen ausfüllt. */
function parseCovers(raw, hat) {
  if (raw.covers === undefined) return;
  if (!Array.isArray(raw.covers) || raw.covers.length > HAT_SLOTS.length) throw new CatalogError("covers ist keine Liste von Plätzen");
  for (const slot of raw.covers) if (!HAT_SLOTS.includes(slot)) throw new CatalogError("covers: Platz unbekannt");
  const covers = [...new Set(raw.covers)].filter((slot) => slot !== (hat.slot ?? HAT_SLOTS[0]));
  if (covers.length > 0) hat.covers = covers;
}

/** Prüft einen Hut und gibt ihn bereinigt zurück (unbekannte Felder fallen weg); wirft bei Fehlern. */
export function parseHat(raw) {
  object(raw, "Hut");
  const hat = { id: parseId(raw.id), names: parseNames(raw.names) };
  if (hat.id === "none") throw new CatalogError('id "none" ist vergeben (kein Hut)');
  if (raw.anchor !== undefined && raw.anchor !== "head") {
    if (!ANCHORS.includes(raw.anchor)) throw new CatalogError("anchor unbekannt");
    hat.anchor = raw.anchor;
  }
  parseSlot(raw, hat, HAT_SLOTS, HAT_SLOTS[0]);
  parseCovers(raw, hat);
  parseReward(raw, hat);
  parseLook(raw, hat);
  parseModel(raw, hat);
  return hat;
}

/**
 * Texturen und Teile eines Eintrags – gelten für Hüte, Buddys, Gürtel und Flügel gleich. Mit `minSwing` dürfen Teile
 * schwingen, je Achse von `minSwing` (Gürtel 0, Flügel −45) bis 45 Grad.
 */
export function parseModel(raw, into, { minSwing } = {}) {
  const textures = parseTextures(raw.textures);
  if (Object.keys(textures).length > 0) into.textures = textures;
  into.parts = parseParts(raw.parts, { textures, minSwing });
  return into;
}

/**
 * Prüft ein ganzes Modell (Liste von Teilen) mit den Grenzen eines Hutes; wirft bei Fehlern.
 * Ohne `textures` gibt es weder Texturen noch Schwingen, mit `noSwing` (Emotes) kein Schwingen.
 */
export function parseParts(raw, { textures, minSwing, noSwing } = {}) {
  if (!Array.isArray(raw) || raw.length === 0) throw new CatalogError("parts fehlt");
  const count = { parts: 0, boxes: 0, swings: 0, pixels: 0, textures, minSwing, noSwing };
  const parts = raw.map((part) => parsePart(part, 1, count));
  if (count.boxes === 0) throw new CatalogError("mindestens ein Würfel nötig");
  return parts;
}

/** Größe, Leuchten, Schweben und Pendeln – gelten für Hüte und Buddys gleich. */
export function parseLook(raw, into) {
  if (raw.scale !== undefined && raw.scale !== 1) into.scale = number(raw.scale, 0.1, 3, "scale");
  if (raw.glow === true) into.glow = true;
  if (raw.bob !== undefined && raw.bob !== 0) into.bob = number(raw.bob, 0, 4, "bob");
  if (raw.sway !== undefined && raw.sway !== 0) into.sway = number(raw.sway, 0, 45, "sway");
  return into;
}

/** Platz eines Hutes. Schulter-Hüte (Buddys für ältere Spiele) sitzen neben dem Kopf und stören dort niemanden. */
export const hatSlot = (hat) => (hat.anchor === "shoulder" ? "shoulder" : (hat.slot ?? HAT_SLOTS[0]));

/** Schließen sich zwei Hüte aus? Ja am selben Platz, oder wenn einer den Platz des anderen mit ausfüllt. */
export function hatsClash(a, b) {
  return hatSlot(a) === hatSlot(b) || !!a.covers?.includes(hatSlot(b)) || !!b.covers?.includes(hatSlot(a));
}

/** Prüft den ganzen Katalog ({"hats":[…]}); fehlerhafte oder doppelte Einträge stehen in `skipped`. */
export function parseHatCatalog(root) {
  const { items, skipped } = parseList(root, "hats", MAX_HATS, parseHat);
  return { hats: items, skipped };
}
