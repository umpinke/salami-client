"use client";

import React from "react";
import { useTranslation } from "react-i18next";
import type {
  ModrinthProjectType,
} from "../../../types/modrinth";
import { UnifiedSortType, ModPlatform } from "../../../types/unified";
// Profile type will be defined locally
import { SearchWithFilters } from "../../ui/SearchWithFilters";
import { Icon } from "@iconify/react";
import { cn } from "../../../lib/utils";
import { HeadSlot } from "../../../themes/looks/anschnitt/PageHead";
import { KanteButton, RemovableLabel as FilterChip, tagLabel } from "./FeinkostParts";

// Define Profile type locally, similar to ModrinthSearchV2.tsx
type Profile = any;

const PROJECT_TYPE_LABEL_KEYS: Record<ModrinthProjectType, string> = {
  mod: "modrinth.project_types.mods",
  modpack: "modrinth.project_types.modpacks",
  resourcepack: "modrinth.project_types.resource_packs",
  shader: "modrinth.project_types.shaders",
  datapack: "modrinth.project_types.datapacks",
};

export // Define SelectOption type locally
interface SelectOption {
  value: UnifiedSortType;
  label: string;
  icon?: string;
}

interface ModrinthSearchControlsV2Props {
  searchTerm: string;
  onSearchTermChange: (term: string) => void;
  projectType: ModrinthProjectType;
  profiles: Profile[];
  selectedProfile: Profile | null;
  onSelectedProfileChange: (profile: Profile | null) => void;
  sortOrder: UnifiedSortType;
  onSortOrderChange: (sort: UnifiedSortType) => void;
  sortOptions: SelectOption[];
  isSidebarVisible: boolean;
  onToggleSidebar: () => void;
  selectedGameVersions: string[];
  currentSelectedLoaders: string[];
  currentSelectedCategories: string[];
  filterClientRequired: boolean;
  filterServerRequired: boolean;
  onRemoveGameVersionTag: (version: string) => void;
  onRemoveLoaderTag: (loader: string) => void;
  onRemoveCategoryTag: (category: string) => void;
  onRemoveClientRequiredTag: () => void;
  onRemoveServerRequiredTag: () => void;
  onClearAllFilters: () => void;
  /** Suche, Sortierung und Filter-Knopf ins rote Band der Seite setzen (sonst über der Liste). */
  inHead?: boolean;
}

const SOURCES = [
  { id: ModPlatform.Modrinth, name: "Modrinth", icon: "https://cdn.modrinth.com/modrinth-new.png", titleKey: "content.search_modrinth" },
  { id: ModPlatform.CurseForge, name: "CurseForge", icon: "/icons/curseforge.svg", titleKey: "content.search_curseforge" },
];

/** Übersetzter Name der Inhaltsart in der Mehrzahl („Ressourcenpakete“). */
const useTypeLabel = () => {
  const { t } = useTranslation();
  return (type: ModrinthProjectType): string =>
    t(PROJECT_TYPE_LABEL_KEYS[type] ?? "", { defaultValue: type.charAt(0).toUpperCase() + type.slice(1) + "s" });
};

