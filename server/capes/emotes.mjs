/**
 * Emote-Katalog prüfen – wird von server.mjs eingebunden. Die Emotes stehen als Daten in emotes.json
 * (Haltungen als Schlüsselbilder), damit ein neues Emote kein Launcher-Update braucht: Datei auf dem
 * Server ändern, der Server lädt sie neu und meldet es allen Spielen.
 *
 * Ein Emote:
 *   {
 *     "id": "wave",                                   a–z, 0–9, _ (höchstens 24 Zeichen)
 *     "names": { "en_us": "Wave", "de_de": "Winken" }, Anzeigename je Sprache (en_us ist der Rückfall)
 *     "duration": 2.4,                                Sekunden (0.2–15) – oder "loop": true: läuft, bis
 *                                                     sich der Spieler bewegt (höchstens 15 s)
 *     "icon": 0.3,                                    optional: Zeitpunkt für das Symbol im Menü
 *     "reward": "xmas2026",                           optional: nur für Spieler, die diese Belohnung (Special
 *                                                     Quest der Salami-App) freigeschaltet haben – Format wie id
 *     "tracks": {                                     je Körperteil: head, right_arm, left_arm, right_leg, left_leg
 *       "right_arm": {
 *         "base": "none",                             none: Winkel gelten direkt · current: zur normalen
 *                                                     Haltung addiert · head: zur Blickrichtung addiert
 *         "cycle": 0.57,                              optional: Schlüsselbilder wiederholen sich so oft (s);
 *                                                     ohne cycle laufen sie einmal und halten das letzte
 *         "ease": "sine",                             sine (weich, Standard) oder linear
 *         "keys": [{ "t": 0, "rot": [0, 0, 129] }, { "t": 0.285, "rot": [0, 0, 169], "curve": "back" }]
 *       }                                             t in Sekunden (aufsteigend), rot = [x, y, z] in Grad;
 *     },                                              curve (optional): Weg von diesem Bild zum nächsten – sine,
 *                                                     linear, in (zieht an), out (bremst ab), back (schwingt über),
 *                                                     bounce (federt nach), hold (springt erst am Ende); ohne
 *                                                     Angabe gilt "ease"
 *                                                     "bend" (optional, nicht beim Kopf): Ellbogen oder Knie, Grad (0–130)
 *                                                     oder [Grad, Richtung]: 0 = wie der Körper es kann (Unterarm nach
 *                                                     vorn, Unterschenkel nach hinten), 90 = zur Körpermitte, -90 = außen
 *     "waist": {                                      optional: Taille – dreht Brust, Kopf und Arme gegen die Hüfte
 *       "cycle": 1.2,                                 optional, wie bei tracks
 *       "keys": [{ "t": 0, "rot": [20, 0, 0], "curve": "out" }]
 *     },                                              rot höchstens [100, 45, 60] Grad in beide Richtungen
 *     "body": {                                       optional: bewegt die ganze Figur samt allem, was daran hängt
 *       "pivot": 12,                                  Drehpunkt [0, pivot, 0] (-8 bis 24; 24 = Füße, Standard 12)
 *       "cycle": 1.2,                                 optional, wie bei tracks
 *       "keys": [{ "t": 0, "pos": [0, 0, 0], "rot": [0, 0, 0], "curve": "out" }]
 *     },                                              pos in Pixeln (-64 bis 64, y+ ist unten), rot in Grad (-1080 bis
 *                                                     1080), beide optional. Nur Optik: Hitbox, Name und Kamera bleiben
 *     "textures": { … },                              optional: Pixelbilder wie bei einem Hut, für "texture" in den
 *                                                     Würfeln von props, throw und costume
 *     "particles": [                                  optional: Partikel, höchstens 6
 *       {
 *         "kind": "portal",                           portal, soul, enchant, flame, smoke, heart, note, snow, spark
 *         "from": 0, "to": 1,                         optional: nur in dieser Zeit (Sekunden)
 *         "on": "body", "at": [0, 0, 0],              optional: Körperteil (wie props, Standard body) und Platz daran
 *         "rate": 8, "spread": 4                      optional: je Sekunde (1–40), streuen so viele Pixel (0–32)
 *       }
 *     ],
 *     "props": [                                      optional: Requisiten an einem Körperteil (höchstens 8)
 *       {
 *         "on": "right_arm",                          head, body, right_arm, left_arm, right_leg, left_leg
 *         "half": "upper",                            optional: welche Hälfte am Gelenk – upper (Oberarm, Oberschenkel,
 *                                                     Brust) oder lower (Unterarm, Unterschenkel, Hüfte). Ohne Angabe
 *                                                     Arme und Beine lower, body upper. Gibt es auch bei particles
 *         "from": 0, "to": 0.6,                       optional: nur in dieser Zeit zu sehen (Sekunden)
 *         "at": [-1, 10, 0],                          optional: Platz im Körperteil in Pixeln ab dessen Gelenk – die
 *                                                     Hand ist beim rechten Arm bei [-1, 10, 0], beim linken [1, 10, 0]
 *         "rot": [0, 0, 0], "scale": 1,               optional: gedreht (Grad), Größe (0.1–3)
 *         "parts": [ … ]                              Würfel wie bei einem Hut (hats.mjs), ab "at"
 *       }
 *     ],
 *     "throw": {                                      optional: etwas fliegt los – nur zum Ansehen, es trifft niemanden
 *       "t": 0.62,                                    Zeitpunkt des Wurfs
 *       "speed": 1, "up": 0.1, "gravity": 0.03,       optional: Tempo (Blöcke je Tick, 0.1–3), Schwung nach oben (0–1),
 *                                                     wie schnell es fällt (0–0.2)
 *       "scale": 1, "spin": 20,                       optional: Größe (0.1–3), Drehung je Tick in Grad (0–90)
 *       "impact": "snow",                             optional: none, snow oder poof – was beim Aufprall zu sehen ist
 *       "parts": [ … ]                                Würfel wie bei einem Hut, um den Nullpunkt herum
 *     },
 *     "sounds": [{ "t": 0.62, "sound": "snowball" }], optional: Geräusche, höchstens 8: snowball, snow, bell, pop,
 *                                                     whoosh, boom, portal, chime, step, eat, guitar
 *     "costume": {                                    optional: der Spieler wird zu einer Figur, solange das Emote läuft
 *       "scale": 1,                                   optional: Größe (0.1–3)
 *       "hop": 1, "hop_cycle": 0.5,                   optional: hüpft so viele Pixel (0–8) in diesem Takt (s)
 *       "parts": [                                    Teile wie bei einem Hut, im Raum des Spielers: Nullpunkt mitten im
 *         { "follow": "right_leg", "at": [ … ], … }   Hals, der Boden liegt bei y 24, vorn ist −z. Ein Teil der obersten
 *       ],                                            Ebene mit "follow" dreht sich um sein "at" wie dieses Körperteil
 *       "tracks": { … }                               optional: eigene Bewegungen der Figur, Format wie "tracks" oben;
 *     }                                               "follow": "head" schaut außerdem dorthin, wohin der Spieler schaut
 *   }
 *
 * Requisiten, Wurf, Geräusche und Verwandlung kennt das Spiel ab 1.8.5; ältere Versionen spielen nur die Bewegung.
 *
 * "body", "curve", "textures", "particles", "bend", "waist" und "half" überlesen Spiele, die sie nicht kennen. Mehr als 4 Requisiten oder ein
 * Geräusch hinter "pop" lehnen sie dagegen ab: dort fehlt dann das ganze Emote.
 *
 * Dieselben Grenzen prüft das Spiel beim Laden noch einmal (salami-core: emotes/Emote.java).
 */

