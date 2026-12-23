"use client";

import { useLauncherTheme } from "../hooks/useLauncherTheme";
import { LAUNCHER_THEMES } from "../store/launcher-theme-store";

interface ThemeSelectorProps {
  disabled?: boolean;
}

export function ThemeSelector({ disabled }: ThemeSelectorProps) {
  const { selectedThemeId, toggleTheme } = useLauncherTheme();
  const themes = Object.values(LAUNCHER_THEMES);

  return (
    <div className="look-set-tiles">
      {themes.map((theme) => {
        const isSelected = selectedThemeId === theme.id;

        return (
          <button
            key={theme.id}
            onClick={() => {
              if (!disabled) {
                toggleTheme(theme.id);
              }
            }}
            disabled={disabled}
            data-selected={isSelected || undefined}
            aria-pressed={isSelected}
            className="look-option look-set-tile"
          >
            <span className="look-set-swatch" style={{ backgroundColor: theme.accentColor.value }} />
            {theme.name}
          </button>
        );
      })}
    </div>
  );
}
