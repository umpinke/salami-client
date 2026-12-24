import { useTranslation } from "react-i18next";
import { getCurrentWindow } from "@tauri-apps/api/window";

/** Fensterknöpfe für Willkommen und Log-Fenster, gleich wie in der Leiste des Hauptfensters. */
export function WindowButtons() {
  const { t } = useTranslation();
  const run = (action: "minimize" | "toggleMaximize" | "close") => () => {
    void getCurrentWindow()[action]().catch(() => undefined);
  };
  const buttons = [
    { id: "minimize", label: t("window.minimize"), onClick: run("minimize"), glyph: <path d="M1 5.5h9" /> },
    { id: "maximize", label: t("window.maximize"), onClick: run("toggleMaximize"), glyph: <rect x="1.5" y="1.5" width="8" height="8" rx="1.5" /> },
    { id: "close", label: t("window.close"), onClick: run("close"), glyph: <path d="M1.5 1.5l8 8M9.5 1.5l-8 8" /> },
  ];
  return (
    <div className="schnitt-window">
      {buttons.map((button) => (
        <button key={button.id} type="button" onClick={button.onClick} title={button.label} aria-label={button.label} className="schnitt-bar-btn" data-window={button.id}>
          <svg viewBox="0 0 11 11" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" aria-hidden="true">
            {button.glyph}
          </svg>
        </button>
      ))}
    </div>
  );
}
