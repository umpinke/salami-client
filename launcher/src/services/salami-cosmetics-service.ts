/**
 * Hüte, Gürtel, Flügel, Buddys und Emotes für den Shop. Alle fünf sind Listen auf dem Cape-Server
 * (`server/capes/hats.json`, `belts.json`, `wings.json`, `buddies.json`, `emotes.json`) – der Launcher holt sie von dort, damit
 * Neues ohne Update erscheint. Ist der Server nicht erreichbar, gilt die Kopie, die beim Bauen in den
 * Launcher kommt.
 *
 * Geprüft wird hier noch einmal, mit denselben Grenzen wie im Spiel (`BoxModel.java`, `Hat.java`,
 * `Emote.java`): ein Eintrag, der nicht passt, fällt weg, der Rest bleibt.
 */
import { invoke } from "@tauri-apps/api/core";
import bundledBelts from "../../../server/capes/belts.json";
import bundledBuddies from "../../../server/capes/buddies.json";
import bundledEmotes from "../../../server/capes/emotes.json";
import bundledHats from "../../../server/capes/hats.json";
import bundledWings from "../../../server/capes/wings.json";

export type Vec3 = [number, number, number];
/** Würfel in Spieler-Pixeln: x, y, z, Breite, Höhe, Tiefe. */
export type HatBox = [number, number, number, number, number, number];

export const BOX_FACES = ["front", "back", "left", "right", "top", "bottom"] as const;
/** Seite eines Würfels aus Sicht des Spielers (`left` = links vom Spieler). */
export type BoxFace = (typeof BOX_FACES)[number];

/** Pixelbild für Würfelflächen (Hüte, Buddys, Gürtel, Flügel) – Format und Rechnung: `scripts/cosmetics/FORMAT.md`. */
export interface CosmeticTexture {
  /** Farbe (`#rrggbb`) je Zeichen. */
  palette: Record<string, string>;
  /** Zeilen von oben nach unten, alle gleich lang; `.` ist durchsichtig. */
  rows: string[];
  /** Kantenlänge eines Bildpunkts in Spieler-Pixeln. */
  texel: number;
  /** Bild einmal genau auf die Fläche gezogen statt gekachelt. */
  fit: boolean;
}

/** Teil eines Hutes, wie ein Modellteil in Minecraft: erst zum Drehpunkt `at`, dann um z, y, x drehen. */
export interface HatPart {
  /** `#rrggbb`; `null` bei Teilen, die nur Unterteile halten. */
  color: string | null;
  at: Vec3 | null;
  /** Drehung in Grad. */
  rot: Vec3 | null;
  boxes: HatBox[];
  /** Textur je Fläche; Flächen ohne Eintrag haben `color`. `null`: das ganze Teil ist einfarbig. */
  texture: Partial<Record<BoxFace, CosmeticTexture>> | null;
  /** So weit schwingt das Teil um seinen Drehpunkt (Grad je Achse) – nur bei Gürteln und Flügeln, oberste Ebene. */
  swing: Vec3 | null;
  parts: HatPart[];
}

/** Plätze am Kopf: Mützen (`head`), Brillen und Masken (`face`), Ringe und Ohren (`top`). */
export const HAT_SLOTS = ["head", "face", "top"] as const;
export type HatSlot = (typeof HAT_SLOTS)[number];
/** Plätze am Körper: Hals, Rücken, Hüfte und Schwanz. */
export const BELT_SLOTS = ["neck", "back", "hip", "tail"] as const;
export type BeltSlot = (typeof BELT_SLOTS)[number];

export interface CatalogHat {
  id: string;
  /** Anzeigenamen je Sprache (`en_us`, `de_de` …). */
  names: Record<string, string>;
  /** `head` sitzt auf dem Kopf, `shoulder` schwebt über der linken Schulter. */
  anchor: "head" | "shoulder";
  /** Platz: je Platz trägt man ein Teil, verschiedene Plätze zugleich. */
  slot: HatSlot;
  /** Plätze, die es mit ausfüllt (eine Kapuze das Gesicht). */
  covers: HatSlot[];
  scale: number;
  /** Leuchtet (volle Helligkeit). */
  glow: boolean;
  /** So weit schwebt der Hut auf und ab (Pixel). */
  bob: number;
  /** So weit pendelt er (Grad). */
  sway: number;
  /** Belohnung aus einem Bundle, ohne die man es nicht tragen darf; `null` = für alle. */
  reward: string | null;
  parts: HatPart[];
}

/**
 * Ein Buddy: ein kleiner Begleiter aus Würfeln. Als Eintrag ein Hut ohne festen Platz – sein Nullpunkt
 * liegt unten in der Mitte, wo er ist (Hand, Schulter, Kopf, läuft hinterher), wählt man im Spiel.
 * `anchor` hat hier keine Bedeutung.
 */
export type CatalogBuddy = CatalogHat;

/**
 * Ein Gürtel: Cosmetic am Oberkörper (Obi mit Schwert, Schwanz …) mit eigenem Platz neben Hut und Buddy.
 * Er sitzt fest, der Nullpunkt liegt mitten im Hals; einzelne Teile dürfen schwingen (`swing`).
 */
export type CatalogBelt = CatalogWings & { slot: BeltSlot };

/** Flügel: Eintrag und Lage wie beim Gürtel, aber am Rücken, mit eigenem Platz und eigenem Takt. */
export type CatalogWings = Omit<CatalogHat, "anchor" | "slot" | "covers" | "bob" | "sway">;

export const EMOTE_PARTS = ["head", "right_arm", "left_arm", "right_leg", "left_leg"] as const;
export type EmotePart = (typeof EMOTE_PARTS)[number];
/** Woran eine Requisite hängen kann: die Körperteile, die ein Emote bewegt, und der Rumpf. */
export const EMOTE_LIMBS = ["head", "body", "right_arm", "left_arm", "right_leg", "left_leg"] as const;
export type EmoteLimb = (typeof EMOTE_LIMBS)[number];

