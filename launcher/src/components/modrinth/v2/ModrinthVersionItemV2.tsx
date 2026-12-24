"use client";

import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type {
  ModrinthSearchHit,
} from "../../../types/modrinth";
import type { UnifiedVersion } from "../../../types/unified";
import type { ContentInstallStatus } from "../../../types/profile";
import { Icon } from "@iconify/react";
import { Fact, KanteButton, tagLabel } from "./FeinkostParts";

interface ModrinthVersionItemV2Props {
  version: UnifiedVersion;
  project: ModrinthSearchHit;
  versionStatus: ContentInstallStatus | null;
  isInstalling?: boolean;
  isInstallingModpackVersion?: boolean;
  onInstallClick: (
    project: ModrinthSearchHit,
    version: UnifiedVersion,
  ) => void;
  onDeleteClick?: (
    profileId: string,
    project: ModrinthSearchHit,
    version: UnifiedVersion,
  ) => void;
  onToggleEnableClick?: (
    profileId: string,
    project: ModrinthSearchHit,
    version: UnifiedVersion,
    newEnabledState: boolean,
    sha1Hash: string,
  ) => void;
  onInstallModpackVersionAsProfileClick?: (
    project: ModrinthSearchHit,
    version: UnifiedVersion,
  ) => void;
  selectedProfileId?: string | null;
}

