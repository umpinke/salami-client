import { useLauncherThemeStore } from "../../store/launcher-theme-store";
import { SALAMI_THEME_ID } from "./salami-theme";

/**
 * Ist der Salami-Modus an? Technisch ein Launcher-Theme (siehe launcher-theme-store), gewählt wird es in
 * <ThemeSelector />; alle Nebenwirkungen (CSS, Texte, Backend-Config) erledigt <SalamiModeSync />.
 */
export function useSalamiMode() {
  return { enabled: useLauncherThemeStore((s) => s.selectedThemeId) === SALAMI_THEME_ID };
}