/** Weg von einem Schlüsselbild zum nächsten, siehe {@link curveAt}. */
export const EMOTE_CURVES = ["sine", "linear", "in", "out", "back", "bounce", "hold"] as const;
export type EmoteCurve = (typeof EMOTE_CURVES)[number];

/** Schlüsselbild: Zeit in Sekunden, Drehung in Radiant. */
export interface EmoteKey {
  t: number;
  rot: Vec3;
  /** Weg zum nächsten Schlüsselbild. */
  curve: EmoteCurve;
}

/**
 * Bewegung eines Körperteils. Mit `cycle > 0` wiederholen sich die Schlüsselbilder in diesem Takt,
 * sonst laufen sie einmal und halten das letzte.
 */
export interface EmoteTrack {
  part: EmotePart;
  cycle: number;
  keys: EmoteKey[];
}

export interface EmoteBodyKey extends EmoteKey {
  /** Verschiebung in Pixeln, y nach unten. */
  pos: Vec3;
}

/** Bewegung der ganzen Figur samt allem, was an ihr hängt; gedreht um den Punkt (0, `pivot`, 0). */
export interface EmoteBody {
  pivot: number;
  cycle: number;
  keys: EmoteBodyKey[];
}

export const PARTICLE_KINDS = ["portal", "soul", "enchant", "flame", "smoke", "heart", "note", "snow", "spark"] as const;
export type ParticleKind = (typeof PARTICLE_KINDS)[number];

/** Partikel an einem Körperteil von `from` bis `to` (Sekunden; `null` = bis zum Schluss). */
export interface EmoteParticles {
  kind: ParticleKind;
  from: number;
  to: number | null;
  on: EmoteLimb;
  at: Vec3;
  /** Partikel je Sekunde. */
  rate: number;
  /** So weit streuen sie um `at` (Pixel). */
  spread: number;
}

/** Requisite: ein Modell, das von `from` bis `to` (Sekunden; `null` = bis zum Schluss) an einem Körperteil hängt. */
export interface EmoteProp {
  on: EmoteLimb;
  from: number;
  to: number | null;
  /** Platz im Körperteil in Pixeln ab dessen Gelenk. */
  at: Vec3;
  /** Drehung in Grad. */
  rot: Vec3;
  scale: number;
  parts: HatPart[];
}

/** Wurf: zum Zeitpunkt `t` fliegt das Modell los. Der Shop zeigt es nur in der Hand, nicht im Flug. */
export interface EmoteThrow {
  t: number;
  scale: number;
  parts: HatPart[];
}

/** Teil einer Verwandlung; mit `follow` dreht es sich um sein `at` wie dieses Körperteil. */
export interface CostumePart extends HatPart {
  follow: EmotePart | null;
}

/**
 * Verwandlung: solange das Emote läuft, steht diese Figur anstelle des Spielers. Maße im Raum des
 * Spielermodells (Nullpunkt mitten im Hals, Boden bei y 24).
 */
export interface EmoteCostume {
  scale: number;
  /** Hüpft so viele Pixel im Takt `hopCycle` (Sekunden). */
  hop: number;
  hopCycle: number;
  parts: CostumePart[];
  /** Eigene Bewegungen der Figur für die Teile mit `follow`. */
  tracks: EmoteTrack[];
}

export interface CatalogEmote {
  id: string;
  names: Record<string, string>;
  /** Länge in Sekunden; bei endlosen Emotes die Zeit, nach der die Vorschau neu beginnt. */
  duration: number;
  /** Läuft im Spiel, bis sich der Spieler bewegt. */
  loop: boolean;
  /** Zeitpunkt (s), dessen Haltung das Vorschaubild zeigt. */
  iconTime: number;
  tracks: EmoteTrack[];
  body: EmoteBody | null;
  particles: EmoteParticles[];
  /** Requisiten an Körperteilen (der Schneeball in der Hand, die Glocke …). */
  props: EmoteProp[];
  thrown: EmoteThrow | null;
  costume: EmoteCostume | null;
  /** Belohnung einer Special Quest, die das Emote braucht (`xmas2026`), sonst `null`. */
  reward: string | null;
}

export interface CosmeticsCatalog<T> {
  items: T[];
  /** `false`: der Cape-Server war nicht erreichbar, das ist die Liste aus dem Launcher. */
  live: boolean;
}

// ------------------------------------------------------------------ prüfen

const ID = /^[a-z0-9_]{1,24}$/;
const LANGUAGE = /^[a-z]{2,3}_[a-z]{2,3}$/;
const COLOR = /^#[0-9a-fA-F]{6}$/;
const MAX_ITEMS = 64;
const MAX_NAMES = 12;
const MAX_NAME = 24;
const MAX_BOXES = 64;
const MAX_PARTS = 32;
const MAX_DEPTH = 3;
const MAX_PIXELS = 32;
const MAX_HAT_DEGREES = 360;
const TEXTURE_NAME = /^[a-z0-9_]{1,24}$/;
/** Zeichen einer Palette: druckbares ASCII ohne Leerzeichen und ohne `.` (durchsichtig). */
const PALETTE_KEY = /^[!-\-/-~]$/;
const MAX_TEXTURES = 16;
const MAX_COLORS = 24;
const MAX_ROWS = 32;
/** Bildpunkte aller texturierten Flächen eines Modells zusammen. */
const MAX_TEXTURE_PIXELS = 6000;
const MAX_SWINGS = 4;
const MAX_SWING = 45;
const MAX_KEYS = 32;
const MAX_SECONDS = 15;
const MAX_EMOTE_DEGREES = 720;
const MAX_PROPS = 8;
const MAX_PARTICLES = 6;
const MAX_BODY_PIXELS = 64;
const MAX_BODY_DEGREES = 1080;
const MAX_SOUNDS = 8;
const IMPACTS = ["none", "snow", "poof"];
const SOUNDS = ["snowball", "snow", "bell", "pop", "whoosh", "boom", "portal", "chime", "step", "eat", "guitar"];
/** So lange läuft ein endloses Emote in der Vorschau, bevor es neu beginnt. */
const LOOP_PREVIEW_SECONDS = 15;

