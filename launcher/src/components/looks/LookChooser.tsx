import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "@iconify/react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useThemeStore } from "../../store/useThemeStore";
import { LOOK_CHOOSER_VERSION, LOOK_IDS, type LookId } from "../../themes/looks/types";
import { LookPicker } from "./LookPicker";

/**
 * Auswahl beim ersten Start: solange noch kein Look gewählt ist – oder die Auswahl seit dem
 * letzten Bestätigen neue Looks bekommen hat (LOOK_CHOOSER_VERSION) –, liegt dieser Bildschirm
 * über allem (auch über der Anmeldung). Nichts ist vorgewählt, außer dem bisherigen Look.
 * Später lässt sich der Look in den Einstellungen wechseln.
 */
export function LookChooser() {
  const { t } = useTranslation();
  // ein gespeicherter Look, den es nicht mehr gibt, zählt als „noch nicht gewählt“
  const stored = useThemeStore((state) => state.look);
  const chosen = stored && LOOK_IDS.includes(stored) ? stored : null;
  const seen = useThemeStore((state) => state.lookChooserSeen);
  const confirmLookChoice = useThemeStore((state) => state.confirmLookChoice);
  const accent = useThemeStore((state) => state.accentColor.value);
  const [selected, setSelected] = useState<LookId | null>(chosen);

  if (chosen && seen >= LOOK_CHOOSER_VERSION) return null;
  const returning = !!chosen;

  return (
    <div
      className="fixed inset-0 z-[950] flex flex-col items-center overflow-y-auto px-10 py-8"
      style={{ backgroundColor: "#120d0b", fontFamily: '"Fredoka", sans-serif' }}
      data-tauri-drag-region
    >
      {/* Das Fenster hat keinen eigenen Rahmen – hier muss man es trotzdem verkleinern und schließen können */}
      <div className="absolute right-3 top-3 flex gap-1">
        <button
          type="button"
          aria-label="Minimize"
          onClick={() => void getCurrentWindow().minimize()}
          className="flex h-9 w-9 items-center justify-center text-white/60 transition-colors hover:bg-white/10 hover:text-white"
          style={{ borderRadius: 8 }}
        >
          <Icon icon="solar:minus-circle-linear" className="h-5 w-5" />
        </button>
        <button
          type="button"
          aria-label="Close"
          onClick={() => void getCurrentWindow().close()}
          className="flex h-9 w-9 items-center justify-center text-white/60 transition-colors hover:bg-white/10 hover:text-white"
          style={{ borderRadius: 8 }}
        >
          <Icon icon="solar:close-circle-linear" className="h-5 w-5" />
        </button>
      </div>

      <div className="my-auto w-full max-w-[1100px]">
        <h1 className="text-center text-4xl text-white" style={{ fontFamily: '"Fredoka", sans-serif', fontWeight: 600 }}>
          {t("salami.look.title")}
        </h1>
        <p className="mt-2 text-center text-base text-white/60">
          {t(returning ? "salami.look.subtitle_returning" : "salami.look.subtitle")}
        </p>

        <div className="mt-6">
          <LookPicker value={selected} onSelect={setSelected} markLabel={t("salami.look.selected")} />
        </div>

        <div className="mt-6 flex justify-center">
          <button
            type="button"
            disabled={!selected}
            onClick={() => selected && confirmLookChoice(selected, LOOK_CHOOSER_VERSION)}
            className="h-14 px-10 text-xl text-white transition-[filter,transform,opacity] duration-150 hover:brightness-110 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:brightness-100"
            style={{
              backgroundColor: accent,
              borderRadius: 12,
              boxShadow: "0 4px 0 rgba(0,0,0,0.45)",
              fontFamily: '"Fredoka", sans-serif',
              fontWeight: 600,
            }}
          >
            {selected ? t("salami.look.choose") : t("salami.look.pick_first")}
          </button>
        </div>
      </div>
    </div>
  );
}