export const ModrinthVersionItemV2 = React.memo<ModrinthVersionItemV2Props>(
  ({
    version,
    project,
    versionStatus,
    isInstalling: externalIsInstalling = false,
    isInstallingModpackVersion = false,
    onInstallClick,
    onDeleteClick,
    onToggleEnableClick,
    onInstallModpackVersionAsProfileClick,
    selectedProfileId,
  }) => {
    const { t, i18n } = useTranslation();
    const isModpack = project.project_type === "modpack";
    const [localIsInstalling, setLocalIsInstalling] = useState(false);
    const [installationStartTime, setInstallationStartTime] = useState<number | null>(null);

    // Use local state or external state
    const isInstalling = localIsInstalling || externalIsInstalling;

    // If external state becomes true and we don't have local state, synchronize
    useEffect(() => {
      if (externalIsInstalling && !localIsInstalling && !installationStartTime) {
        console.log('External state became true, synchronizing local state');
        setLocalIsInstalling(true);
        setInstallationStartTime(Date.now());
      }
    }, [externalIsInstalling, localIsInstalling, installationStartTime]);

    // Keep local state active for at least 3 seconds after installation starts
    useEffect(() => {
      if (localIsInstalling && installationStartTime) {
        const timer = setTimeout(() => {
          console.log('Minimum display time (3s) passed, resetting local state');
          setLocalIsInstalling(false);
          setInstallationStartTime(null);
        }, 3000); // 3 seconds minimum display time

        return () => clearTimeout(timer);
      }
    }, [localIsInstalling, installationStartTime]); // Remove externalIsInstalling from dependencies

    // Reset local state when version changes
    useEffect(() => {
      setLocalIsInstalling(false);
      setInstallationStartTime(null);
    }, [version.id]);

    // Cleanup on unmount
    useEffect(() => {
      return () => {
        setLocalIsInstalling(false);
        setInstallationStartTime(null);
      };
    }, []);

    const handleButtonClick = () => {
    console.log('Button clicked, localIsInstalling:', localIsInstalling, 'externalIsInstalling:', externalIsInstalling);
    if (isInstalling) return;

    // Set local installing state immediately for instant UI feedback
    setLocalIsInstalling(true);
    setInstallationStartTime(Date.now());

    console.log('Started installation at:', Date.now());

    if (isModpack && onInstallModpackVersionAsProfileClick) {
      onInstallModpackVersionAsProfileClick(project, version);
    } else if (!isModpack) {
      onInstallClick(project, version);
    } else {
      console.warn(
        "onInstallModpackVersionAsProfileClick is not defined for modpack version item",
      );
      onInstallClick(project, version);
    }
  };

    const handleDeleteButtonClick = () => {
      if (onDeleteClick && !isModpack && selectedProfileId) {
        onDeleteClick(selectedProfileId, project, version);
      } else {
        console.warn(
          "Delete action called without a selectedProfileId or onDeleteClick handler missing/isModpack",
        );
      }
    };

    const handleToggleEnableButtonClick = () => {
      if (versionStatus?.norisk_pack_item_details?.norisk_mod_identifier) {
        if (onToggleEnableClick && !isModpack && selectedProfileId) {
          onToggleEnableClick(
            selectedProfileId,
            project,
            version,
            !versionStatus.is_enabled,
            "",
          );
        }
        return;
      }

      const primaryFile =
        version.files.find((f) => f.primary) || version.files[0];
      if (
        onToggleEnableClick &&
        !isModpack &&
        selectedProfileId &&
        versionStatus?.is_installed &&
        primaryFile?.hashes?.sha1 &&
        typeof versionStatus.is_enabled === "boolean"
      ) {
        onToggleEnableClick(
          selectedProfileId,
          project,
          version,
          !versionStatus.is_enabled,
          primaryFile.hashes.sha1,
        );
      } else {
        console.warn(
          "Toggle enable action called under invalid conditions or missing data",
          {
            onToggleEnableClick: !!onToggleEnableClick,
            isModpack,
            selectedProfileId: !!selectedProfileId,
            is_installed: versionStatus?.is_installed,
            sha1: primaryFile?.hashes?.sha1,
            is_enabled_type: typeof versionStatus?.is_enabled,
          },
        );
      }
    };

    let buttonText = t('modrinth.install');
    let buttonVariant: "primary" | "secondary" = "primary";
    let buttonDisabled = false;

    if (project.project_type === "modpack" && isInstallingModpackVersion) {
      buttonText = t('modrinth.installing');
      buttonVariant = "secondary";
      buttonDisabled = true;
    } else if (isInstalling) {
      buttonText = t('modrinth.installing');
      buttonVariant = "secondary";
      buttonDisabled = true;
    } else if (versionStatus && versionStatus.is_installed) {
      if (versionStatus?.is_included_in_norisk_pack && !isModpack) {
        buttonText = t('modrinth.in_pack');
        buttonVariant = "secondary";
        buttonDisabled = true;
      } else if (versionStatus?.is_installed && !isModpack) {
        buttonText = t('common.installed');
        buttonDisabled = true;
      } else if (isModpack && !versionStatus?.is_installed) {
        buttonText = t('modrinth.install');
        buttonVariant = "primary";
        buttonDisabled = false;
      }
    }
    const MAX_GAME_VERSIONS = 4;
    const canToggle =
      !!selectedProfileId &&
      !!onToggleEnableClick &&
      ((versionStatus?.is_installed && !isModpack && typeof versionStatus.is_enabled === "boolean") ||
        (versionStatus?.is_included_in_norisk_pack && !!versionStatus?.norisk_pack_item_details));
    const canDelete = !!selectedProfileId && !!versionStatus?.is_installed && !isModpack && !!onDeleteClick;
    const busy = isInstalling || isInstallingModpackVersion;

    return (
      <div className="look-version-row">
        <div className="min-w-0">
          <div className="flex items-baseline gap-2">
            <h5 title={version.name}>{version.name}</h5>
            {version.version_number !== version.name && (
              <span className="look-mod-author" title={version.version_number}>{version.version_number}</span>
            )}
          </div>
          <div className="look-facts">
            {selectedProfileId && versionStatus?.is_installed && versionStatus?.is_enabled !== false && (
              <Fact icon="solar:check-circle-linear" tone="ok">{t('common.installed')}</Fact>
            )}
            {selectedProfileId && versionStatus?.is_installed && versionStatus?.is_enabled === false && (
              <Fact icon="solar:close-circle-linear">{t('common.disabled')}</Fact>
            )}
            {selectedProfileId && versionStatus?.is_included_in_norisk_pack && (
              <span style={{ opacity: versionStatus?.is_enabled ? 1 : 0.6 }}>
                <Fact>{t('modrinth.in_norisk_pack')}</Fact>
              </span>
            )}
            <Fact>{t(`mod_detail.versions.${version.release_type}`, { defaultValue: version.release_type })}</Fact>
            {version.loaders.map((loader) => <Fact key={loader}>{tagLabel(loader)}</Fact>)}
            {version.game_versions.slice(0, MAX_GAME_VERSIONS).map((gv) => <Fact key={gv}>{gv}</Fact>)}
            {version.game_versions.length > MAX_GAME_VERSIONS && (
              <Fact title={version.game_versions.slice(MAX_GAME_VERSIONS).join(", ")}>
                {t('mod_detail.more_categories', { count: version.game_versions.length - MAX_GAME_VERSIONS })}
              </Fact>
            )}
          </div>
        </div>

        <div className="look-version-stats">
          <Fact icon="solar:download-minimalistic-linear">{version.downloads.toLocaleString(i18n.language)}</Fact>
          <span>{new Date(version.date_published).toLocaleDateString(i18n.language)}</span>
        </div>

        <div className="look-mod-actions">
          {canToggle && versionStatus && (
            <KanteButton
              tone="ghost"
              size="sm"
              onClick={(e) => {
                e.stopPropagation();
                handleToggleEnableButtonClick();
              }}
              icon={<Icon icon={versionStatus.is_enabled ? "solar:check-circle-linear" : "solar:close-circle-linear"} className="h-4 w-4" />}
            >
              {versionStatus.is_enabled ? t('common.active') : t('common.disabled')}
            </KanteButton>
          )}
          {canDelete && (
            <KanteButton
              iconOnly
              tone="ghost"
              title={t('common.delete')}
              aria-label={t('common.delete')}
              data-tone="danger"
              onClick={(e) => {
                e.stopPropagation();
                handleDeleteButtonClick();
              }}
              icon={<Icon icon="solar:trash-bin-minimalistic-linear" />}
            />
          )}
          {(!selectedProfileId || !versionStatus?.is_installed) && (
            <KanteButton
              onClick={(e) => {
                e.stopPropagation();
                handleButtonClick();
              }}
              tone={buttonVariant}
              disabled={buttonDisabled || isInstalling}
              icon={busy ? <Icon icon="solar:refresh-linear" className="h-4 w-4 animate-spin-slow" /> : undefined}
            >
              {buttonText}
            </KanteButton>
          )}
        </div>
      </div>
    );
  },
);
