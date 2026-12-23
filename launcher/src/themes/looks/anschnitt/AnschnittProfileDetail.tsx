import { Icon } from "@iconify/react";
import { useTranslation } from "react-i18next";
import { cn } from "../../../lib/utils";
import type { LookProfileDetailProps } from "../types";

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
  actions,
  moreMenu,
  nav,
  content,
}: LookProfileDetailProps) {
  const { t } = useTranslation();

  const iconButton = (label: string, glyph: string, onClick: () => void) => (
    <button type="button" className="schnitt-icon-btn" aria-label={label} title={label} onClick={onClick}>
      <Icon icon={glyph} />
    </button>
  );

  return (
    <div className="schnitt-profile">
      <div className="schnitt-profile-top">
        <button type="button" className="schnitt-crumb" onClick={onBack}>
          <Icon icon="solar:alt-arrow-left-linear" />
          {backLabel}
        </button>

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
                <span title={t("schnitt.profile.size")}>
                  <Icon icon="solar:database-linear" />
                  {stats.disk ?? "…"}
                </span>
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
              {iconButton(t("schnitt.profile.settings"), "solar:settings-linear", onEdit)}
              {iconButton(t("schnitt.profile.folder"), "solar:folder-open-linear", actions.onOpenFolder)}
              {iconButton(t("schnitt.profile.export"), "solar:upload-minimalistic-linear", actions.onExport)}
              {iconButton(t("schnitt.profile.duplicate"), "solar:copy-linear", actions.onDuplicate)}
              {iconButton(t("syncPacks.title"), "solar:refresh-circle-linear", actions.onSyncPacks)}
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
