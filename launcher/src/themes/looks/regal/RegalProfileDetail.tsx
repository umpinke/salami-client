import { Icon } from "@iconify/react";
import { useTranslation } from "react-i18next";
import { cn } from "../../../lib/utils";
import type { LookProfileDetailProps } from "../types";

/**
 * Profilseite des Looks „Regal“ (Aufbau einer Instanz-Seite): Kopf mit großem Bild, Name, Etiketten
 * und Kennzahlen, rechts Spielen + runde Symbol-Knöpfe; darunter Reiter als Pillen-Leiste und der
 * Inhalt des Reiters (Mods als Tabelle in einer gehobenen Fläche).
 */
export function RegalProfileDetail({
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
    <button type="button" className="regal-icon-btn" aria-label={label} title={label} onClick={onClick}>
      <Icon icon={glyph} />
    </button>
  );

  return (
    <div className="regal-profile">
      <div className="regal-profile-top">
        <button type="button" className="regal-crumb" onClick={onBack}>
          <Icon icon="solar:alt-arrow-left-linear" />
          {backLabel}
        </button>

        <header className="regal-profile-head">
          <div className="regal-profile-icon">{icon}</div>
          <div className="regal-profile-title">
            <h1 dangerouslySetInnerHTML={{ __html: nameHtml }} />
            <div className="regal-profile-chips">{chips}</div>
            <div className="regal-profile-stats">
              <span title={t("regal.profile.last_played")}>
                <Icon icon="solar:calendar-linear" />
                {stats.lastPlayed}
              </span>
              {stats.hasPlaytime && (
                <span title={t("regal.profile.playtime")}>
                  <Icon icon="solar:clock-circle-linear" />
                  {stats.playtime}
                </span>
              )}
              <span title={t("regal.profile.size")}>
                <Icon icon="solar:database-linear" />
                {stats.disk ?? "…"}
              </span>
            </div>
          </div>

          <div className="regal-profile-actions">
            <button
              type="button"
              className={cn("regal-btn regal-btn--lg", launch.isLaunching ? "regal-btn--danger" : "regal-btn--accent")}
              onClick={launch.onLaunch}
              title={launch.isLaunching ? launch.statusMessage ?? undefined : undefined}
            >
              {launch.isLaunching ? (
                <Icon icon="svg-spinners:ring-resize" />
              ) : (
                <Icon icon="solar:play-bold" />
              )}
              {launch.isLaunching ? t("profiles.stop") : t("profiles.play")}
            </button>
            {iconButton(t("regal.profile.settings"), "solar:settings-linear", onEdit)}
            {iconButton(t("regal.profile.folder"), "solar:folder-open-linear", actions.onOpenFolder)}
            {iconButton(t("regal.profile.export"), "solar:upload-minimalistic-linear", actions.onExport)}
            {iconButton(t("regal.profile.duplicate"), "solar:copy-linear", actions.onDuplicate)}
            {iconButton(t("syncPacks.title"), "solar:refresh-circle-linear", actions.onSyncPacks)}
            <div className="regal-profile-more">{moreMenu}</div>
          </div>
        </header>

        {launch.isLaunching && launch.statusMessage && (
          <div className="regal-profile-status">
            <Icon icon="svg-spinners:ring-resize" />
            <span>{launch.statusMessage}</span>
          </div>
        )}

        <nav className="regal-tabs" role="tablist">
          {nav.items.map((item, index) => {
            const active = item.key === nav.active;
            const groupStart = index > 0 && nav.items[index - 1].group !== item.group;
            return (
              <button
                key={item.key}
                type="button"
                role="tab"
                aria-selected={active}
                className={cn("regal-tab", active && "is-active", groupStart && "regal-tab--group")}
                onClick={() => nav.onChange(item.key)}
              >
                {item.label}
                {typeof item.count === "number" && item.count > 0 && <span className="regal-tab-count">{item.count}</span>}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="regal-profile-content">{content}</div>
    </div>
  );
}