import { CatalogError, number, object, parseId, parseList, parseNames } from "./catalog.mjs";
import { parsePart, parseParts, parseTextures } from "./hats.mjs";

export const EMOTE_PARTS = ["head", "right_arm", "left_arm", "right_leg", "left_leg"];
/** Woran eine Requisite hängen kann: die Körperteile, die ein Emote bewegt, und der Rumpf. */
const LIMBS = ["head", "body", ...EMOTE_PARTS.slice(1)];
const IMPACTS = ["none", "snow", "poof"];
const SOUNDS = ["snowball", "snow", "bell", "pop", "whoosh", "boom", "portal", "chime", "step", "eat", "guitar"];
const CURVES = ["sine", "linear", "in", "out", "back", "bounce", "hold"];
const PARTICLES = ["portal", "soul", "enchant", "flame", "smoke", "heart", "note", "snow", "spark"];
const MAX_PARTICLES = 6;
const MAX_PROPS = 8;
const MAX_SOUNDS = 8;
const MAX_PIXELS = 32;
const BASES = ["none", "current", "head"];
const EASES = ["sine", "linear"];
export const MAX_EMOTES = 128;
const MAX_KEYS = 32;
const MAX_SECONDS = 15;
const MAX_DEGREES = 720;
/** Die ganze Figur darf weiter weg und sich öfter drehen als ein Arm. */
const MAX_BODY_PIXELS = 64;
const MAX_BODY_DEGREES = 1080;
const MAX_BEND = 130;
/** So weit dreht sich die Taille: vor und zurück, um die Hochachse, zur Seite. */
const MAX_WAIST = [100, 45, 60];

