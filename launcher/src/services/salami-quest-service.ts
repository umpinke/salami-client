/**
 * Special Quests (z. B. die Weihnachts-Quest) und was sie freischalten. Die Quests kommen über den
 * Launcher vom Sync-Server der Salami-App (`integrations::salami_app`); ohne gekoppeltes Handy zählt
 * der Launcher die Spielzeit selbst und lädt sie erst beim Abholen hoch – nach Zustimmung.
 * Freigeschaltet wird beim Cape-Server (`GET /v1/rewards`).
 */
import { invoke } from "@tauri-apps/api/core";

export interface QuestCosmetic {
  type: "cape" | "emote" | string;
  id: string;
}

export interface SpecialQuest {
  id: string;
  /** Minuten. */
  goal: number;
  progress: number;
  done: boolean;
  claimed: boolean;
  reward: { points: number; cosmetics: QuestCosmetic[] };
  startsAt: string;
  /** Bis dahin zählt Spielzeit. */
  endsAt: string;
  /** Bis dahin kann man abholen. */
  claimUntil: string;
}

export interface QuestOverview {
  quests: SpecialQuest[];
  paired: boolean;
  /** Spielzeit (Minuten), die nur in diesem Launcher liegt. */
  localMinutes: number;
  /** Abholen lädt erst die Spielzeit hoch – vorher fragen. */
  needsUpload: boolean;
  fromServer: boolean;
}

export interface Rewards {
  rewards: string[];
  /** Cape → nötige Belohnung. */
  capes: Record<string, string>;
}

export const getSpecialQuests = () => invoke<QuestOverview>("salami_quests");

export const claimSpecialQuest = (id: string, upload: boolean) => invoke<QuestOverview>("salami_quest_claim", { id, upload });

/** Freischaltungen des aktiven Kontos; ohne Verbindung leer (alles mit Belohnung bleibt gesperrt). */
export async function getRewards(): Promise<Rewards> {
  try {
    return await invoke<Rewards>("salami_rewards");
  } catch (error) {
    console.warn("[quests] Freischaltungen nicht geladen:", error);
    return { rewards: [], capes: { winter: "xmas2026" } };
  }
}

/** Braucht das mitgelieferte Cape eine Belohnung, die fehlt? */
export const capeLocked = (rewards: Rewards | null, cape: string): boolean => {
  const needed = (rewards?.capes ?? { winter: "xmas2026" })[cape];
  return needed !== undefined && !(rewards?.rewards ?? []).includes(needed);
};

/** Braucht das Cosmetic (Emote, Hut, Gürtel, Flügel, Buddy) eine Belohnung, die fehlt? */
export const rewardLocked = (rewards: Rewards | null, reward: string | null): boolean =>
  reward !== null && !(rewards?.rewards ?? []).includes(reward);

/** Nach dem Abholen: Cape- und Emote-Seite neu laden. */
export const REWARDS_CHANGED = "salami-rewards-changed";

// ── Alle Quests (Reiter „Quests“) ────────────────────────────────────────────────

export interface Quest {
  id: string;
  kind: "daily" | "weekly" | "achievement" | "event" | "bundle" | string;
  goal: number;
  progress: number;
  done: boolean;
  claimed: boolean;
  reward: { points: number; sticker?: string; title?: string; cosmetics?: QuestCosmetic[] };
  resetsAt?: string;
  endsAt?: string;
  claimUntil?: string;
  /** Nur Bundles: zu welchem die Etappe gehört und wie ihr Teil heißt (Namen je Sprache). */
  bundle?: { id: string; names: Record<string, string>; always?: boolean };
  names?: Record<string, string>;
}

/** Ab hier gilt ein Ende als „nie“: Dauer-Bundles stehen auf dem 31.12.2099. */
const FOREVER = Date.UTC(2099, 0);

/** Etappe eines Bundles, das es immer gibt? Ein App-Server ohne `always` nennt nur das ferne Ende. */
export const isAlways = (quest: Quest): boolean => quest.bundle?.always === true || new Date(quest.endsAt ?? 0).getTime() >= FOREVER;

export interface QuestState {
  points: number;
  level: number;
  levelPoints: number;
  nextLevelPoints: number;
  title: string;
  ready: number;
  quests: Quest[];
}

export interface QuestBoard {
  available: boolean;
  /** Spielzeit darf gesendet werden: Handy gekoppelt oder Quests eingeschaltet. */
  enabled: boolean;
  /** Ohne Handy zählen Screenshot- und Clip-Quests nicht. */
  paired: boolean;
  syncOn: boolean;
  state: QuestState | null;
}

export const getQuestBoard = () => invoke<QuestBoard>("salami_quest_board");
export const enableQuests = (enabled: boolean) => invoke<QuestBoard>("salami_quest_board_enable", { enabled });
export const claimQuest = (id: string) => invoke<QuestBoard>("salami_quest_board_claim", { id });
