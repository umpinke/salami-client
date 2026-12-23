import { useRef } from "react";
import { Icon } from "@iconify/react";
import { useTranslation } from "react-i18next";
import type { ContentTileProps } from "../../../components/profiles/v3/tabs/local-content/ContentTile";
import { CheckboxV2 } from "../../../components/ui/CheckboxV2";
import { Tooltip } from "../../../components/ui/Tooltip";
import {
  ThemedDropdown,
  ThemedDropdownDivider,
  ThemedDropdownItem,
} from "../../../components/profiles/v3/shared/ThemedDropdown";
import { VersionSelectDropdown } from "../../../components/profiles/v3/shared/VersionSelectDropdown";

/**
 * Eine Tabellenzeile der Inhaltsliste: Auswahl, Bild + Name (darunter die Quelle), Version + Dateiname,
 * rechts Update, Schalter an/aus und das Menü. Ausgeschaltete Einträge sind blass und durchgestrichen.
 */
export function AnschnittContentItem({
  item,
  displayName,
  iconUrl,
  platformLabel,
  busy,
  onToggle,
  onDelete,
  onOpenFolder,
  onNameClick,
  menuOpen,
  onMenuToggle,
  selectMode,
  isSelected,
  onToggleSelection,
  onToggleUpdateChecks,
  onQuickUpdate,
  quickUpdateDisabled,
  quickUpdateTooltip,
  isQuickUpdating,
  versionDropdownOpen,
  availableVersions,
  isLoadingVersions,
  versionError,
  onVersionClick,
  onSwitchVersion,
  isSwitchingVersion,
}: ContentTileProps) {
  const { t } = useTranslation();
  const versionButtonRef = useRef<HTMLButtonElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const enabled = !item.is_disabled;
  // Wie in einer Bibliothek: der Projektname vorn, die Datei steht in der Versions-Spalte. `displayName` ist der
  // Projektname, sobald Modrinth oder CurseForge geantwortet hat, bis dahin der Dateiname. `info.name` ist oft nur
  // der Name der Version („v21.0.0 for 26.3“) und hilft deshalb nur ohne Ziffern weiter.
  const infoName = item.modrinth_info?.name || item.curseforge_info?.name;
  const title = displayName === item.filename && infoName && !/\d/.test(infoName) ? infoName : displayName;
  const versionText =
    item.modrinth_info?.version_number ||
    item.curseforge_info?.version_number ||
    item.fallback_version ||
    "";
  const isSwitchable = !!(item.modrinth_info?.project_id || item.curseforge_info?.project_id);
  const currentVersionId =
    (item.modrinth_info as { version_id?: string; id?: string } | undefined)?.version_id ||
    (item.modrinth_info as { id?: string } | undefined)?.id ||
    (item.curseforge_info as { file_id?: string } | undefined)?.file_id ||
    null;

  return (
    <div
      className="schnitt-row"
      data-off={!enabled || undefined}
      data-selected={isSelected || undefined}
      data-select-mode={selectMode || undefined}
    >
      <span className="schnitt-row-check">
        <CheckboxV2
          size="sm"
          checked={isSelected}
          onChange={() => onToggleSelection()}
          tooltip={isSelected ? t("profiles.v3.tile.deselect") : t("profiles.v3.tile.select")}
        />
      </span>

      <div className="schnitt-row-main">
        <span className="schnitt-row-icon">
          {iconUrl ? <img src={iconUrl} alt="" loading="lazy" /> : <Icon icon="solar:box-minimalistic-linear" />}
        </span>
        <div className="schnitt-row-name">
          {onNameClick ? (
            <button type="button" className="schnitt-row-title" title={title} onClick={onNameClick}>
              {title}
            </button>
          ) : (
            <span className="schnitt-row-title" title={title}>
              {title}
            </span>
          )}
          <span className="schnitt-row-sub">
            {platformLabel}
            {item.updates_enabled === false && (
              <Tooltip content={t("profiles.v3.tile.updateChecksPaused")}>
                <Icon icon="solar:volume-cross-linear" className="schnitt-row-mark" />
              </Tooltip>
            )}
            {item.modpack_origin && (
              <Tooltip content={t("profiles.v3.tile.fromModpackTooltip", { source: item.modpack_origin.split(":")[0] })}>
                <Icon icon="solar:box-linear" className="schnitt-row-mark" />
              </Tooltip>
            )}
          </span>
        </div>
      </div>

      <div className="schnitt-row-version">
        <button
          ref={versionButtonRef}
          type="button"
          className="schnitt-row-version-btn"
          disabled={!isSwitchable || isSwitchingVersion}
          title={versionText}
          onClick={(e) => {
            e.stopPropagation();
            if (isSwitchable && !isSwitchingVersion) onVersionClick();
          }}
        >
          <span>{isSwitchingVersion ? t("profiles.v3.tile.switching") : versionText || "—"}</span>
          {isSwitchable && !isSwitchingVersion && <Icon icon="solar:alt-arrow-down-linear" />}
        </button>
        {/* bei eigenen Dateien ist der Titel schon der Dateiname */}
        {title !== item.filename && versionText !== item.filename && (
          <span className="schnitt-row-file" title={item.filename}>
            {item.filename}
          </span>
        )}
        <VersionSelectDropdown
          open={versionDropdownOpen}
          onClose={() => onVersionClick()}
          triggerRef={versionButtonRef}
          versions={availableVersions}
          loading={isLoadingVersions}
          error={versionError}
          currentVersionId={currentVersionId}
          onSelect={onSwitchVersion}
        />
      </div>

      <div className="schnitt-row-actions">
        {onQuickUpdate && (
          <Tooltip content={isQuickUpdating ? t("profiles.v3.tile.updating") : (quickUpdateTooltip ?? t("profiles.v3.tile.updateToLatest"))}>
            <button
              type="button"
              className="schnitt-row-update"
              aria-label={t("profiles.v3.tile.updateToLatest")}
              disabled={quickUpdateDisabled || isQuickUpdating}
              onClick={(e) => {
                e.stopPropagation();
                if (!quickUpdateDisabled && !isQuickUpdating) onQuickUpdate();
              }}
            >
              <Icon icon={isQuickUpdating ? "solar:refresh-linear" : "solar:download-minimalistic-linear"} className={isQuickUpdating ? "animate-spin" : undefined} />
            </button>
          </Tooltip>
        )}

        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label={enabled ? t("schnitt.item.disable") : t("schnitt.item.enable")}
          title={enabled ? t("schnitt.item.disable") : t("schnitt.item.enable")}
          className="schnitt-toggle"
          data-busy={busy || undefined}
          disabled={busy}
          onClick={onToggle}
        >
          <span className="schnitt-toggle-knob" />
        </button>

        <button
          ref={menuButtonRef}
          type="button"
          className="schnitt-row-menu"
          aria-label={t("profiles.moreOptions")}
          onClick={(e) => {
            e.stopPropagation();
            onMenuToggle(!menuOpen);
          }}
        >
          <Icon icon="solar:menu-dots-bold" />
        </button>
        <ThemedDropdown open={menuOpen} onClose={() => onMenuToggle(false)} width="w-52" triggerRef={menuButtonRef}>
          <ThemedDropdownItem
            icon="solar:folder-linear"
            onClick={() => {
              onOpenFolder();
              onMenuToggle(false);
            }}
          >
            {t("profiles.v3.tile.openFolder")}
          </ThemedDropdownItem>
          {onToggleUpdateChecks && (
            <>
              <ThemedDropdownDivider />
              <ThemedDropdownItem
                icon={(item.updates_enabled ?? true) ? "solar:volume-cross-linear" : "solar:volume-loud-linear"}
                onClick={() => {
                  onToggleUpdateChecks();
                  onMenuToggle(false);
                }}
              >
                {(item.updates_enabled ?? true) ? t("profiles.v3.tile.pauseUpdates") : t("profiles.v3.tile.resumeUpdates")}
              </ThemedDropdownItem>
            </>
          )}
          {!item.norisk_info && (
            <>
              <ThemedDropdownDivider />
              <ThemedDropdownItem
                icon="solar:trash-bin-trash-linear"
                tone="danger"
                onClick={() => {
                  onDelete();
                  onMenuToggle(false);
                }}
              >
                {t("profiles.v3.tile.delete")}
              </ThemedDropdownItem>
            </>
          )}
        </ThemedDropdown>
      </div>
    </div>
  );
}
