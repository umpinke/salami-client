import { useTranslation } from "react-i18next";
import { WindowButtons } from "../layout/WindowButtons";

interface LogWindowTitlebarProps {
  title?: string;
}

/** Leiste des Log-Fensters: Logo, Fenstertitel, Fensterknöpfe. */
export function LogWindowTitlebar({ title }: LogWindowTitlebarProps) {
  const { t } = useTranslation();
  const displayTitle = title || t('logs.window_title');

  return (
    <header className="look-log-titlebar" data-tauri-drag-region>
      <img src="/salami-logo-64.png" alt="" />
      <h1 title={displayTitle}>{displayTitle}</h1>
      <WindowButtons />
    </header>
  );
}