function parseTrack(part, raw) {
  object(raw, part);
  const track = {};
  if (raw.base !== undefined && raw.base !== "none") {
    if (!BASES.includes(raw.base)) throw new CatalogError(`${part}: base unbekannt`);
    track.base = raw.base;
  }
  if (raw.cycle !== undefined) track.cycle = number(raw.cycle, 0.1, MAX_SECONDS, `${part}: cycle`);
  if (raw.ease !== undefined && raw.ease !== "sine") {
    if (!EASES.includes(raw.ease)) throw new CatalogError(`${part}: ease unbekannt`);
    track.ease = raw.ease;
  }
  track.keys = parseKeys(part, raw.keys, track.cycle, (key, i) => {
    if (!Array.isArray(key.rot) || key.rot.length !== 3) {
      throw new CatalogError(`${part}: Schlüsselbild ${i + 1} braucht t und rot [x, y, z]`);
    }
    const clean = { rot: key.rot.map((angle) => number(angle, -MAX_DEGREES, MAX_DEGREES, `${part}: Winkel`)) };
    if (key.bend !== undefined) {
      if (part === "head") throw new CatalogError("head: der Kopf hat kein Gelenk (bend)");
      const [angle, side] = Array.isArray(key.bend) && key.bend.length === 2 ? key.bend : [key.bend, 0];
      number(angle, 0, MAX_BEND, `${part}: bend`);
      number(side, -180, 180, `${part}: bend`);
      if (angle !== 0) clean.bend = side === 0 ? angle : [angle, side];
    }
    return clean;
  }, track.ease);
  return track;
}

/** Schlüsselbilder einer Spur; `read` liest, was außer Zeit und Weg darin steht. `usual`: Weg ohne Angabe. */
function parseKeys(part, raw, cycle, read, usual = "sine") {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_KEYS) {
    throw new CatalogError(`${part}: 1 bis ${MAX_KEYS} Schlüsselbilder nötig`);
  }
  let last = -1;
  return raw.map((key, i) => {
    object(key, `${part}: Schlüsselbild ${i + 1}`);
    const t = number(key.t, 0, MAX_SECONDS, `${part}: t`);
    if (t <= last) throw new CatalogError(`${part}: Zeiten müssen aufsteigen`);
    if (cycle !== undefined && t >= cycle) throw new CatalogError(`${part}: t liegt hinter cycle`);
    last = t;
    const clean = { t, ...read(key, i) };
    if (key.curve !== undefined) {
      if (!CURVES.includes(key.curve)) throw new CatalogError(`${part}: curve unbekannt`);
      if (key.curve !== usual) clean.curve = key.curve;
    }
    return clean;
  });
}

/** Bewegung der ganzen Figur (Sprung, Salto, Liegen …), gedreht um den Punkt [0, pivot, 0]. */
function parseBody(raw) {
  object(raw, "body");
  const body = {};
  if (raw.pivot !== undefined && raw.pivot !== 12) body.pivot = number(raw.pivot, -8, 24, "body: pivot");
  if (raw.cycle !== undefined) body.cycle = number(raw.cycle, 0.1, MAX_SECONDS, "body: cycle");
  body.keys = parseKeys("body", raw.keys, body.cycle, (key) => ({
    pos: key.pos === undefined ? [0, 0, 0] : triple(key.pos, MAX_BODY_PIXELS, "body: pos"),
    rot: key.rot === undefined ? [0, 0, 0] : triple(key.rot, MAX_BODY_DEGREES, "body: rot"),
  }));
  return body;
}

/** Taille: Brust, Kopf und Arme drehen sich gegen die Hüfte. */
function parseWaist(raw) {
  object(raw, "waist");
  const waist = {};
  if (raw.cycle !== undefined) waist.cycle = number(raw.cycle, 0.1, MAX_SECONDS, "waist: cycle");
  waist.keys = parseKeys("waist", raw.keys, waist.cycle, (key) => {
    if (!Array.isArray(key.rot) || key.rot.length !== 3) throw new CatalogError("waist: rot braucht [x, y, z]");
    return { rot: key.rot.map((angle, i) => number(angle, -MAX_WAIST[i], MAX_WAIST[i], "waist: rot")) };
  });
  return waist;
}

