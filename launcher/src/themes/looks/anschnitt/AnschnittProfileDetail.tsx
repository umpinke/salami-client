import { Icon } from "@iconify/react";
import { useTranslation } from "react-i18next";
import { cn } from "../../../lib/utils";
import type { LookProfileDetailProps } from "../types";
import { BackButton } from "./BackButton";

/**
 * Profilseite: das Band trägt Bild, Name, Eigenschaften und Aktionen, darunter die Reiter und ihr Inhalt.
 */
export function AnschnittProfileDetail({
  profile,
  nameHtml,
  backLabel,
  onBack,
  icon,
  chips,
  launch,
  onEdit,
  stats,
  onOpenFolder,
  moreMenu,
  nav,
  content,
}: LookProfileDetailProps) {
  const { t } = useTranslation();

  return (
    <div className="schnitt-profile">
      <div className="schnitt-profile-top">
        <BackButton label={backLabel} onClick={onBack} />

        <header className="schnitt-profile-head">
          <div className="schnitt-profile-icon">{icon}</div>
          <div className="schnitt-profile-title">
            <h1 title={profile.name} dangerouslySetInnerHTML={{ __html: nameHtml }} />
            <div className="schnitt-profile-facts">
              <div className="schnitt-profile-chips">{chips}</div>
              <div className="schnitt-profile-stats">
                <span title={t("schnitt.profile.last_played")}>
                  <Icon icon="solar:calendar-linear" />
                  {stats.lastPlayed}
                </span>
                {stats.hasPlaytime && (
                  <span title={t("schnitt.profile.playtime")}>
                    <Icon icon="solar:clock-circle-linear" />
                    {stats.playtime}
                  </span>
                )}
                {stats.disk !== null && (
                  <span title={t("schnitt.profile.size")}>
                    <Icon icon="solar:database-linear" />
                    {stats.disk ?? t("schnitt.profile.size_wait")}
                  </span>
                )}
              </div>
            </div>
            <div className="schnitt-profile-actions">
              <button
                type="button"
                className={cn("schnitt-pill", "schnitt-pill--lg", launch.isLaunching && "schnitt-profil-stopp")}
                onClick={launch.onLaunch}
                title={launch.isLaunching ? launch.statusMessage ?? undefined : undefined}
              >
                {launch.isLaunching && <Icon icon="solar:stop-bold" />}
                {launch.isLaunching ? t("profiles.stop") : t("profiles.play")}
              </button>
              {/* Teilen, Exportieren, Duplizieren und Sync Packs stehen im Menü */}
              <button type="button" className="schnitt-pill" title={t("schnitt.profile.settings")} onClick={onEdit}>
                <Icon icon="solar:settings-linear" />
                {t("schnitt.profile.settings_short")}
              </button>
              <button type="button" className="schnitt-pill" title={t("schnitt.profile.folder")} onClick={onOpenFolder}>
                <Icon icon="solar:folder-open-linear" />
                {t("schnitt.profile.folder_short")}
              </button>
              {moreMenu}
              {launch.isLaunching && launch.statusMessage && (
                <span className="schnitt-profile-status" role="status" title={launch.statusMessage}>
                  {launch.statusMessage}
                </span>
              )}
            </div>
          </div>
        </header>
      </div>

      <div className="schnitt-profile-content">
        <nav className="schnitt-tabs" role="tablist">
          {nav.items.map((item, index) => {
            const active = item.key === nav.active;
            const groupStart = index > 0 && nav.items[index - 1].group !== item.group;
            return (
              <button
                key={item.key}
                type="button"
                role="tab"
                aria-selected={active}
                className={cn("schnitt-tab", active && "is-active", groupStart && "schnitt-tab--group")}
                onClick={() => nav.onChange(item.key)}
              >
                {item.label}
                {typeof item.count === "number" && item.count > 0 && <span className="schnitt-tab-count">{item.count}</span>}
              </button>
            );
          })}
        </nav>
        <div className="schnitt-profile-pane">{content}</div>
      </div>
    </div>
  );
}
