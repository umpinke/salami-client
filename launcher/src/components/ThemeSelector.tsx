"use client";

import { toast } from "react-hot-toast";
import { useTranslation } from "react-i18next";
import { useLauncherTheme } from "../hooks/useLauncherTheme";
import { LAUNCHER_THEMES, useLauncherThemeStore } from "../store/launcher-theme-store";
import { ACCENT_COLORS, useThemeStore } from "../store/useThemeStore";
import { MiniSlice } from "../themes/looks/anschnitt/MiniSlice";
import { SALAMI_THEME_ID } from "../themes/salami/salami-theme";

/** Übersetzte Namen; Themes ohne Eintrag heißen wie in LAUNCHER_THEMES. */
const NAME_KEYS: Record<string, string> = {
  [SALAMI_THEME_ID]: "salami.mode.title",
  christmas_theme: "salami.mode.christmas",
};

/** Genau ein Theme ist gewählt: Standard (keins, eigene Akzentfarbe), Salami-Modus oder ein anderes. */
export function ThemeSelector() {
  const { t } = useTranslation();
  const { selectedThemeId } = useLauncherTheme();
  const selectTheme = useLauncherThemeStore((s) => s.selectTheme);
  const originalAccent = useLauncherThemeStore((s) => s.originalAccentColor);
  const accent = useThemeStore((s) => s.accentColor);

  const pick = (id: string | null) => {
    if (id === selectedThemeId) return;
    if (id === SALAMI_THEME_ID) toast.success(t("salami.mode.enabled"));
    else if (selectedThemeId === SALAMI_THEME_ID) toast.success(t("salami.mode.disabled"));
    selectTheme(id);
  };

  const tile = (id: string | null, name: string, color: string) => (
    <button
      key={id ?? "standard"}
      type="button"
      onClick={() => pick(id)}
      data-selected={id === selectedThemeId || undefined}
      aria-pressed={id === selectedThemeId}
      className="look-option look-set-tile"
    >
      {id === SALAMI_THEME_ID ? <MiniSlice seed={id} /> : <span className="look-set-swatch" style={{ backgroundColor: color }} />}
      {name}
    </button>
  );

  return (
    <div>
      <div className="look-set-tiles">
        {tile(null, t("salami.mode.standard"), (selectedThemeId ? originalAccent ?? ACCENT_COLORS.salami : accent).value)}
        {Object.values(LAUNCHER_THEMES).map((theme) =>
          tile(theme.id, NAME_KEYS[theme.id] ? t(NAME_KEYS[theme.id]) : theme.name, theme.accentColor.value),
        )}
      </div>
      <p className="look-set-hint">
        {t("salami.mode.description")} {t("salami.mode.game_hint")}
      </p>
    </div>
  );
}
