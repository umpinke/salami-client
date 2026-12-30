/**
 * Bundles prüfen – wird von server.mjs eingebunden. Ein Bundle ist ein Set aus Cosmetics, das es (meist) nur
 * eine Zeit lang zu verdienen gibt: Spielzeit im Zeitraum schaltet Teil für Teil frei, abgeholt wird im Launcher
 * oder in der App, danach gehört das Teil dem Spieler für immer. Ein neues Bundle braucht kein Update:
 * Eintrag in bundles.json, dazu die Cosmetics mit "reward" in ihren Katalogen.
 *
 *   {
 *     "id": "japan",
 *     "names": { "en_us": "Japan bundle", "de_de": "Japan-Bundle" },
 *     "texts": { "en_us": "…", "de_de": "…" },     ein Satz für den Shop, en_us ist Pflicht (höchstens 160 Zeichen)
 *     "colors": ["#2a0f16", "#d8343f"],            Hintergrund und Akzent im Shop
 *     "from": "2026-12-25", "to": "2027-01-07",    Tage, an denen Spielzeit zählt (Berlin, beide einschließlich)
 *     "claimUntil": "2027-01-14",                  letzter Tag zum Abholen
 *     "always": true,                              optional: Bundle ohne Ende – "to" und "claimUntil" entfallen dann
 *     "items": [                                   Etappen, 1 bis 12, "minutes" aufsteigend (höchstens 6000)
 *       { "type": "hat", "id": "kasa_hat", "minutes": 60, "points": 25 }
 *     ],
 *     "more": [ … ]                                optional: weitere Etappen im selben Format, höchstens 52 und bis 60000 Minuten
 *   }
 *
 * Launcher bis 2.1.11 und ältere Spiele verwerfen ein Bundle mit mehr als 12 "items" oder mehr als 6000 Minuten ganz.
 * Was darüber hinausgeht, steht deshalb in "more": Die alten lesen es nicht und zeigen weiter die ersten 12, neuere
 * reihen beide Listen nach Spielzeit ein.
 *
 * type ist hat, belt, wings, buddy, emote oder cape (offizielles Cape). Welche Belohnung ein Teil freischaltet, steht nur beim Teil selbst
 * ("reward" im jeweiligen Katalog); der Server trägt sie beim Ausliefern ein. Die Spielzeit zählt der
 * App-Server: Er liest die Bundles von hier und macht aus jeder Etappe eine Quest ("quest").
 *
 * Bei "always" liefert der Server "to" und "claimUntil" als 2099-12-31 mit aus: Ältere Clients und der App-Server
 * kennen "always" nicht und sehen einfach ein sehr langes Bundle.
 */
import { CatalogError, number, object, parseId, parseList, parseNames } from "./catalog.mjs";

export const MAX_BUNDLES = 32;
const MAX_ITEMS = 12;
const MAX_MINUTES = 6000;
/** "more": zusammen mit den 12 höchstens 64 Teile, bis 1000 Stunden Spielzeit. */
const MAX_MORE = 52;
const MAX_MORE_MINUTES = 60_000;
const MAX_TEXT = 160;
const TYPES = new Set(["hat", "belt", "wings", "buddy", "emote", "cape"]);
/** Ende eines Bundles mit "always". */
const FOREVER = "2099-12-31";
const COLOR = /^#[0-9a-f]{6}$/i;
/** So lang darf eine Quest-id im Launcher höchstens sein. */
const MAX_QUEST_ID = 40;

const berlin = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Berlin", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
});

/** Mitternacht in Berlin zu Beginn des Tages "YYYY-MM-DD", `plus` Tage später (ms). */
export function berlinMidnight(day, plus = 0) {
  const [y, m, d] = day.split("-").map(Number);
  const utc = Date.UTC(y, m - 1, d + plus);
  // Berlin liegt 1 oder 2 Stunden vor UTC: der Versatz um diese Zeit, Umstellungen sind nachts um 2 bzw. 3 Uhr
  for (const hours of [2, 1]) {
    const at = utc - hours * 3_600_000;
    const parts = Object.fromEntries(berlin.formatToParts(at).map((p) => [p.type, p.value]));
    if (parts.hour === "00" && parts.minute === "00") return at;
  }
  return utc - 3_600_000;
}

function parseDay(raw, what) {
  const day = typeof raw === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw) ? new Date(`${raw}T00:00:00Z`) : null;
  if (!day || Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== raw) {
    throw new CatalogError(`${what} muss ein Tag wie 2026-12-25 sein`);
  }
  return raw;
}

function parseTexts(raw) {
  object(raw, "texts");
  const texts = {};
  for (const [lang, text] of Object.entries(raw)) {
    if (!/^[a-z]{2,3}_[a-z]{2,3}$/.test(lang)) throw new CatalogError(`texts: Sprache ${lang} ungültig`);
    if (typeof text !== "string" || !text.trim() || text.length > MAX_TEXT || /[\u0000-\u001f§]/.test(text)) {
      throw new CatalogError(`texts: Text für ${lang} ungültig`);
    }
    texts[lang] = text.trim();
  }
  if (!texts.en_us) throw new CatalogError("texts: en_us fehlt");
  return texts;
}