/** Welche Hälfte des Körperteils (Gelenk) etwas trägt; ohne Angabe gilt die übliche. */
function parseHalf(raw, into, what) {
  if (raw.half === undefined) return;
  if (raw.half !== "upper" && raw.half !== "lower") throw new CatalogError(`${what}: half unbekannt`);
  if ((raw.on ?? "body") === "head") throw new CatalogError(`${what}: der Kopf hat keine Hälften`);
  into.half = raw.half;
}

/** Zeitspanne from/to (Sekunden) einer Requisite oder von Partikeln. */
function parseSpan(raw, into, what) {
  if (raw.from !== undefined && raw.from !== 0) into.from = number(raw.from, 0, MAX_SECONDS, `${what}: from`);
  if (raw.to !== undefined) {
    into.to = number(raw.to, 0, MAX_SECONDS, `${what}: to`);
    if (into.to <= (into.from ?? 0)) throw new CatalogError(`${what}: to muss nach from liegen`);
  }
}

function parseParticles(raw) {
  if (!Array.isArray(raw) || raw.length > MAX_PARTICLES) throw new CatalogError(`particles: höchstens ${MAX_PARTICLES}`);
  return raw.map((entry) => {
    object(entry, "particles");
    if (!PARTICLES.includes(entry.kind)) throw new CatalogError("particles: kind unbekannt");
    const particles = { kind: entry.kind };
    parseSpan(entry, particles, "particles");
    if (entry.on !== undefined && entry.on !== "body") {
      if (!LIMBS.includes(entry.on)) throw new CatalogError("particles: on unbekannt");
      particles.on = entry.on;
    }
    parseHalf(entry, particles, "particles");
    if (entry.at !== undefined) particles.at = triple(entry.at, MAX_PIXELS, "particles: at");
    if (entry.rate !== undefined) particles.rate = number(entry.rate, 1, 40, "particles: rate");
    if (entry.spread !== undefined) particles.spread = number(entry.spread, 0, MAX_PIXELS, "particles: spread");
    return particles;
  });
}

/** Bewegungen je Körperteil ({"right_arm": {…}, …}). */
function parseTracks(raw, what) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new CatalogError(`${what} fehlt`);
  const tracks = {};
  for (const [part, track] of Object.entries(raw)) {
    if (!EMOTE_PARTS.includes(part)) throw new CatalogError(`Körperteil ${part} unbekannt`);
    tracks[part] = parseTrack(part, track);
  }
  return tracks;
}

function triple(raw, limit, what) {
  if (!Array.isArray(raw) || raw.length !== 3) throw new CatalogError(`${what} braucht [x, y, z]`);
  return raw.map((value) => number(value, -limit, limit, what));
}

/** Requisite: ein kleines Modell, das während des Emotes an einem Körperteil hängt. */
function parseProp(raw, model) {
  object(raw, "Requisite");
  if (!LIMBS.includes(raw.on)) throw new CatalogError("props: on unbekannt");
  const prop = { on: raw.on };
  parseHalf(raw, prop, "props");
  parseSpan(raw, prop, "props");
  if (raw.at !== undefined) prop.at = triple(raw.at, MAX_PIXELS, "props: at");
  if (raw.rot !== undefined) prop.rot = triple(raw.rot, 360, "props: rot");
  if (raw.scale !== undefined && raw.scale !== 1) prop.scale = number(raw.scale, 0.1, 3, "props: scale");
  prop.parts = parseParts(raw.parts, model);
  return prop;
}

/** Wurf: ein Modell fliegt zu einem Zeitpunkt los. Nur Optik – das Spiel lässt es an Blöcken zerplatzen. */
function parseThrow(raw, model) {
  object(raw, "throw");
  const thrown = { t: number(raw.t, 0, MAX_SECONDS, "throw: t") };
  if (raw.speed !== undefined && raw.speed !== 1) thrown.speed = number(raw.speed, 0.1, 3, "throw: speed");
  if (raw.up !== undefined) thrown.up = number(raw.up, 0, 1, "throw: up");
  if (raw.gravity !== undefined) thrown.gravity = number(raw.gravity, 0, 0.2, "throw: gravity");
  if (raw.scale !== undefined && raw.scale !== 1) thrown.scale = number(raw.scale, 0.1, 3, "throw: scale");
  if (raw.spin !== undefined && raw.spin !== 0) thrown.spin = number(raw.spin, 0, 90, "throw: spin");
  if (raw.impact !== undefined && raw.impact !== "none") {
    if (!IMPACTS.includes(raw.impact)) throw new CatalogError("throw: impact unbekannt");
    thrown.impact = raw.impact;
  }
  thrown.parts = parseParts(raw.parts, model);
  return thrown;
}