class Invalid extends Error {}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function number(value: unknown, min: number, max: number, what: string): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) {
    throw new Invalid(`${what} muss von ${min} bis ${max} sein`);
  }
  return value;
}

function triple(value: unknown, limit: number, what: string): Vec3 {
  if (!Array.isArray(value) || value.length !== 3) throw new Invalid(`${what} braucht [x, y, z]`);
  return [number(value[0], -limit, limit, what), number(value[1], -limit, limit, what), number(value[2], -limit, limit, what)];
}

function parseId(json: Record<string, unknown>): string {
  if (typeof json.id !== "string" || !ID.test(json.id)) throw new Invalid("id fehlt oder ist ungültig");
  return json.id;
}

function parseNames(json: Record<string, unknown>, id: string): Record<string, string> {
  if (!isObject(json.names)) throw new Invalid(`${id}: names fehlt`);
  const names: Record<string, string> = {};
  for (const [language, name] of Object.entries(json.names).slice(0, MAX_NAMES)) {
    if (!LANGUAGE.test(language) || typeof name !== "string") continue;
    const clean = name.trim().slice(0, MAX_NAME);
    if (clean) names[language] = clean;
  }
  if (!names.en_us) throw new Invalid(`${id}: names.en_us fehlt`);
  return names;
}

/** Liest die Liste `key`; Einträge, die nicht passen, fallen weg. */
function parseList<T extends { id: string }>(root: unknown, key: string, parseOne: (json: Record<string, unknown>) => T): T[] {
  if (!isObject(root) || !Array.isArray(root[key])) throw new Invalid(`Liste ${key} fehlt`);
  const items: T[] = [];
  const seen = new Set<string>();
  for (const raw of root[key]) {
    if (items.length >= MAX_ITEMS) break;
    try {
      if (!isObject(raw)) throw new Invalid("Eintrag ist kein Objekt");
      const item = parseOne(raw);
      if (seen.has(item.id)) throw new Invalid(`${item.id} steht doppelt in der Liste`);
      seen.add(item.id);
      items.push(item);
    } catch (error) {
      if (!(error instanceof Invalid)) throw error;
      console.warn(`[cosmetics] ${key}: Eintrag ausgelassen –`, error.message);
    }
  }
  return items;
}

type Textures = Map<string, CosmeticTexture>;

/** Zählt Teile, Würfel und Bildpunkte eines ganzen Modells mit, damit die Grenzen für alle Teile zusammen gelten. */
interface ModelCount {
  parts: number;
  boxes: number;
  pixels: number;
  swings: number;
  textures: Textures;
  /**
   * Kleinster erlaubter Wert von `swing` in der obersten Ebene (Gürtel, Flügel); `null` = Schwingen gibt es nicht,
   * `"ignore"` = es wird überlesen (Emotes).
   */
  swingFrom: number | null | "ignore";
}

const newCount = (textures: Textures, swingFrom: ModelCount["swingFrom"] = null): ModelCount => ({
  parts: 0, boxes: 0, pixels: 0, swings: 0, textures, swingFrom,
});

function parseTexture(what: string, raw: unknown): CosmeticTexture {
  if (!isObject(raw) || !isObject(raw.palette)) throw new Invalid(`${what}: palette fehlt`);
  const colors = Object.entries(raw.palette);
  if (colors.length === 0 || colors.length > MAX_COLORS) throw new Invalid(`${what}: 1 bis ${MAX_COLORS} Farben nötig`);
  const palette: Record<string, string> = {};
  for (const [key, color] of colors) {
    if (!PALETTE_KEY.test(key) || typeof color !== "string" || !COLOR.test(color)) throw new Invalid(`${what}: palette ungültig`);
    palette[key] = color.toLowerCase();
  }
  const { rows } = raw;
  if (!Array.isArray(rows) || rows.length === 0 || rows.length > MAX_ROWS) throw new Invalid(`${what}: 1 bis ${MAX_ROWS} Zeilen nötig`);
  for (const row of rows) {
    if (typeof row !== "string" || row.length === 0 || row.length > MAX_ROWS || row.length !== rows[0].length) {
      throw new Invalid(`${what}: Zeilen müssen gleich lang sein, 1 bis ${MAX_ROWS} Zeichen`);
    }
    if ([...row].some((char) => char !== "." && !(char in palette))) throw new Invalid(`${what}: ein Zeichen fehlt in palette`);
  }
  if (raw.fit !== undefined && typeof raw.fit !== "boolean") throw new Invalid(`${what}: fit muss true oder false sein`);
  return {
    palette,
    rows: [...rows],
    // nicht runden: 1/3 statt 0.333 entscheidet, ob eine Fläche genau aufgeht
    texel: raw.texel === undefined ? 1 : number(raw.texel, 0.25, 8, `${what}: texel`),
    fit: raw.fit === true,
  };
}

function parseTextures(what: string, raw: unknown): Textures {
  const textures: Textures = new Map();
  if (raw === undefined) return textures;
  if (!isObject(raw)) throw new Invalid(`${what}: textures ist kein Objekt`);
  const entries = Object.entries(raw);
  if (entries.length > MAX_TEXTURES) throw new Invalid(`${what}: mehr als ${MAX_TEXTURES} Texturen`);
  for (const [name, texture] of entries) {
    if (!TEXTURE_NAME.test(name)) throw new Invalid(`${what}: Name einer Textur ungültig`);
    textures.set(name, parseTexture(`${what}: Textur ${name}`, texture));
  }
  return textures;
}

