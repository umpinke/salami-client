import { create } from "zustand";
import { persist } from "zustand/middleware";
import { DEFAULT_FONT_ID, FONT_PRESETS } from "../config/fonts";

export const CUSTOM_FONT_ID = "custom";

interface FontState {
  fontId: string;
  customFamily: string;
  setFont: (id: string) => void;
  setCustomFamily: (name: string) => void;
  applyFontToDOM: () => void;
}

export const useFontStore = create<FontState>()(
  persist(
    (set, get) => ({
      fontId: DEFAULT_FONT_ID,
      customFamily: "",

      setFont: (id: string) => {
        const nextId = id === CUSTOM_FONT_ID || FONT_PRESETS[id] ? id : DEFAULT_FONT_ID;
        set({ fontId: nextId });
        get().applyFontToDOM();
      },

      setCustomFamily: (name: string) => {
        set({ customFamily: name });
        if (get().fontId === CUSTOM_FONT_ID) get().applyFontToDOM();
      },

      applyFontToDOM: () => {
        const { fontId, customFamily } = get();
        const root = document.documentElement.style;
        // Schriftgewichte/Abstände in globals.css hängen an der gewählten Schrift
        document.documentElement.dataset.font = fontId;

        const preset = FONT_PRESETS[fontId] ?? FONT_PRESETS[DEFAULT_FONT_ID];
        const custom = fontId === CUSTOM_FONT_ID && customFamily.trim();
        const text = custom ? `"${custom}", sans-serif` : preset.smallcaps;
        root.setProperty("--font-smallcaps", text);
        root.setProperty("--font-minecraft", custom ? text : preset.minecraft);
        // Der Look nimmt die gewählte Schrift aus `--schrift`; ohne sie bleibt er bei seiner eigenen (Archivo)
        if (text === FONT_PRESETS[DEFAULT_FONT_ID].smallcaps) root.removeProperty("--schrift");
        else root.setProperty("--schrift", text);
      },
    }),
    {
      name: "norisk-font-storage",
      version: 2,
      // Salami Client: einmalig von der Pixel-Schrift auf die Salami-Schrift wechseln. v2: wer die
      // Einstellung aus dem NoRisk-Launcher mitgebracht hat, stand trotz v1 noch auf „minecraft“
      // (Kapitälchen-Schrift → überall Großbuchstaben); die Looks bringen ihre Schrift selbst mit.
      migrate: (persisted, version) => {
        const state = persisted as Partial<FontState>;
        if (version < 2 && state.fontId === "minecraft") {
          return { ...state, fontId: DEFAULT_FONT_ID } as FontState;
        }
        return state as FontState;
      },
      onRehydrateStorage: () => (state) => {
        state?.applyFontToDOM();
      },
    },
  ),
);
