"use client";

import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { invoke } from "@tauri-apps/api/core";
import { Icon } from "@iconify/react";
import { FONT_PRESETS } from "../config/fonts";
import { CUSTOM_FONT_ID, useFontStore } from "../store/font-store";
import { Combobox } from "./ui/Combobox";

interface FontSelectorProps {
  disabled?: boolean;
}

const COMMON_FONTS = [
  "Arial", "Calibri", "Cambria", "Candara", "Comic Sans MS", "Consolas",
  "Constantia", "Corbel", "Courier New", "Georgia", "Impact", "Lucida Console",
  "Palatino Linotype", "Segoe UI", "Tahoma", "Times New Roman", "Trebuchet MS",
  "Verdana", "Inter", "Roboto", "Open Sans", "monospace", "serif", "sans-serif",
];

export function FontSelector({ disabled }: FontSelectorProps) {
  const { t } = useTranslation();
  const { fontId, setFont, customFamily, setCustomFamily } = useFontStore();
  const presets = Object.values(FONT_PRESETS);
  const isCustom = fontId === CUSTOM_FONT_ID;

  const [fonts, setFonts] = useState<string[]>(COMMON_FONTS);

  useEffect(() => {
    if (!isCustom) return;
    invoke<string[]>("list_system_fonts")
      .then((list) => {
        if (Array.isArray(list) && list.length) setFonts(list);
      })
      .catch((err) => console.warn("[FontSelector] list_system_fonts failed:", err));
  }, [isCustom]);

  return (
    <div className="flex flex-col gap-3">
      <div className="look-set-tiles">
        {presets.map((preset) => {
          const isSelected = fontId === preset.id;
          return (
            <button
              key={preset.id}
              onClick={() => {
                if (!disabled) setFont(preset.id);
              }}
              disabled={disabled}
              data-selected={isSelected || undefined}
              aria-pressed={isSelected}
              className="look-option look-set-tile"
              style={{ fontFamily: preset.preview }}
            >
              <span className="look-set-aa">Aa</span>
              {preset.name}
            </button>
          );
        })}

        <button
          onClick={() => {
            if (!disabled) setFont(CUSTOM_FONT_ID);
          }}
          disabled={disabled}
          data-selected={isCustom || undefined}
          aria-pressed={isCustom}
          className="look-option look-set-tile"
          style={customFamily ? { fontFamily: `"${customFamily}", sans-serif` } : undefined}
        >
          <Icon icon="solar:pen-linear" />
          {customFamily?.trim() ? customFamily : t("settings.font.custom")}
        </button>
      </div>

      {isCustom && (
        <div className="flex flex-col gap-1.5 max-w-md">
          <Combobox
            value={customFamily}
            onChange={setCustomFamily}
            options={fonts}
            disabled={disabled}
            allowClear
            placeholder={t("settings.font.placeholder")}
            inputStyle={customFamily ? { fontFamily: `"${customFamily}", sans-serif` } : undefined}
            optionStyle={(f) => ({ fontFamily: `"${f}", sans-serif` })}
          />
          <span className="look-set-hint">{t("settings.font.available", { count: fonts.length })}</span>
        </div>
      )}
    </div>
  );
}