/** `texture` eines Teils (ein Name für alle Flächen oder `{ all, front, … }`) → die Textur jeder Fläche. */
function parseTextureUse(what: string, raw: unknown, textures: Textures): HatPart["texture"] {
  const use = typeof raw === "string" ? { all: raw } : raw;
  if (!isObject(use)) throw new Invalid(`${what}: texture ungültig`);
  const named: Partial<Record<BoxFace | "all", CosmeticTexture>> = {};
  for (const [face, name] of Object.entries(use)) {
    if (face !== "all" && !(BOX_FACES as readonly string[]).includes(face)) throw new Invalid(`${what}: texture: Fläche ${face} gibt es nicht`);
    const texture = typeof name === "string" ? textures.get(name) : undefined;
    if (!texture) throw new Invalid(`${what}: texture: diese Textur gibt es nicht`);
    named[face as BoxFace | "all"] = texture;
  }
  const byFace: Partial<Record<BoxFace, CosmeticTexture>> = {};
  for (const face of BOX_FACES) {
    const texture = named[face] ?? named.all;
    if (texture) byFace[face] = texture;
  }
  return Object.keys(byFace).length > 0 ? byFace : null;
}

/** Breite und Höhe einer Würfelfläche. */
export function faceSize([, , , w, h, d]: HatBox, face: BoxFace): [number, number] {
  return [face === "left" || face === "right" ? d : w, face === "top" || face === "bottom" ? d : h];
}

/** Bildpunkte (Spalten, Zeilen) einer Textur auf einer Fläche – rechnet wie `_cells` in `scripts/cosmetics/baker.py`. */
export function textureCells(texture: CosmeticTexture, width: number, height: number): [number, number] {
  if (texture.fit) return [texture.rows[0].length, texture.rows.length];
  const steps = (length: number) => Math.max(1, Math.ceil(length / texture.texel - 0.001));
  return [steps(width), steps(height)];
}

/** Prüft ein Teil samt Unterteilen (`what` steht vorn in der Meldung). */
function parsePart(what: string, raw: unknown, depth: number, count: ModelCount): HatPart {
  if (!isObject(raw)) throw new Invalid(`${what}: Teil ist kein Objekt`);
  if (depth > MAX_DEPTH) throw new Invalid(`${what}: Teile höchstens ${MAX_DEPTH} Ebenen tief`);
  if (++count.parts > MAX_PARTS) throw new Invalid(`${what}: mehr als ${MAX_PARTS} Teile`);
  const part: HatPart = {
    color: null,
    at: raw.at === undefined ? null : triple(raw.at, MAX_PIXELS, `${what}: at`),
    rot: raw.rot === undefined ? null : triple(raw.rot, MAX_HAT_DEGREES, `${what}: rot`),
    boxes: [],
    texture: null,
    swing: null,
    parts: [],
  };
  const from = count.swingFrom;
  if (raw.swing !== undefined && from !== "ignore") {
    if (from === null || depth !== 1) throw new Invalid(`${what}: swing gibt es nur bei Gürteln und Flügeln in der obersten Ebene`);
    if (++count.swings > MAX_SWINGS) throw new Invalid(`${what}: mehr als ${MAX_SWINGS} schwingende Teile`);
    const swing = triple(raw.swing, MAX_SWING, `${what}: swing`);
    if (swing.some((degrees) => degrees < from)) throw new Invalid(`${what}: swing muss von ${from} bis ${MAX_SWING} sein`);
    part.swing = swing;
  }
  if (raw.texture !== undefined) part.texture = parseTextureUse(what, raw.texture, count.textures);
  if (raw.boxes !== undefined) {
    if (!Array.isArray(raw.boxes)) throw new Invalid(`${what}: boxes ist keine Liste`);
    if (raw.boxes.length > 0) {
      if (typeof raw.color !== "string" || !COLOR.test(raw.color)) throw new Invalid(`${what}: color fehlt (#rrggbb)`);
      part.color = raw.color;
    }
    for (const box of raw.boxes) {
      if (!Array.isArray(box) || box.length !== 6) throw new Invalid(`${what}: Würfel braucht [x, y, z, Breite, Höhe, Tiefe]`);
      if (++count.boxes > MAX_BOXES) throw new Invalid(`${what}: mehr als ${MAX_BOXES} Würfel`);
      part.boxes.push(
        box.map((value, i) =>
          i < 3 ? number(value, -MAX_PIXELS, MAX_PIXELS, `${what}: Würfel-Position`) : number(value, 0.05, MAX_PIXELS, `${what}: Würfel-Größe`),
        ) as HatBox,
      );
    }
    for (const box of part.boxes) {
      for (const [face, texture] of Object.entries(part.texture ?? {})) {
        const [columns, lines] = textureCells(texture, ...faceSize(box, face as BoxFace));
        count.pixels += columns * lines;
      }
    }
    if (count.pixels > MAX_TEXTURE_PIXELS) throw new Invalid(`${what}: mehr als ${MAX_TEXTURE_PIXELS} Bildpunkte`);
  }
  if (raw.parts !== undefined) {
    if (!Array.isArray(raw.parts)) throw new Invalid(`${what}: parts ist keine Liste`);
    part.parts = raw.parts.map((child) => parsePart(what, child, depth + 1, count));
  }
  if (part.boxes.length === 0 && part.parts.length === 0) throw new Invalid(`${what}: Teil ohne Würfel und ohne Unterteile`);
  return part;
}

