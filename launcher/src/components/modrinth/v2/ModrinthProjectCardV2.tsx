"use client";

import React from "react";
import type {
  ModrinthGameVersion,
} from "../../../types/modrinth";
import type { UnifiedModSearchResult, UnifiedVersion } from "../../../types/unified";

// Unified project card supporting both Modrinth and CurseForge
type CompatibleProject = UnifiedModSearchResult;
import type { AccentColor } from "../../../store/useThemeStore";
import type { ContentInstallStatus } from "../../../types/profile";
import { Icon } from "@iconify/react";
import { cn } from "../../../lib/utils";
import { ModrinthVersionListV2 } from "./ModrinthVersionListV2";
import { openExternalUrl } from "../../../services/tauri-service";
import { toast } from "react-hot-toast";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { CartToggleButton } from "../../../features/mod-downloader/CartToggleButton";
import { compactNumber, Fact, isLoaderTag, KanteButton, ModImage, tagLabel } from "./FeinkostParts";
import { useLook } from "../../../themes/looks/registry";

type Profile = any;

interface VersionListPassthroughProps {
  projectVersions: UnifiedVersion[] | null | "loading";
  displayedCount: number;
  versionFilters: {
    gameVersions: string[];
    loaders: string[];
    versionType: string;
  };
  versionDropdownUIState: {
    showAllGameVersions: boolean;
    gameVersionSearchTerm: string;
  };
  openVersionDropdowns: {
    type: boolean;
    gameVersion: boolean;
    loader: boolean;
  };
  installedVersions: Record<string, ContentInstallStatus | null>;
  selectedProfile: Profile | null;
  gameVersionsData: ModrinthGameVersion[];
  showAllGameVersionsSidebar: boolean;
  selectedGameVersionsSidebar: string[];
  onVersionFilterChange: (
    projectId: string,
    filterType: "gameVersions" | "loaders" | "versionType",
    value: string | string[],
  ) => void;
  onVersionUiStateChange: (
    projectId: string,
    field: "showAllGameVersions" | "gameVersionSearchTerm",
    value: boolean | string,
  ) => void;
  onToggleVersionDropdown: (
    projectId: string,
    dropdownType: "type" | "gameVersion" | "loader",
  ) => void;
  onCloseAllVersionDropdowns: (projectId: string) => void;
  onLoadMoreVersions: (projectId: string) => void;
  onInstallVersionClick: (
    project: UnifiedModSearchResult | any,
    version: UnifiedVersion,
  ) => void;
  selectedProfileId?: string | null;
  onDeleteVersionClick?: (
    profileId: string,
    project: UnifiedModSearchResult | any,
    version: UnifiedVersion,
  ) => void;
  onToggleEnableClick?: (
    profileId: string,
    project: UnifiedModSearchResult | any,
    version: UnifiedVersion,
    newEnabledState: boolean,
    sha1Hash: string,
  ) => void;
  itemIndex?: number;
}

export interface ModrinthProjectCardV2Props
  extends VersionListPassthroughProps {
  hit: UnifiedModSearchResult | any; // Temporary for compatibility
  accentColor: AccentColor;
  installStatus: ContentInstallStatus | null;
  isQuickInstalling?: boolean;
  isInstallingModpackAsProfile?: boolean;
  installingVersionStates?: Record<string, boolean>;
  installingModpackVersionStates?: Record<string, boolean>;
  onQuickInstallClick: (project: UnifiedModSearchResult | any) => void;
  onInstallModpackAsProfileClick?: (project: UnifiedModSearchResult) => void;
  onInstallModpackVersionAsProfileClick?: (
    project: UnifiedModSearchResult | any,
    version: UnifiedVersion,
  ) => void;
  onToggleVersionsClick: (projectId: string) => void;
  isExpanded: boolean;
  isLoadingVersions: boolean;
  projectVersions: UnifiedVersion[] | null | "loading";
  displayedCount: number;
  versionDropdownUIState: {
    showAllGameVersions: boolean;
    gameVersionSearchTerm: string;
  };
  openVersionDropdowns: {
    type: boolean;
    gameVersion: boolean;
    loader: boolean;
  };
  installedVersions: Record<string, ContentInstallStatus | null>;
  selectedProfile: Profile | null;
  gameVersionsData: ModrinthGameVersion[];
  showAllGameVersionsSidebar: boolean;
  selectedGameVersionsSidebar: string[];
  onVersionFilterChange: (
    projectId: string,
    filterType: "gameVersions" | "loaders" | "versionType",
    value: string | string[],
  ) => void;
  onVersionUiStateChange: (
    projectId: string,
    field: "showAllGameVersions" | "gameVersionSearchTerm",
    value: boolean | string,
  ) => void;
  onToggleVersionDropdown: (
    projectId: string,
    dropdownType: "type" | "gameVersion" | "loader",
  ) => void;
  onCloseAllVersionDropdowns: (projectId: string) => void;
  onLoadMoreVersions: (projectId: string) => void;
  onInstallVersionClick: (
    project: UnifiedModSearchResult | any,
    version: UnifiedVersion,
  ) => void;
  selectedProfileId?: string | null;
  onDeleteVersionClick?: (
    profileId: string,
    project: UnifiedModSearchResult | any,
    version: UnifiedVersion,
  ) => void;
  onToggleEnableClick?: (
    profileId: string,
    project: UnifiedModSearchResult | any,
    version: UnifiedVersion,
    newEnabledState: boolean,
    sha1Hash: string,
  ) => void;
  itemIndex?: number;
  /**
   * Override the default title-click behavior. Used by in-place detail
   * views (e.g. the V3 Add-content sheet) to render the mod detail as a
   * stacked layer instead of navigating away from the current surface.
   * The router-based full-page fallback is used when not provided.
   */
  onProjectClick?: (
    project: UnifiedModSearchResult | any,
    source: "modrinth" | "curseforge",
  ) => void;
}

