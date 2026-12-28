/**
 * Bundles: Sets aus Cosmetics, die man sich erspielt – die meisten nur eine Zeit lang, manche immer (`always`). Welche es gibt, steht auf dem
 * Cape-Server (server/capes/bundles.json, Format in bundles.mjs). Die Spielzeit zählt der Server der Salami-App:
 * Jede Etappe ist dort eine Quest (`quest`), abgeholt wird sie mit `claimQuest`.
 */
import { invoke } from "@tauri-apps/api/core";

export type BundleItemType = "hat" | "belt" | "wings" | "buddy" | "emote" | "cape";

export interface BundleItem {
  type: BundleItemType;
  id: string;
  names: Record<string, string>;
  /** So viele Minuten Spielzeit im Zeitraum braucht die Etappe. */
  minutes: number;
  points: number;
  quest: string;
  reward: string;
  /** Nur bei Capes: Bild-ID (64 Hex) für das Bild vom Cape-Server. */
  cape?: string;
}

export interface Bundle {
  id: string;
  names: Record<string, string>;
  texts: Record<string, string>;
  /** Hintergrund und Akzent (#rrggbb). */
  colors: [string, string];
  /** Zeitpunkte in ms: ab `startsAt` zählt Spielzeit, bis `endsAt`; abholen geht bis `claimEndsAt`. */
  startsAt: number;
  endsAt: number;
  claimEndsAt: number;
  /** Bleibt für immer; die Endzeiten stehen dann nur zum Schein weit in der Zukunft. */
  always: boolean;
  /** Etappen, die kürzeste zuerst. */
  items: BundleItem[];
}

/** `soon` kommt noch · `running` Spielzeit zählt (Dauer-Bundles immer) · `claim` nur noch abholen · `over` vorbei. */
export type BundlePhase = "soon" | "running" | "claim" | "over";

export function bundlePhase(bundle: Bundle, now = Date.now()): BundlePhase {
  if (bundle.always) return "running";
  if (now < bundle.startsAt) return "soon";
  if (now < bundle.endsAt) return "running";
  return now < bundle.claimEndsAt ? "claim" : "over";
}

/** Reihenfolge im Shop: was gerade läuft, was man noch abholen kann, die Dauer-Bundles, dann was kommt. */
export function bundleOrder(bundles: Bundle[], now = Date.now()): Bundle[] {
  const rank = (bundle: Bundle) => (bundle.always ? 2 : { running: 0, claim: 1, soon: 3, over: 4 }[bundlePhase(bundle, now)]);
  return [...bundles].sort((a, b) => rank(a) - rank(b) || a.startsAt - b.startsAt);
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const ID = /^[a-z0-9_]{1,24}$/;
const TYPES: readonly string[] = ["hat", "belt", "wings", "buddy", "emote", "cape"];

function texts(value: unknown): Record<string, string> | null {
  if (!isObject(value) || typeof value.en_us !== "string") return null;
  return Object.fromEntries(Object.entries(value).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
}

function parseItem(json: unknown): BundleItem | null {
  if (!isObject(json)) return null;
  const { type, id, minutes, points, quest, reward } = json;
  const names = texts(json.names);
  if (typeof type !== "string" || !TYPES.includes(type) || typeof id !== "string" || !ID.test(id) || !names) return null;
  if (typeof reward !== "string" || !ID.test(reward) || typeof quest !== "string" || !/^[a-z0-9-]{1,40}$/.test(quest)) return null;
  if (typeof minutes !== "number" || !(minutes > 0)) return null;
  const cape = typeof json.cape === "string" && /^[0-9a-f]{64}$/.test(json.cape) ? json.cape : undefined;
  if (type === "cape" && !cape) return null;
  return { type: type as BundleItemType, id, names, minutes, points: typeof points === "number" ? points : 0, quest, reward, ...(cape ? { cape } : {}) };
}

function parseBundle(json: unknown): Bundle | null {
  if (!isObject(json) || typeof json.id !== "string" || !ID.test(json.id)) return null;
  const names = texts(json.names);
  const lines = texts(json.texts);
  const [startsAt, endsAt, claimEndsAt] = [json.startsAt, json.endsAt, json.claimEndsAt].map((at) => (typeof at === "string" ? Date.parse(at) : NaN));
  const colors = Array.isArray(json.colors) ? json.colors.filter((c): c is string => typeof c === "string" && /^#[0-9a-f]{6}$/.test(c)) : [];
  const items = Array.isArray(json.items) ? json.items.map(parseItem).filter((item) => item !== null) : [];
  if (!names || !lines || colors.length !== 2 || !(startsAt < endsAt && endsAt <= claimEndsAt) || items.length === 0) return null;
  return { id: json.id, names, texts: lines, colors: [colors[0], colors[1]], startsAt, endsAt, claimEndsAt, always: json.always === true, items };
}

/** Alle Bundles, das früheste zuerst; wirft ohne Verbindung (im Launcher steckt keine Liste, sie wäre schnell veraltet). */
export async function getBundles(): Promise<Bundle[]> {
  const root = await invoke<unknown>("salami_cosmetics_catalog", { kind: "bundles" });
  const list = isObject(root) && Array.isArray(root.bundles) ? root.bundles : [];
  return list
    .map(parseBundle)
    .filter((bundle) => bundle !== null)
    .sort((a, b) => a.startsAt - b.startsAt);
}