/** Oberste Zeile über Liste und Filter: Inhaltsarten als Reiter, rechts die Quelle als Umschalter. */
export const ModrinthTypeTabs: React.FC<{
  projectType: ModrinthProjectType;
  onProjectTypeChange: (type: ModrinthProjectType) => void;
  allProjectTypes: ModrinthProjectType[];
  modSource: ModPlatform;
  onModSourceChange: (source: ModPlatform) => void;
}> = ({ projectType, onProjectTypeChange, allProjectTypes, modSource, onModSourceChange }) => {
  const { t } = useTranslation();
  const typeLabel = useTypeLabel();
  return (
    <div className="look-search-types">
      <div className="look-tabs" role="tablist">
        {allProjectTypes.map((type) => (
          <button key={type} type="button" role="tab" aria-selected={type === projectType} onClick={() => onProjectTypeChange(type)}>
            {typeLabel(type)}
          </button>
        ))}
      </div>

      <div className="schnitt-switch">
        {SOURCES.map((source) => {
          const active = modSource === source.id;
          return (
            <button key={source.id} type="button" onClick={() => onModSourceChange(source.id)} title={t(source.titleKey)} aria-pressed={active}>
              <img src={source.icon} alt="" className={cn("h-4 w-4 object-contain", !active && "opacity-60 grayscale")} />
              <span>{source.name}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

export const ModrinthSearchControlsV2: React.FC<
  ModrinthSearchControlsV2Props
> = ({
  searchTerm,
  onSearchTermChange,
  projectType,
  profiles,
  selectedProfile,
  onSelectedProfileChange,
  sortOrder,
  onSortOrderChange,
  sortOptions,
  isSidebarVisible,
  onToggleSidebar,
  selectedGameVersions,
  currentSelectedLoaders,
  currentSelectedCategories,
  filterClientRequired,
  filterServerRequired,
  onRemoveGameVersionTag,
  onRemoveLoaderTag,
  onRemoveCategoryTag,
  onRemoveClientRequiredTag,
  onRemoveServerRequiredTag,
  onClearAllFilters,
  inHead = false,
}) => {
  const { t } = useTranslation();
  // Calculate total number of active filters
  const totalFilters =
    selectedGameVersions.length +
    currentSelectedLoaders.length +
    currentSelectedCategories.length +
    (filterClientRequired ? 1 : 0) +
    (filterServerRequired ? 1 : 0);

  const typeLabel = useTypeLabel();

  const searchRow = (
    <div className="look-search-row">
      <SearchWithFilters
        className="min-w-0 flex-1 [&>div]:max-w-none"
        placeholder={t('content.search_placeholder', { type: projectType, typeLabel: typeLabel(projectType) })}
        searchValue={searchTerm}
        onSearchChange={onSearchTermChange}
        sortOptions={sortOptions}
        sortValue={sortOrder}
        onSortChange={(value) => onSortOrderChange(value as UnifiedSortType)}
      />

      <KanteButton
        onClick={onToggleSidebar}
        active={isSidebarVisible}
        aria-pressed={isSidebarVisible}
        className="h-11"
        title={isSidebarVisible ? t('content.filters.hide') : t('content.filters.show')}
        icon={<Icon icon="solar:tuning-2-linear" className="h-4 w-4" />}
      >
        <span>{t('modrinth.filters')}</span>
        {totalFilters > 0 && <span className="schnitt-count">{totalFilters}</span>}
      </KanteButton>
    </div>
  );

  return (
      <div className="look-search-bar">
        {inHead ? <HeadSlot>{searchRow}</HeadSlot> : searchRow}

        {/* Gewählte Filter als Etiketten – Klick entfernt den Filter */}
        {totalFilters > 0 && (
          <div className="look-search-chips">
            <KanteButton
              tone="ghost"
              size="sm"
              onClick={onClearAllFilters}
              icon={<Icon icon="solar:trash-bin-minimalistic-linear" className="h-4 w-4" />}
            >
              {t('content.filters.clear_all')}
            </KanteButton>

            {selectedGameVersions.map((version) => (
              <FilterChip key={`gv-${version}`} onRemove={() => onRemoveGameVersionTag(version)}>
                {version}
              </FilterChip>
            ))}

            {currentSelectedLoaders.map((loader) => (
              <FilterChip key={`loader-${loader}`} onRemove={() => onRemoveLoaderTag(loader)}>
                {tagLabel(loader)}
              </FilterChip>
            ))}

            {currentSelectedCategories.map((category) => (
              <FilterChip key={`cat-${category}`} onRemove={() => onRemoveCategoryTag(category)}>
                {tagLabel(category)}
              </FilterChip>
            ))}

            {filterClientRequired && (
              <FilterChip key="client-req" onRemove={onRemoveClientRequiredTag}>
                {t('content.filters.client')}
              </FilterChip>
            )}

            {filterServerRequired && (
              <FilterChip key="server-req" onRemove={onRemoveServerRequiredTag}>
                {t('content.filters.server')}
              </FilterChip>
            )}
          </div>
        )}
      </div>
  );
};
