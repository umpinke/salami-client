"use client";

// Erklärungen im Einstellungsmenü: Jede Einstellung kann ein „?“ haben, das eine Erklärung
// darunter aufklappt. Oben im Menü schaltet „Alle Erklärungen zeigen“ alle auf einmal auf.
import { createContext, useContext, useId, useState, type ReactNode } from "react";
import { Icon } from "@iconify/react";
import { useTranslation } from "react-i18next";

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
      className="look-set-help-btn"
    >
      ?
    </button>
  );
}

/** Der aufgeklappte Erklärtext. */
export function HelpPanel({ id, open, children }: { id: string; open: boolean; children: ReactNode }) {
  if (!open) return null;
  return (
    <div
      id={id}
      role="note"
      className="look-set-help"
    >
      {children}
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
  return (
    <button
      type="button"
      onClick={() => setShowAll(!showAll)}
      aria-pressed={showAll}
      className="look-set-help-all schnitt-pill"
    >
      <Icon icon="solar:question-circle-linear" aria-hidden="true" />
      {showAll ? t("settings.help.all_on") : t("settings.help.all_off")}
    </button>
  );
}