/** Prüft ein ganzes Modell (Liste von Teilen) mit den Grenzen eines Hutes. */
function parseParts(what: string, raw: unknown, count: ModelCount): HatPart[] {
  if (!Array.isArray(raw) || raw.length === 0) throw new Invalid(`${what}: parts fehlt`);
  const parts = raw.map((part) => parsePart(what, part, 1, count));
  if (count.boxes === 0) throw new Invalid(`${what}: mindestens ein Würfel nötig`);
  return parts;
}

/** Platz eines Teils; ohne Angabe der übliche. */
function parseSlot<T extends string>(id: string, raw: unknown, slots: readonly T[], usual: T): T {
  if (raw === undefined) return usual;
  if (!slots.includes(raw as T)) throw new Invalid(`${id}: slot unbekannt`);
  return raw as T;
}

function parseCovers(id: string, raw: unknown): HatSlot[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw) || raw.length > HAT_SLOTS.length) throw new Invalid(`${id}: covers ist keine Liste`);
  return raw.map((slot) => parseSlot(id, slot ?? "", HAT_SLOTS, "head"));
}

/** Hut oder Buddy (`kind` nur für die Meldung): dasselbe Format, beim Buddy zählt `anchor` nicht. */
/** Nur mit dieser Belohnung aus einer Special Quest oder einem Bundle (wie im Cape-Server: catalog.mjs). */
function parseReward(json: Record<string, unknown>, id: string): string | null {
  if (json.reward === undefined) return null;
  if (typeof json.reward !== "string" || !/^[a-z0-9_]{1,24}$/.test(json.reward)) throw new Invalid(`${id}: reward ungültig`);
  return json.reward;
}

function parseHat(json: Record<string, unknown>, kind = "Hut"): CatalogHat {
  const id = parseId(json);
  if (id === "none") throw new Invalid(`id "none" ist vergeben (kein ${kind})`);
  const names = parseNames(json, id);
  if (json.anchor !== undefined && json.anchor !== "head" && json.anchor !== "shoulder") {
    throw new Invalid(`${id}: anchor unbekannt`);
  }
  return {
    id,
    names,
    anchor: json.anchor === "shoulder" ? "shoulder" : "head",
    slot: parseSlot(id, json.slot, HAT_SLOTS, "head"),
    covers: parseCovers(id, json.covers),
    scale: json.scale === undefined ? 1 : number(json.scale, 0.1, 3, `${id}: scale`),
    glow: json.glow === true,
    bob: json.bob === undefined ? 0 : number(json.bob, 0, 4, `${id}: bob`),
    sway: json.sway === undefined ? 0 : number(json.sway, 0, 45, `${id}: sway`),
    reward: parseReward(json, id),
    parts: parseParts(id, json.parts, newCount(parseTextures(id, json.textures))),
  };
}

/** Gürtel oder Flügel: wie ein Hut, aber fest am Körper (kein `anchor`, `bob`, `sway`) und mit schwingenden Teilen. */
function parseOnBody(json: Record<string, unknown>, kind: string, swingFrom: number): CatalogWings {
  const id = parseId(json);
  if (id === "none") throw new Invalid(`id "none" ist vergeben (${kind})`);
  return {
    id,
    names: parseNames(json, id),
    scale: json.scale === undefined ? 1 : number(json.scale, 0.1, 3, `${id}: scale`),
    glow: json.glow === true,
    reward: parseReward(json, id),
    parts: parseParts(id, json.parts, newCount(parseTextures(id, json.textures), swingFrom)),
  };
}

function parseTrack(id: string, part: EmotePart, json: unknown): EmoteTrack {
  const where = `${id}/${part}`;
  if (!isObject(json)) throw new Invalid(`${where} ist kein Objekt`);
  // „base“ (Bezug auf die laufende Haltung) spielt in der Vorschau keine Rolle: die Figur steht still
  if (json.base !== undefined && json.base !== "none" && json.base !== "current" && json.base !== "head") {
    throw new Invalid(`${where}: base unbekannt`);
  }
  if (json.ease !== undefined && json.ease !== "sine" && json.ease !== "linear") throw new Invalid(`${where}: ease unbekannt`);
  return { part, ...parseKeys(where, json, MAX_EMOTE_DEGREES, json.ease === "linear" ? "linear" : "sine", (key) => key) };
}

/** Takt und Schlüsselbilder einer Bewegung; `complete` liest, was ein Schlüsselbild außer Zeit und Drehung hat. */
function parseKeys<K extends EmoteKey>(
  where: string,
  json: Record<string, unknown>,
  maxDegrees: number,
  usual: EmoteCurve,
  complete: (key: EmoteKey, raw: Record<string, unknown>) => K,
): { cycle: number; keys: K[] } {
  const cycle = json.cycle === undefined ? 0 : number(json.cycle, 0.1, MAX_SECONDS, `${where}: cycle`);
  if (!Array.isArray(json.keys) || json.keys.length === 0 || json.keys.length > MAX_KEYS) {
    throw new Invalid(`${where}: 1 bis ${MAX_KEYS} Schlüsselbilder nötig`);
  }
  let last = -1;
  const keys = json.keys.map((raw): K => {
    if (!isObject(raw)) throw new Invalid(`${where}: Schlüsselbild braucht t und rot [x, y, z]`);
    const t = number(raw.t, 0, MAX_SECONDS, `${where}: t`);
    if (t <= last || (cycle > 0 && t >= cycle)) throw new Invalid(`${where}: Zeiten müssen aufsteigen und vor cycle liegen`);
    last = t;
    if (raw.curve !== undefined && !(EMOTE_CURVES as readonly unknown[]).includes(raw.curve)) throw new Invalid(`${where}: curve unbekannt`);
    const degrees = triple(raw.rot, maxDegrees, `${where}: Winkel`);
    return complete({ t, rot: degrees.map((d) => (d * Math.PI) / 180) as Vec3, curve: (raw.curve as EmoteCurve | undefined) ?? usual }, raw);
  });
  return { cycle, keys };
}