export const questId = (bundle, item) => `b-${bundle}-${item}`.replaceAll("_", "-");

/** Prüft ein Bundle und gibt es bereinigt zurück; wirft bei Fehlern. */
export function parseBundle(raw) {
  object(raw, "Bundle");
  const bundle = { id: parseId(raw.id), names: parseNames(raw.names), texts: parseTexts(raw.texts) };
  if (!Array.isArray(raw.colors) || raw.colors.length !== 2 || !raw.colors.every((c) => typeof c === "string" && COLOR.test(c))) {
    throw new CatalogError("colors muss zwei Farben (#rrggbb) enthalten");
  }
  bundle.colors = raw.colors.map((c) => c.toLowerCase());
  bundle.from = parseDay(raw.from, "from");
  if (raw.always !== undefined && typeof raw.always !== "boolean") throw new CatalogError("always muss true oder false sein");
  if (raw.always) {
    for (const end of ["to", "claimUntil"]) {
      if (raw[end] !== undefined && raw[end] !== FOREVER) throw new CatalogError(`${end} passt nicht zu always (weglassen oder ${FOREVER})`);
    }
    bundle.always = true;
  }
  bundle.to = parseDay(raw.always ? FOREVER : raw.to, "to");
  bundle.claimUntil = parseDay(raw.always ? FOREVER : raw.claimUntil, "claimUntil");
  if (bundle.to < bundle.from || bundle.claimUntil < bundle.to) throw new CatalogError("from, to und claimUntil müssen aufeinander folgen");
  const quests = new Set();
  const steps = (list, name, max, maxMinutes) => {
    if (!Array.isArray(list) || list.length < 1 || list.length > max) throw new CatalogError(`1 bis ${max} ${name} nötig`);
    let before = 0;
    return list.map((entry) => {
      object(entry, name);
      if (!TYPES.has(entry.type)) throw new CatalogError(`${name}: type muss hat, belt, wings, buddy, emote oder cape sein`);
      const id = parseId(entry.id);
      const minutes = Math.round(number(entry.minutes, 1, maxMinutes, "minutes"));
      if (minutes < before) throw new CatalogError(`${name}: minutes müssen aufsteigen`);
      before = minutes;
      const quest = questId(bundle.id, id);
      if (quest.length > MAX_QUEST_ID || quests.has(quest)) throw new CatalogError(`${name}: ${id} doppelt oder id zu lang`);
      quests.add(quest);
      return { type: entry.type, id, minutes, points: Math.round(number(entry.points ?? 0, 0, 1000, "points")), quest };
    });
  };
  bundle.items = steps(raw.items, "items", MAX_ITEMS, MAX_MINUTES);
  if (raw.more !== undefined) bundle.more = steps(raw.more, "more", MAX_MORE, MAX_MORE_MINUTES);
  return bundle;
}

export function parseBundleCatalog(root) {
  const { items, skipped } = parseList(root, "bundles", MAX_BUNDLES, parseBundle);
  return { bundles: items, skipped };
}

/**
 * Bundles so, wie Launcher, Spiel und App sie bekommen: mit Zeitpunkten (ISO), dazu je Teil Name und
 * Belohnung aus seinem Katalog (`find(type, id)`). Teile, die es nicht gibt oder die keine Belohnung
 * haben (jeder dürfte sie schon tragen), fehlen.
 */
export function publishBundles(bundles, find) {
  const publish = (items) => items.flatMap((item) => {
    const found = find(item.type, item.id);
    if (!found?.reward) return [];
    // Bei Capes zusätzlich die Bild-ID, damit Launcher und App das Bild zeigen können (/v1/capes/img/<cape>.png)
    return [{ ...item, reward: found.reward, names: found.names, ...(found.cape ? { cape: found.cape } : {}) }];
  });
  return bundles
    .map(({ more, ...bundle }) => {
      const rest = publish(more ?? []);
      return {
        ...bundle,
        startsAt: new Date(berlinMidnight(bundle.from)).toISOString(),
        endsAt: new Date(berlinMidnight(bundle.to, 1)).toISOString(),
        claimEndsAt: new Date(berlinMidnight(bundle.claimUntil, 1)).toISOString(),
        items: publish(bundle.items),
        ...(rest.length ? { more: rest } : {}),
      };
    })
    .filter((bundle) => bundle.items.length > 0);
}

/** Alle Etappen eines Bundles, "items" und "more", nach Spielzeit. */
export const bundleSteps = (bundle) => [...bundle.items, ...(bundle.more ?? [])].sort((a, b) => a.minutes - b.minutes);