function parseSounds(raw) {
  if (!Array.isArray(raw) || raw.length > MAX_SOUNDS) throw new CatalogError(`sounds: höchstens ${MAX_SOUNDS}`);
  return raw.map((entry) => {
    object(entry, "sounds");
    if (!SOUNDS.includes(entry.sound)) throw new CatalogError("sounds: sound unbekannt");
    return { t: number(entry.t, 0, MAX_SECONDS, "sounds: t"), sound: entry.sound };
  });
}

/** Verwandlung: eine Figur aus Würfeln steht anstelle des Spielers, ihre Teile können Körperteilen folgen. */
function parseCostume(raw, model) {
  object(raw, "costume");
  const costume = {};
  if (raw.scale !== undefined && raw.scale !== 1) costume.scale = number(raw.scale, 0.1, 3, "costume: scale");
  if (raw.hop !== undefined && raw.hop !== 0) {
    costume.hop = number(raw.hop, 0, 8, "costume: hop");
    costume.hop_cycle = number(raw.hop_cycle ?? 0.5, 0.1, MAX_SECONDS, "costume: hop_cycle");
  }
  if (!Array.isArray(raw.parts) || raw.parts.length === 0) throw new CatalogError("costume: parts fehlt");
  const count = { parts: 0, boxes: 0, pixels: 0, ...model };
  costume.parts = raw.parts.map((rawPart) => {
    const part = parsePart(rawPart, 1, count);
    if (rawPart.follow !== undefined) {
      if (!EMOTE_PARTS.includes(rawPart.follow)) throw new CatalogError("costume: follow unbekannt");
      part.follow = rawPart.follow;
    }
    return part;
  });
  if (count.boxes === 0) throw new CatalogError("costume: mindestens ein Würfel nötig");
  if (raw.tracks !== undefined) costume.tracks = parseTracks(raw.tracks, "costume: tracks");
  return costume;
}

/** Prüft ein Emote und gibt es bereinigt zurück (unbekannte Felder fallen weg); wirft bei Fehlern. */
export function parseEmote(raw) {
  object(raw, "Emote");
  const emote = { id: parseId(raw.id), names: parseNames(raw.names) };

  if (raw.loop === true) emote.loop = true;
  else emote.duration = number(raw.duration, 0.2, MAX_SECONDS, "duration");
  if (raw.icon !== undefined) emote.icon = number(raw.icon, 0, MAX_SECONDS, "icon");
  if (raw.reward !== undefined) emote.reward = parseId(raw.reward);

  emote.tracks = parseTracks(raw.tracks, "tracks");
  if (Object.keys(emote.tracks).length === 0) throw new CatalogError("mindestens ein Körperteil nötig");

  if (raw.body !== undefined) emote.body = parseBody(raw.body);
  if (raw.waist !== undefined) emote.waist = parseWaist(raw.waist);
  // Texturen gelten für alles, was das Emote mitbringt; ohne sie fällt "texture" an den Würfeln weg wie bisher
  const textures = parseTextures(raw.textures);
  const textured = Object.keys(textures).length > 0;
  if (textured) emote.textures = textures;
  const model = textured ? { textures, noSwing: true } : {};
  if (raw.particles !== undefined) {
    const particles = parseParticles(raw.particles);
    if (particles.length > 0) emote.particles = particles;
  }
  if (raw.props !== undefined) {
    if (!Array.isArray(raw.props) || raw.props.length > MAX_PROPS) throw new CatalogError(`props: höchstens ${MAX_PROPS}`);
    if (raw.props.length > 0) emote.props = raw.props.map((prop) => parseProp(prop, model));
  }
  if (raw.throw !== undefined) emote.throw = parseThrow(raw.throw, model);
  if (raw.sounds !== undefined) {
    const sounds = parseSounds(raw.sounds);
    if (sounds.length > 0) emote.sounds = sounds;
  }
  if (raw.costume !== undefined) emote.costume = parseCostume(raw.costume, model);
  return emote;
}

/**
 * Prüft den ganzen Katalog ({"emotes":[…]}). Fehlerhafte oder doppelte Einträge werden übersprungen
 * und in `skipped` genannt, damit ein Tippfehler in einem Emote nicht alle anderen mitnimmt.
 */
export function parseCatalog(root) {
  const { items, skipped } = parseList(root, "emotes", MAX_EMOTES, parseEmote);
  return { emotes: items, skipped };
}