/** Bewegung der ganzen Figur. `pos` und `rot` dürfen fehlen (nichts verschoben, nichts gedreht). */
function parseBody(id: string, raw: unknown): EmoteBody {
  const where = `${id}: body`;
  if (!isObject(raw)) throw new Invalid(`${where}: kein Objekt`);
  const keys = Array.isArray(raw.keys) ? raw.keys.map((key) => (isObject(key) ? { ...key, rot: key.rot ?? [0, 0, 0] } : key)) : raw.keys;
  return {
    pivot: raw.pivot === undefined ? 12 : number(raw.pivot, -8, 24, `${where}: pivot`),
    ...parseKeys(where, { ...raw, keys }, MAX_BODY_DEGREES, "sine", (key, json): EmoteBodyKey => ({
      ...key,
      pos: json.pos === undefined ? [0, 0, 0] : triple(json.pos, MAX_BODY_PIXELS, `${where}: pos`),
    })),
  };
}

/** Zeitraum `from`–`to` einer Requisite oder Partikelquelle. */
function parseSpan(where: string, raw: Record<string, unknown>): { from: number; to: number | null } {
  const from = raw.from === undefined ? 0 : number(raw.from, 0, MAX_SECONDS, `${where}: from`);
  const to = raw.to === undefined ? null : number(raw.to, 0, MAX_SECONDS, `${where}: to`);
  if (to !== null && to <= from) throw new Invalid(`${where}: to muss nach from liegen`);
  return { from, to };
}

function parseParticles(id: string, raw: unknown): EmoteParticles {
  const where = `${id}: particles`;
  if (!isObject(raw)) throw new Invalid(`${where}: kein Objekt`);
  if (!(PARTICLE_KINDS as readonly unknown[]).includes(raw.kind)) throw new Invalid(`${where}: kind unbekannt`);
  const on = raw.on ?? "body";
  if (!(EMOTE_LIMBS as readonly unknown[]).includes(on)) throw new Invalid(`${where}: on unbekannt`);
  return {
    kind: raw.kind as ParticleKind,
    ...parseSpan(where, raw),
    on: on as EmoteLimb,
    at: raw.at === undefined ? [0, 0, 0] : triple(raw.at, MAX_PIXELS, `${where}: at`),
    rate: raw.rate === undefined ? 8 : number(raw.rate, 1, 40, `${where}: rate`),
    spread: raw.spread === undefined ? 4 : number(raw.spread, 0, MAX_PIXELS, `${where}: spread`),
  };
}

/** Bewegungen je Körperteil (`{"right_arm": {…}, …}`). */
function parseTracks(id: string, raw: unknown): EmoteTrack[] {
  if (!isObject(raw)) throw new Invalid(`${id}: tracks fehlt`);
  return Object.entries(raw).map(([name, track]) => {
    if (!(EMOTE_PARTS as readonly string[]).includes(name)) throw new Invalid(`${id}: Körperteil ${name} unbekannt`);
    return parseTrack(id, name as EmotePart, track);
  });
}

function parseProp(id: string, raw: unknown, textures: Textures): EmoteProp {
  const where = `${id}: props`;
  if (!isObject(raw)) throw new Invalid(`${where}: kein Objekt`);
  if (typeof raw.on !== "string" || !(EMOTE_LIMBS as readonly string[]).includes(raw.on)) throw new Invalid(`${where}: on unbekannt`);
  return {
    on: raw.on as EmoteLimb,
    ...parseSpan(where, raw),
    at: raw.at === undefined ? [0, 0, 0] : triple(raw.at, MAX_PIXELS, `${where}: at`),
    rot: raw.rot === undefined ? [0, 0, 0] : triple(raw.rot, MAX_HAT_DEGREES, `${where}: rot`),
    scale: raw.scale === undefined ? 1 : number(raw.scale, 0.1, 3, `${where}: scale`),
    parts: parseParts(where, raw.parts, newCount(textures, "ignore")),
  };
}

function parseThrow(id: string, raw: unknown, textures: Textures): EmoteThrow {
  const where = `${id}: throw`;
  if (!isObject(raw)) throw new Invalid(`${where}: kein Objekt`);
  const t = number(raw.t, 0, MAX_SECONDS, `${where}: t`);
  // Tempo, Schwung und Fallen prüfen, auch wenn der Shop nichts fliegen lässt: sonst zeigte er ein Emote, das es im Spiel nicht gibt
  if (raw.speed !== undefined) number(raw.speed, 0.1, 3, `${where}: speed`);
  if (raw.up !== undefined) number(raw.up, 0, 1, `${where}: up`);
  if (raw.gravity !== undefined) number(raw.gravity, 0, 0.2, `${where}: gravity`);
  if (raw.spin !== undefined) number(raw.spin, 0, 90, `${where}: spin`);
  if (raw.impact !== undefined && (typeof raw.impact !== "string" || !IMPACTS.includes(raw.impact))) {
    throw new Invalid(`${where}: impact unbekannt`);
  }
  return {
    t,
    scale: raw.scale === undefined ? 1 : number(raw.scale, 0.1, 3, `${where}: scale`),
    parts: parseParts(where, raw.parts, newCount(textures, "ignore")),
  };
}

/** Geräusche spielt der Shop nicht ab – geprüft werden sie trotzdem, wie im Spiel. */
function checkSounds(id: string, raw: unknown): void {
  if (!Array.isArray(raw) || raw.length > MAX_SOUNDS) throw new Invalid(`${id}: sounds: höchstens ${MAX_SOUNDS}`);
  for (const entry of raw) {
    if (!isObject(entry) || typeof entry.sound !== "string" || !SOUNDS.includes(entry.sound)) {
      throw new Invalid(`${id}: sounds: sound unbekannt`);
    }
    number(entry.t, 0, MAX_SECONDS, `${id}: sounds: t`);
  }
}

