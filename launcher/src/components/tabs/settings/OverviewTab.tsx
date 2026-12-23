"use client";

// Startseite des Einstellungsmenüs: alle Bereiche als Karten mit kurzer Erklärung und den
// Abschnitten darin – ein Klick springt direkt hin.
import { Icon } from "@iconify/react";
import { useTranslation } from "react-i18next";
import { useThemeStore } from "../../../store/useThemeStore";
import { SURFACE, hexAlpha } from "../../ui/design-system";

export interface OverviewArea {
  id: string;
  label: string;
  icon: string;
  children?: { id: string; label: string }[];
}

interface OverviewTabProps {
  areas: OverviewArea[];
  onOpen: (areaId: string, sectionId?: string) => void;
}

export function OverviewTab({ areas, onOpen }: OverviewTabProps) {
  const { t } = useTranslation();
  const accent = useThemeStore((s) => s.accentColor.value);

  return (
    <div className="space-y-5 pb-4">
      <div className="look-set-intro rounded-md px-4 py-3" style={{ backgroundColor: SURFACE.base, border: `1px solid ${SURFACE.line}` }}>
        <h3 className="font-minecraft text-lg text-white">{t("settings.overview.title")}</h3>
        <p className="text-sm text-white/70 mt-1 leading-relaxed">{t("settings.overview.intro")}</p>
        <p className="text-sm text-white/70 mt-2 flex items-start gap-2">
          <span
            className="inline-flex items-center justify-center w-6 h-6 rounded-full font-minecraft text-sm text-white flex-shrink-0"
            style={{ backgroundColor: accent }}
          >
            ?
          </span>
          <span className="pt-0.5">{t("settings.overview.help_hint")}</span>
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {areas.map((area) => (
          <div
            key={area.id}
            role="button"
            tabIndex={0}
            onClick={() => onOpen(area.id)}
            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onOpen(area.id)}
            className="look-set-card group text-left p-4 cursor-pointer outline-none transition-[transform,border-color,box-shadow] duration-150 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-white/40"
            style={{
              backgroundColor: SURFACE.base,
              border: `1px solid ${SURFACE.line}`,
              borderRadius: "var(--border-radius, 8px)",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.borderColor = hexAlpha(accent, 0.55);
              e.currentTarget.style.boxShadow = `0 4px 18px ${hexAlpha(accent, 0.18)}`;
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.borderColor = "";
              e.currentTarget.style.boxShadow = "";
            }}
          >
            <div className="flex items-start gap-3">
              <div
                className="w-11 h-11 rounded-md flex items-center justify-center flex-shrink-0"
                style={{ backgroundColor: hexAlpha(accent, 0.18), color: "var(--schnitt-creme)" }}
              >
                <Icon icon={area.icon} className="w-7 h-7" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="font-minecraft text-lg text-white">{area.label}</h4>
                  <Icon icon="solar:alt-arrow-right-bold" className="w-5 h-5 text-white/40 group-hover:text-white/80 transition-colors" />
                </div>
                <p className="text-sm text-white/60 mt-1 leading-relaxed">
                  {t(`settings.overview.area.${area.id}`)}
                </p>
              </div>
            </div>
            {area.children && area.children.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-3">
                {area.children.map((child) => (
                  <button
                    key={child.id}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpen(area.id, child.id);
                    }}
                    className="px-2 py-1 rounded text-xs text-white/75 hover:text-white transition-colors duration-150"
                    style={{ backgroundColor: SURFACE.raised }}
                  >
                    {child.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
