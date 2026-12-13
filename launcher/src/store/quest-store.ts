import { create } from "zustand";
import { getQuestBoard, type QuestBoard } from "../services/salami-quest-service";

interface QuestStore {
  board: QuestBoard | null;
  error: string | null;
  setBoard: (board: QuestBoard | null) => void;
  load: () => Promise<void>;
}

/** Neuester Aufruf gewinnt: eine alte Antwort (z. B. vom vorigen Konto) überschreibt nichts. */
let request = 0;

/** Quest-Stand für den Reiter und die Zahl abholbereiter Quests in der Navigation. */
export const useQuestStore = create<QuestStore>((set) => ({
  board: null,
  error: null,
  setBoard: (board) => {
    request += 1;
    set({ board, error: null });
  },
  load: async () => {
    const current = ++request;
    try {
      const board = await getQuestBoard();
      if (current === request) set({ board, error: null });
    } catch (error) {
      if (current === request) set({ error: String((error as { message?: string })?.message ?? error) });
    }
  },
}));

export const selectReadyQuests = (s: QuestStore) =>
  s.board?.state?.quests.filter((q) => q.done && !q.claimed).length ?? 0;