function parseCostume(id: string, raw: unknown, textures: Textures): EmoteCostume {
  const where = `${id}: costume`;
  if (!isObject(raw)) throw new Invalid(`${where}: kein Objekt`);
  if (!Array.isArray(raw.parts) || raw.parts.length === 0) throw new Invalid(`${where}: parts fehlt`);
  const count = newCount(textures, "ignore");
  const parts = raw.parts.map((rawPart): CostumePart => {
    const part = parsePart(where, rawPart, 1, count);
    const follow = (rawPart as Record<string, unknown>).follow;
    if (follow !== undefined && (typeof follow !== "string" || !(EMOTE_PARTS as readonly string[]).includes(follow))) {
      throw new Invalid(`${where}: follow unbekannt`);
    }
    return { ...part, follow: (follow as EmotePart | undefined) ?? null };
  });
  if (count.boxes === 0) throw new Invalid(`${where}: mindestens ein Würfel nötig`);
  const hop = raw.hop === undefined ? 0 : number(raw.hop, 0, 8, `${where}: hop`);
  return {
    scale: raw.scale === undefined ? 1 : number(raw.scale, 0.1, 3, `${where}: scale`),
    hop,
    hopCycle: raw.hop_cycle === undefined ? 0.5 : number(raw.hop_cycle, 0.1, MAX_SECONDS, `${where}: hop_cycle`),
    parts,
    tracks: raw.tracks === undefined ? [] : parseTracks(where, raw.tracks),
  };
}

function parseEmote(json: Record<string, unknown>): CatalogEmote {
  const id = parseId(json);
  const names = parseNames(json, id);
  const loop = json.loop === true;
  const duration = loop ? LOOP_PREVIEW_SECONDS : number(json.duration, 0.2, MAX_SECONDS, `${id}: duration`);
  const tracks = parseTracks(id, json.tracks);
  if (tracks.length === 0) throw new Invalid(`${id}: mindestens ein Körperteil nötig`);
  // ohne Angabe: das zweite Schlüsselbild der ersten bewegten Spur – meist der Ausschlag der Bewegung
  const moving = tracks.find((track) => track.keys.length > 1);
  const iconTime = json.icon === undefined ? (moving ? moving.keys[1].t : 0) : number(json.icon, 0, MAX_SECONDS, `${id}: icon`);
  // was das Emote mitbringt (ab Spielversion 1.8.5): ein Fehler darin lässt das ganze Emote weg, wie im Spiel
  const textures = parseTextures(id, json.textures);
  let props: EmoteProp[] = [];
  if (json.props !== undefined) {
    if (!Array.isArray(json.props) || json.props.length > MAX_PROPS) throw new Invalid(`${id}: props: höchstens ${MAX_PROPS}`);
    props = json.props.map((prop) => parseProp(id, prop, textures));
  }
  const thrown = json.throw === undefined ? null : parseThrow(id, json.throw, textures);
  if (json.sounds !== undefined) checkSounds(id, json.sounds);
  const costume = json.costume === undefined ? null : parseCostume(id, json.costume, textures);
  const body = json.body === undefined ? null : parseBody(id, json.body);
  let particles: EmoteParticles[] = [];
  if (json.particles !== undefined) {
    if (!Array.isArray(json.particles) || json.particles.length > MAX_PARTICLES) throw new Invalid(`${id}: particles: höchstens ${MAX_PARTICLES}`);
    particles = json.particles.map((entry) => parseParticles(id, entry));
  }
  return { id, names, duration, loop, iconTime, tracks, body, particles, props, thrown, costume, reward: parseReward(json, id) };
}

/** Hüte aus einem Katalog (`{"hats": […]}`); wirft, wenn die Liste fehlt. */
export const parseHatCatalog = (root: unknown): CatalogHat[] => parseList(root, "hats", (json) => parseHat(json));

/** Gürtel aus einem Katalog (`{"belts": […]}`); wirft, wenn die Liste fehlt. */
export const parseBeltCatalog = (root: unknown): CatalogBelt[] =>
  parseList(root, "belts", (json) => {
    const belt = parseOnBody(json, "kein Gürtel", 0);
    return { ...belt, slot: parseSlot(belt.id, json.slot, BELT_SLOTS, "hip") };
  });

/** Flügel aus einem Katalog (`{"wings": […]}`); wirft, wenn die Liste fehlt. Links und rechts schwingen gegengleich, daher auch negativ. */
export const parseWingsCatalog = (root: unknown): CatalogWings[] =>
  parseList(root, "wings", (json) => parseOnBody(json, "keine Flügel", -MAX_SWING));

/** Buddys aus einem Katalog (`{"buddies": […]}`); wirft, wenn die Liste fehlt. */
export const parseBuddyCatalog = (root: unknown): CatalogBuddy[] => parseList(root, "buddies", (json) => parseHat(json, "Buddy"));

/** Emotes aus einem Katalog (`{"emotes": […]}`); wirft, wenn die Liste fehlt. */
export const parseEmoteCatalog = (root: unknown): CatalogEmote[] => parseList(root, "emotes", parseEmote);

// ------------------------------------------------------------------ laden

async function load<T>(kind: "hats" | "belts" | "wings" | "buddies" | "emotes", parse: (root: unknown) => T[], bundled: unknown): Promise<CosmeticsCatalog<T>> {
  try {
    const items = parse(await invoke<unknown>("salami_cosmetics_catalog", { kind }));
    if (items.length > 0) return { items, live: true };
    console.warn(`[cosmetics] Katalog ${kind} vom Cape-Server ist leer – nehme die Liste aus dem Launcher`);
  } catch (error) {
    console.warn(`[cosmetics] Katalog ${kind} nicht geladen – nehme die Liste aus dem Launcher:`, error);
  }
  return { items: parse(bundled), live: false };
}

