import { create } from "zustand";
import { getBundles, type Bundle, type BundleItem } from "../services/salami-bundle-service";
import { REWARDS_CHANGED, getRewards, type Rewards } from "../services/salami-quest-service";

interface ShopStore {
  /** `null`, solange noch nie geladen; ohne Verbindung leer. */
  bundles: Bundle[] | null;
  offline: boolean;
  rewards: Rewards | null;
  load: () => Promise<void>;
}

/** Neuester Aufruf gewinnt (z. B. nach einem Kontowechsel). */
let request = 0;

/** Bundles und Freischaltungen des Kontos: alle Bereiche des Shops fragen dasselbe. */
export const useShopStore = create<ShopStore>((set, get) => ({
  bundles: null,
  offline: false,
  rewards: null,
  load: async () => {
    const current = ++request;
    const [bundles, rewards] = await Promise.all([
      getBundles().catch((error: unknown) => {
        console.warn("[shop] Bundles nicht geladen:", error);
        return null;
      }),
      getRewards(),
    ]);
    if (current === request) set({ bundles: bundles ?? get().bundles ?? [], offline: bundles === null, rewards });
  },
}));

window.addEventListener(REWARDS_CHANGED, () => void useShopStore.getState().load());

/** Bundle und Etappe, in der es die Belohnung gibt. */
export function bundleOf(bundles: Bundle[] | null, reward: string | null): { bundle: Bundle; item: BundleItem } | null {
  if (!reward) return null;
  for (const bundle of bundles ?? []) {
    const item = bundle.items.find((entry) => entry.reward === reward);
    if (item) return { bundle, item };
  }
  return null;
}
