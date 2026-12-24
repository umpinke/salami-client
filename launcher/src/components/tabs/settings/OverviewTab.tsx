"use client";

// Startseite des Einstellungsmenüs: alle Bereiche als Zeilen mit kurzer Erklärung und Direktlinks
// auf die Abschnitte darin.
import { Icon } from "@iconify/react";
import { useTranslation } from "react-i18next";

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

  return (
    <div className="look-set-overview">
      <div className="look-set-intro">
        <h3>{t("settings.overview.title")}</h3>
        <p>{t("settings.overview.intro")}</p>
        <p className="look-set-intro-hint">{t("settings.overview.help_hint")}</p>
      </div>

      {areas.map((area) => (
        // Die ganze Zeile ist mit der Maus anklickbar; für Tastatur und Vorlesen ist der Name der Knopf.
        <div key={area.id} className="look-set-area" onClick={() => onOpen(area.id)}>
          <Icon icon={area.icon} className="look-set-area-icon" aria-hidden="true" />
          <div className="look-set-area-text">
            <h4>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpen(area.id);
                }}
              >
                {area.label}
              </button>
            </h4>
            <p>{t(`settings.overview.area.${area.id}`)}</p>
          </div>
          <div className="look-set-area-links">
            {area.children?.map((child) => (
              <button
                key={child.id}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpen(area.id, child.id);
                }}
              >
                {child.label}
              </button>
            ))}
          </div>
          <Icon icon="solar:alt-arrow-right-linear" className="look-set-area-go" aria-hidden="true" />
        </div>
      ))}
    </div>
  );
}