/** Alle Hüte, vom Cape-Server oder (ohne Verbindung) aus dem Launcher. */
export const getHatCatalog = () => load("hats", parseHatCatalog, bundledHats);

/** Alle Gürtel, vom Cape-Server oder (ohne Verbindung, oder wenn der Server noch keine Gürtel kennt) aus dem Launcher. */
export const getBeltCatalog = () => load("belts", parseBeltCatalog, bundledBelts);

/** Alle Flügel, vom Cape-Server oder (ohne Verbindung, oder wenn der Server noch keine Flügel kennt) aus dem Launcher. */
export const getWingsCatalog = () => load("wings", parseWingsCatalog, bundledWings);

/** Alle Buddys, vom Cape-Server oder (ohne Verbindung) aus dem Launcher. */
export const getBuddyCatalog = () => load("buddies", parseBuddyCatalog, bundledBuddies);

/** Alle Emotes, vom Cape-Server oder (ohne Verbindung) aus dem Launcher. */
export const getEmoteCatalog = () => load("emotes", parseEmoteCatalog, bundledEmotes);

// ------------------------------------------------------------------ benutzen

/** Anzeigename in der Sprache des Launchers (`de` → `de_de`), sonst englisch. */
export function cosmeticName(item: { id: string; names: Record<string, string> }, language: string | undefined): string {
  const short = (language ?? "en").toLowerCase().split(/[-_]/)[0];
  const own = item.names[`${short}_${short}`] ?? Object.entries(item.names).find(([key]) => key.startsWith(`${short}_`))?.[1];
  return own ?? item.names.en_us ?? item.id;
}

/** Vertragen sich zwei Hüte? Nicht, wenn sie denselben Platz haben oder einer den des anderen mit ausfüllt. */
export const hatsClash = (a: CatalogHat, b: CatalogHat): boolean =>
  a.slot === b.slot || a.covers.includes(b.slot) || b.covers.includes(a.slot);

/** Legt `item` zu dem Getragenen dazu; was sich nicht mit ihm verträgt, fällt weg. */
export function putOn<T extends { id: string }>(worn: T[], item: T, clash: (a: T, b: T) => boolean): T[] {
  return [...worn.filter((other) => other.id !== item.id && !clash(other, item)), item];
}

const BACK_OVERSHOOT = 1.70158;

/** Weg zwischen zwei Schlüsselbildern: `f` ist der Anteil der Zeit (0..1), das Ergebnis der des Weges – wie `Emote.Curve` im Spiel. */
export function curveAt(curve: EmoteCurve, f: number): number {
  switch (curve) {
    case "linear":
      return f;
    case "in":
      return f * f * f;
    case "out":
      return 1 - (1 - f) ** 3;
    case "back":
      return 1 + (BACK_OVERSHOOT + 1) * (f - 1) ** 3 + BACK_OVERSHOOT * (f - 1) ** 2;
    case "bounce": {
      const n = 7.5625;
      const d = 2.75;
      if (f < 1 / d) return n * f * f;
      if (f < 2 / d) return n * (f - 1.5 / d) ** 2 + 0.75;
      if (f < 2.5 / d) return n * (f - 2.25 / d) ** 2 + 0.9375;
      return n * (f - 2.625 / d) ** 2 + 0.984375;
    }
    case "hold":
      return f < 1 ? 0 : 1;
    default:
      return (1 - Math.cos(Math.PI * f)) / 2;
  }
}

const between = (from: Vec3, to: Vec3, f: number): Vec3 => [
  from[0] + (to[0] - from[0]) * f,
  from[1] + (to[1] - from[1]) * f,
  from[2] + (to[2] - from[2]) * f,
];

/** Die Schlüsselbilder um die Zeit `t` und der Anteil des Weges dazwischen. */
function keysAt<K extends EmoteKey>({ keys, cycle }: { keys: K[]; cycle: number }, t: number): [K, K, number] {
  const n = keys.length;
  if (n === 1) return [keys[0], keys[0], 0];
  let from: K;
  let to: K;
  let span: number;
  let into: number;
  if (cycle > 0) {
    const tt = t % cycle;
    let next = 0;
    while (next < n && keys[next].t <= tt) next++;
    // next = erstes Schlüsselbild nach tt; davor liegt next-1 (oder das letzte aus dem vorigen Durchlauf)
    from = keys[(next - 1 + n) % n];
    to = keys[next % n];
    const fromT = next === 0 ? from.t - cycle : from.t;
    const toT = next === n ? to.t + cycle : to.t;
    span = toT - fromT;
    into = tt - fromT;
  } else {
    if (t <= keys[0].t) return [keys[0], keys[0], 0];
    if (t >= keys[n - 1].t) return [keys[n - 1], keys[n - 1], 0];
    let next = 1;
    while (keys[next].t <= t) next++;
    from = keys[next - 1];
    to = keys[next];
    span = to.t - from.t;
    into = t - from.t;
  }
  const f = span <= 0 ? 1 : Math.max(0, Math.min(1, into / span));
  return [from, to, curveAt(from.curve, f)];
}

/** Drehung einer Spur zur Zeit `t` (Sekunden seit Beginn), in Radiant – wie `Emote.Track.sample` im Spiel. */
export function sampleTrack(track: EmoteTrack, t: number): Vec3 {
  const [from, to, f] = keysAt(track, t);
  return between(from.rot, to.rot, f);
}

/** Verschiebung (Pixel) und Drehung (Radiant) der ganzen Figur zur Zeit `t`. */
export function sampleBody(body: EmoteBody, t: number): { pos: Vec3; rot: Vec3 } {
  const [from, to, f] = keysAt(body, t);
  return { pos: between(from.pos, to.pos, f), rot: between(from.rot, to.rot, f) };
}