export const ModrinthProjectCardV2 = React.memo<ModrinthProjectCardV2Props>(
  ({
    hit,
    accentColor,
    installStatus,
    isQuickInstalling,
    isInstallingModpackAsProfile,
    installingVersionStates,
    installingModpackVersionStates,
    onQuickInstallClick,
    onInstallModpackAsProfileClick,
    onInstallModpackVersionAsProfileClick,
    onToggleVersionsClick,
    isExpanded,
    isLoadingVersions,
    projectVersions,
    displayedCount,
    versionFilters,
    versionDropdownUIState,
    openVersionDropdowns,
    installedVersions,
    selectedProfile,
    gameVersionsData,
    showAllGameVersionsSidebar,
    selectedGameVersionsSidebar,
    onVersionFilterChange,
    onVersionUiStateChange,
    onToggleVersionDropdown,
    onCloseAllVersionDropdowns,
    onLoadMoreVersions,
    onInstallVersionClick,
    selectedProfileId,
    onDeleteVersionClick,
    onToggleEnableClick,
    itemIndex,
    onProjectClick,
  }) => {
    const { t, i18n } = useTranslation();
    const navigate = useNavigate();
    const look = useLook();

    const handleTitleClick = (e: React.MouseEvent) => {
      e.preventDefault();
      const source: "modrinth" | "curseforge" =
        hit.source === "Modrinth" ? "modrinth" : "curseforge";
      // When a consumer owns the surface (e.g. the Add-content sheet),
      // let them handle the click in-place instead of hard-navigating
      // away from their overlay.
      if (onProjectClick) {
        onProjectClick(hit, source);
        return;
      }
      navigate(`/mods/${source}/${hit.project_id}`);
    };

    const authorUrl =
      hit.source === "Modrinth"
        ? `https://modrinth.com/user/${hit.author}`
        : `https://www.curseforge.com/members/${hit.author}/projects`;
    const installBusy =
      hit.project_type === "modpack" ? !!isInstallingModpackAsProfile : !!isQuickInstalling;
    const alreadyInstalled = !!installStatus?.is_installed && !!selectedProfile;
    const installDisabled = !!isInstallingModpackAsProfile || !!isQuickInstalling || alreadyInstalled;

    const categoryTags: string[] = (hit.categories ?? []).filter((c: string) => !isLoaderTag(c));
    const loaderTags: string[] = (hit.categories ?? []).filter((c: string) => isLoaderTag(c));

    const handleInstall = () => {
      if (hit.project_type === "modpack" && onInstallModpackAsProfileClick) {
        onInstallModpackAsProfileClick(hit);
      } else {
        onQuickInstallClick(hit);
      }
    };
    const handleOpenAuthor = () => {
      openExternalUrl(authorUrl).catch((error) => {
        console.error("Failed to open external URL:", error);
        toast.error(t('common.open_link_failed'));
      });
    };

    if (look.SearchCard) {
      const LookSearchCard = look.SearchCard;
      return (
        <LookSearchCard
          hit={hit}
          installStatus={installStatus}
          downloadsLabel={compactNumber(hit.downloads, i18n.language)}
          categories={categoryTags.slice(0, 2).map(tagLabel)}
          installBusy={installBusy}
          alreadyInstalled={alreadyInstalled}
          installDisabled={installDisabled}
          onInstall={handleInstall}
          onOpen={() => {
            const source: "modrinth" | "curseforge" = hit.source === "Modrinth" ? "modrinth" : "curseforge";
            if (onProjectClick) onProjectClick(hit, source);
            else navigate(`/mods/${source}/${hit.project_id}`);
          }}
          onOpenAuthor={handleOpenAuthor}
          cartButton={<CartToggleButton project={hit} />}
        />
      );
    }

    return (
      // Zeile der Liste (mods.css): Linie statt Kasten, Versionen klappen darunter auf
      <div className="look-mod-row" data-first={itemIndex === 0 || undefined} data-expanded={isExpanded || undefined}>
        <div onClick={handleTitleClick} className="look-mod-main">
          <ModImage src={hit.icon_url} title={hit.title} />

          <div className="min-w-0 flex-1">
            <div className="flex items-baseline gap-2">
              <button
                type="button"
                className="look-mod-name"
                title={t('modrinth.view_details', { title: hit.title })}
                onClick={(e) => {
                  e.stopPropagation();
                  handleTitleClick(e);
                }}
              >
                {hit.title}
              </button>
              {hit.author && (
                <a
                  href={authorUrl}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    handleOpenAuthor();
                  }}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="look-mod-author"
                  title={t('modrinth.open_author', { author: hit.author, platform: hit.source === 'Modrinth' ? 'Modrinth' : 'CurseForge' })}
                >
                  {hit.author}
                </a>
              )}
            </div>

            <p className="look-mod-text">{hit.description}</p>

            <div className="look-facts">
              <Fact icon="solar:download-minimalistic-linear" title={hit.downloads.toLocaleString(i18n.language)}>
                {compactNumber(hit.downloads, i18n.language)}
              </Fact>
              {installStatus?.is_installed && !alreadyInstalled && (
                <Fact icon="solar:check-circle-linear" tone="ok">{t('modrinth.installed')}</Fact>
              )}
              {installStatus?.is_included_in_norisk_pack && (
                <span style={{ opacity: installStatus.norisk_pack_item_details?.is_enabled === false ? 0.6 : 1 }}>
                  <Fact>Salami Pack</Fact>
                </span>
              )}
              {loaderTags.slice(0, 2).map((loader) => <Fact key={loader}>{tagLabel(loader)}</Fact>)}
              {categoryTags.slice(0, 2).map((category) => <Fact key={category}>{tagLabel(category)}</Fact>)}
            </div>
          </div>

          <div className="look-mod-actions">
            <CartToggleButton project={hit} />
            {/* „Installieren“ und die Versionswahl sind ein geteilter Knopf */}
            <div className="look-split">
              <KanteButton
                tone={installBusy ? "secondary" : alreadyInstalled ? "done" : "primary"}
                disabled={installDisabled}
                onClick={(e) => {
                  e.stopPropagation();
                  handleInstall();
                }}
                icon={
                  installBusy ? (
                    <Icon icon="solar:refresh-linear" className="h-4 w-4 animate-spin-slow" />
                  ) : alreadyInstalled ? (
                    <Icon icon="solar:check-circle-linear" className="h-4 w-4" />
                  ) : undefined
                }
              >
                {installBusy ? t('modrinth.installing') : alreadyInstalled ? t('modrinth.installed') : t('modrinth.install')}
              </KanteButton>
              <KanteButton
                iconOnly
                tone={installBusy ? "secondary" : alreadyInstalled ? "ghost" : "primary"}
                className="look-split-arrow"
                aria-expanded={isExpanded}
                disabled={isLoadingVersions}
                title={isExpanded ? t('modrinth.hide_versions') : t('modrinth.show_versions')}
                aria-label={isExpanded ? t('modrinth.hide_versions') : t('modrinth.show_versions')}
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleVersionsClick(hit.project_id);
                }}
                icon={
                  <Icon
                    icon={
                      isLoadingVersions
                        ? "solar:refresh-linear"
                        : isExpanded
                          ? "solar:alt-arrow-up-linear"
                          : "solar:alt-arrow-down-linear"
                    }
                    className={cn(isLoadingVersions && "animate-spin-fast")}
                  />
                }
              />
            </div>
          </div>
        </div>

        {isExpanded &&
          Array.isArray(projectVersions) &&
          projectVersions.length > 0 && (
            <div className="look-mod-open">
              <ModrinthVersionListV2
              projectId={hit.project_id}
              project={hit}
              versions={projectVersions as UnifiedVersion[]}
              displayedCount={displayedCount}
              filters={versionFilters}
              uiState={versionDropdownUIState}
              openDropdowns={openVersionDropdowns}
              installedVersions={installedVersions}
              installingVersionStates={installingVersionStates}
              installingModpackVersionStates={installingModpackVersionStates}
              selectedProfile={selectedProfile}
              selectedProfileId={selectedProfileId}
              gameVersionsData={gameVersionsData}
              showAllGameVersionsSidebar={showAllGameVersionsSidebar}
              selectedGameVersionsSidebar={selectedGameVersionsSidebar}
              accentColor={accentColor}
              onFilterChange={onVersionFilterChange}
              onUiStateChange={onVersionUiStateChange}
              onToggleDropdown={onToggleVersionDropdown}
              onCloseAllDropdowns={onCloseAllVersionDropdowns}
              onLoadMore={onLoadMoreVersions}
              onInstallClick={onInstallVersionClick}
              onInstallModpackVersionAsProfileClick={
                onInstallModpackVersionAsProfileClick
              }
              onDeleteClick={onDeleteVersionClick}
                onToggleEnableClick={onToggleEnableClick}
              />
            </div>
          )}
      </div>
    );
  },
);
