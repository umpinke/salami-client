import { invoke } from "@tauri-apps/api/core";
import { create } from "zustand";
import { getLauncherConfig } from "../../services/launcher-config-service";

/** Die Minecraft-Version, die Horizon nachbaut (wie `rust_beta::MC_VERSION` im Backend). */
export const RUST_BETA_MC_VERSION = "26.3";

/** Horizon und unser Fork (Credits und Quellcode). */
export const HORIZON_URL = "https://playhorizon.dev";
export const SALAMI_RUST_URL = "https://github.com/leoluvus/salami-rust";

export interface RustBetaStatus {
  supported: boolean;
  installed: string | null;
  busy: boolean;
  running: boolean;
}

export interface RustBetaProgress {
  message: string;
  fraction: number | null;
}

export const RustBetaService = {
  status: () => invoke<RustBetaStatus>("rust_beta_status"),
  play: () => invoke<void>("rust_beta_play"),
  openFolder: () => invoke<void>("rust_beta_open_folder"),
};

/** Ob Rust Beta eingeschaltet ist – die Startseite liest das, die Einstellungen setzen es mit. */
export const useRustBetaStore = create<{
  enabled: boolean;
  loaded: boolean;
  setEnabled: (enabled: boolean) => void;
  load: () => Promise<void>;
}>((set) => ({
  enabled: false,
  loaded: false,
  setEnabled: (enabled) => set({ enabled, loaded: true }),
  load: async () => {
    try {
      const config = await getLauncherConfig();
      set({ enabled: config.rust_beta ?? false, loaded: true });
    } catch {
      set({ loaded: true });
    }
  },
}));

export { errorText } from "../../utils/error-text";
