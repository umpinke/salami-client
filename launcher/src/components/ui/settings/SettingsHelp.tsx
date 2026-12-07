"use client";

// Erklärungen im Einstellungsmenü: Jede Einstellung kann ein „?“ haben, das eine Erklärung
// darunter aufklappt. Oben im Menü schaltet „Alle Erklärungen zeigen“ alle auf einmal auf.
import { createContext, useContext, useId, useState, type ReactNode } from "react";
import { Icon } from "@iconify/react";
import { useTranslation } from "react-i18next";
import { cn } from "../../../lib/utils";
import { useThemeStore } from "../../../store/useThemeStore";
import { SURFACE, hexAlpha } from "../design-system";

interface HelpState {
  showAll: boolean;
  setShowAll: (on: boolean) => void;
}

const HelpContext = createContext<HelpState>({ showAll: false, setShowAll: () => {} });

const STORAGE_KEY = "salami-settings-show-all-help";

export function SettingsHelpProvider({ children }: { children: ReactNode }) {
  const [showAll, setShowAllState] = useState(() => {
    try {
      return localStorage.getItem(STORAGE_KEY) === "1";
    } catch {
      return false;
    }
  });
  const setShowAll = (on: boolean) => {
    setShowAllState(on);
    try {
      localStorage.setItem(STORAGE_KEY, on ? "1" : "0");
    } catch {
      /* egal */
    }
  };
  return <HelpContext.Provider value={{ showAll, setShowAll }}>{children}</HelpContext.Provider>;
}

export function useSettingsHelp() {
  return useContext(HelpContext);
}

/** Aufklapp-Zustand einer Erklärung; folgt „Alle Erklärungen zeigen“, bis man selbst klickt. */
export function useHelpToggle() {
  const { showAll } = useSettingsHelp();
  const [own, setOwn] = useState<boolean | null>(null);
  const open = own ?? showAll;
  return { open, toggle: () => setOwn(!open) };
}

/** Das runde „?“. */
export function HelpButton({
  open,
  onClick,
  controls,
}: {
  open: boolean;
  onClick: () => void;
  controls: string;
}) {
  const { t } = useTranslation();
  const accent = useThemeStore((s) => s.accentColor.value);
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      aria-expanded={open}
      aria-controls={controls}
      title={open ? t("settings.help.hide") : t("settings.help.show")}
      className={cn(
        "look-set-help-btn inline-flex items-center justify-center w-6 h-6 rounded-full flex-shrink-0",
        "font-minecraft text-sm leading-none transition-[background-color,color,border-color] duration-150",
        "border outline-none focus-visible:ring-2 focus-visible:ring-white/40",
      )}
      style={
        open
          ? { backgroundColor: accent, borderColor: accent, color: "#fff" }
          : { backgroundColor: SURFACE.base, borderColor: SURFACE.lineStrong, color: "rgba(255,255,255,0.7)" }
      }
    >
      ?
    </button>
  );
}

/** Der aufgeklappte Erklärtext. */
export function HelpPanel({ id, open, children }: { id: string; open: boolean; children: ReactNode }) {
  const accent = useThemeStore((s) => s.accentColor.value);
  if (!open) return null;
  return (
    <div
      id={id}
      role="note"
      className="look-set-help mt-2 mb-1 flex gap-3 rounded-md px-3 py-2.5 text-sm leading-relaxed text-white/85"
      style={{ backgroundColor: hexAlpha(accent, 0.12), borderLeft: `3px solid ${accent}` }}
    >
      <Icon icon="solar:lightbulb-bold" className="w-5 h-5 flex-shrink-0 mt-0.5" style={{ color: accent }} />
      <div className="min-w-0 space-y-1.5">{children}</div>
    </div>
  );
}

/** „?“ und Text zusammen, für Stellen ohne `SettingRow`. */
export function useHelp() {
  const id = useId();
  const state = useHelpToggle();
  return { id, ...state };
}

/** Schalter „Alle Erklärungen zeigen“ für den Kopf des Menüs. */
export function ShowAllHelpToggle() {
  const { t } = useTranslation();
  const { showAll, setShowAll } = useSettingsHelp();
  const accent = useThemeStore((s) => s.accentColor.value);
  return (
    <button
      type="button"
      onClick={() => setShowAll(!showAll)}
      aria-pressed={showAll}
      className="look-set-help-all inline-flex items-center gap-2 px-3 py-1.5 rounded-md border font-minecraft text-sm transition-colors duration-150"
      style={
        showAll
          ? { backgroundColor: hexAlpha(accent, 0.2), borderColor: accent, color: "#fff" }
          : { backgroundColor: SURFACE.base, borderColor: SURFACE.line, color: "rgba(255,255,255,0.7)" }
      }
    >
      <span
        className="inline-flex items-center justify-center w-5 h-5 rounded-full text-xs"
        style={{ backgroundColor: showAll ? accent : SURFACE.raised }}
      >
        ?
      </span>
      {showAll ? t("settings.help.all_on") : t("settings.help.all_off")}
    </button>
  );
}
