"use client";

import { useState, useRef, useEffect } from "react";
import { Icon } from "@iconify/react";
import { useTranslation } from "react-i18next";

export interface VersionFilterOption {
  value: string;
  count: number;
}

interface MultiVersionFilterProps {
  options: VersionFilterOption[];
  /** Currently selected version values. Empty = no filter (all shown). */
  selected: string[];
  onToggle: (value: string) => void;
  onClear: () => void;
}

export function MultiVersionFilter({
  options,
  selected,
  onToggle,
  onClear,
}: MultiVersionFilterProps) {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const isActive = selected.length > 0;

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  return (
    <div className="relative w-auto" ref={ref}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className={`look-btn look-btn--ghost h-8 ${isActive ? "px-2.5" : "look-btn--icon w-8"}`}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-label={t("profiles.filter.title")}
        title={isActive ? selected.join(", ") : t("profiles.filter.title")}
      >
        <Icon icon="solar:gamepad-linear" className="h-4 w-4" />
        {isActive && <span className="schnitt-count">{selected.length}</span>}
      </button>

      {isOpen && (
        <div className="look-menu absolute left-0 top-full z-50 mt-2 w-56 overflow-hidden">
          <div className="look-menu-head">
            <span>{t("profiles.filter.versions")}</span>
            {isActive && (
              <button type="button" onClick={onClear}>
                {t("profiles.filter.clear")}
              </button>
            )}
          </div>
          <div className="max-h-72 overflow-y-auto no-scrollbar">
            {options.length === 0 && (
              <div className="px-3 py-2 text-[13px] text-white/50">{t("profiles.filter.noVersions")}</div>
            )}
            {options.map((option) => {
              const checked = selected.includes(option.value);
              return (
                <button
                  key={option.value}
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={checked}
                  onClick={() => onToggle(option.value)}
                  className="look-menu-item"
                >
                  <span className="schnitt-check" data-size="sm" aria-checked={checked}>
                    {checked && <Icon icon="mingcute:check-line" />}
                  </span>
                  <span className="flex-1">{option.value}</span>
                  <span className="text-[13px] text-white/50">{option.count}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
