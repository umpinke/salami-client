"use client";

import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { sanitizeSvgIcon } from '../../../utils/html-sanitize';
import type {
  ModrinthProjectType,
  ModrinthCategory,
  ModrinthGameVersion,
  ModrinthLoader,
} from '../../../types/modrinth';
import { Icon } from '@iconify/react';
import { CheckboxV2 } from '../../ui/CheckboxV2';
import { tagLabel } from './FeinkostParts';

// Re-define UIDynamicFilterGroup if it's specific to the sidebar and not used elsewhere globally
// For now, assuming it might be defined in the parent or a shared types file if used elsewhere.
// If not, it should be defined here.
interface UIDynamicFilterGroup {
  accordionTitle: string;
  headerValue: string;
  options: ModrinthCategory[];
}

// Re-define AccordionItemProps or import if it becomes a shared component
// For now, assuming the AccordionItem component is passed or available in context/parent
interface AccordionItemProps {
  title: string;
  children: React.ReactNode;
  defaultOpen?: boolean;
  activeCount?: number;
}


/** Gruppe der Filterliste: eine Zeile mit Linie darunter, aufgeklappt stehen die Möglichkeiten eingerückt darunter. */
const AccordionItem: React.FC<AccordionItemProps> = ({ title, children, defaultOpen = false, activeCount = 0 }) => {
  const [isOpen, setIsOpen] = useState(defaultOpen || activeCount > 0);

  return (
    <div className="look-filter-group">
      <button type="button" aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)} className="look-filter-head">
        <span className="truncate">{title}</span>
        {activeCount > 0 && <span className="schnitt-count">{activeCount}</span>}
        <Icon icon={isOpen ? "solar:alt-arrow-up-linear" : "solar:alt-arrow-down-linear"} className="ml-auto h-4 w-4 flex-shrink-0" />
      </button>
      {isOpen && <div className="look-filter-body">{children}</div>}
    </div>
  );
};

/** Eine Möglichkeit; gewählt = helle Schrift und Haken im Akzent. */
const FilterOption = ({
  label,
  icon,
  isSelected,
  onClick,
}: {
  label: string;
  icon?: React.ReactNode | string;
  isSelected: boolean;
  onClick: () => void;
}) => (
  <button type="button" onClick={onClick} aria-pressed={isSelected} className="look-filter-option">
    {typeof icon === "string" ? (
      <span className="look-filter-icon" dangerouslySetInnerHTML={{ __html: sanitizeSvgIcon(icon) }} />
    ) : icon ? (
      <span className="look-filter-icon">{icon}</span>
    ) : null}
    <span className="min-w-0 flex-1 truncate">{label}</span>
    {isSelected && <Icon icon="mingcute:check-line" className="look-filter-check" />}
  </button>
);

interface ModrinthFilterSidebarV2Props {
  projectType: ModrinthProjectType;
  // Game Version Filter Props
  gameVersionSearchTerm: string;
  onGameVersionSearchTermChange: (term: string) => void;
  displayedGameVersions: ModrinthGameVersion[];
  selectedGameVersions: string[];
  onGameVersionToggle: (version: string) => void;
  showAllGameVersionsSidebar: boolean;
  onShowAllGameVersionsSidebarChange: (show: boolean) => void;
  // Loader Filter Props
  availableLoaders: ModrinthLoader[]; // Already sorted and filtered by projectType
  currentSelectedLoaders: string[];
  onLoaderToggle: (loaderName: string) => void;
  allLoadersData: ModrinthLoader[]; // For icons
  // Dynamic Category Filter Props
  dynamicFilterGroups: UIDynamicFilterGroup[];
  currentSelectedCategories: string[];
  onCategoryToggle: (categoryName: string) => void;
  // Environment Filter Props
  filterClientRequired: boolean;
  onClientRequiredToggle: () => void;
  filterServerRequired: boolean;
  onServerRequiredToggle: () => void;
}

export const ModrinthFilterSidebarV2: React.FC<ModrinthFilterSidebarV2Props> = ({
  projectType,
  gameVersionSearchTerm,
  onGameVersionSearchTermChange,
  displayedGameVersions,
  selectedGameVersions,
  onGameVersionToggle,
  showAllGameVersionsSidebar,
  onShowAllGameVersionsSidebarChange,
  availableLoaders,
  currentSelectedLoaders,
  onLoaderToggle,
  allLoadersData,
  dynamicFilterGroups,
  currentSelectedCategories,
  onCategoryToggle,
  filterClientRequired,
  onClientRequiredToggle,
  filterServerRequired,
  onServerRequiredToggle,
}) => {
  const { t } = useTranslation();
  // Extract the 'Categories' group if it exists
  const categoriesGroup = dynamicFilterGroups.find(
    group => group.headerValue.toLowerCase() === 'categories'
  );

  // Filter out the 'Categories' group from the main list to avoid rendering it twice
  const otherDynamicGroups = dynamicFilterGroups.filter(
    group => group.headerValue.toLowerCase() !== 'categories'
  );
  
  // Calculate counts for badges
  const totalGameVersionFilters = selectedGameVersions.length;
  const totalLoaderFilters = currentSelectedLoaders.length;
  const totalEnvironmentFilters = (filterClientRequired ? 1 : 0) + (filterServerRequired ? 1 : 0);

  const dynamicGroupCounts = dynamicFilterGroups.reduce(
    (acc, group) => {
      acc[group.headerValue] = group.options.filter((opt) =>
        currentSelectedCategories.includes(opt.name),
      ).length;
      return acc;
    },
    {} as Record<string, number>,
  );

  // Modrinth liefert die Gruppenköpfe auf Englisch ("features", "performance impact")
  const groupTitle = (group: UIDynamicFilterGroup) =>
    t(`modrinth.filter_groups.${group.headerValue.toLowerCase().replace(/ /g, '_')}`, { defaultValue: group.accordionTitle });

  const categoryActiveCount = (categoriesGroup && dynamicGroupCounts[categoriesGroup.headerValue]) || 0;

  return (
    <div className="filters-sidebar hide-scrollbar">
        <AccordionItem
          title={t('modrinth.game_versions')}
          defaultOpen={totalGameVersionFilters > 0}
          activeCount={totalGameVersionFilters}
        >
          <div className="space-y-2">
            <div className="look-input flex h-10 items-center gap-2 px-3">
              <Icon icon="solar:magnifer-linear" className="h-4 w-4 flex-shrink-0" />
              <input
                type="text"
                placeholder={t('placeholders.search_version')}
                value={gameVersionSearchTerm}
                onChange={(e) => onGameVersionSearchTermChange(e.target.value)}
                className="min-w-0 flex-1 bg-transparent text-sm outline-none"
              />
            </div>

            <div className="look-filter-list hide-scrollbar">
              {displayedGameVersions.map((gv) => (
                <FilterOption
                  key={gv.version}
                  label={`${gv.version} ${gv.version_type !== "release" ? `(${gv.version_type})` : ""}`}
                  isSelected={selectedGameVersions.includes(gv.version)}
                  onClick={() => onGameVersionToggle(gv.version)}
                />
              ))}
              
              {displayedGameVersions.length === 0 && (
                <p className="look-mod-note py-2">{t('modrinth.no_matching_versions')}</p>
              )}
            </div>
            
            <div className="flex items-center pt-1">
              <CheckboxV2
                checked={showAllGameVersionsSidebar}
                onChange={onShowAllGameVersionsSidebarChange}
                label={t('modrinth.show_all_versions')}
                size="sm"
              />
            </div>
          </div>
        </AccordionItem>

        {/* Hardcoded Categories filter for project types other than 'datapack' */}
        {projectType !== 'datapack' && (
          <AccordionItem
            key={categoriesGroup?.headerValue || "categories_filter_accordion"} // Use a fallback key
            title={t('modrinth.categories')} // Salami: übersetzt statt Modrinths englischem Kopf
            defaultOpen={categoryActiveCount > 0}
            activeCount={categoryActiveCount}
          >
            <div className="look-filter-list hide-scrollbar">
              {categoriesGroup && categoriesGroup.options.length > 0 ? (
                categoriesGroup.options.map(cat => (
                  <FilterOption
                    key={cat.name}
                    label={tagLabel(cat.name)}
                    icon={cat.icon}
                    isSelected={currentSelectedCategories.includes(cat.name)}
                    onClick={() => onCategoryToggle(cat.name)}
                  />
                ))
              ) : (
                <p className="look-mod-note py-2">
                  {t('modrinth.no_categories')}
                </p>
              )}
            </div>
          </AccordionItem>
        )}

        <AccordionItem
          title={t('modrinth.mod_loaders')}
          defaultOpen={totalLoaderFilters > 0}
          activeCount={totalLoaderFilters}
        >
          <div className="look-filter-list hide-scrollbar">
            {availableLoaders.map(loader => {
              const fullLoaderData = allLoadersData.find(l => l.name === loader.name);
              return (
                <FilterOption
                  key={loader.name}
                  label={tagLabel(loader.name)}
                  icon={fullLoaderData?.icon}
                  isSelected={currentSelectedLoaders.includes(loader.name)}
                  onClick={() => onLoaderToggle(loader.name)}
                />
              );
            })}
            {availableLoaders.length === 0 && <p className="look-mod-note py-2">{t('modrinth.no_loaders_for', { type: projectType })}</p>}
          </div>
        </AccordionItem>

        {/* Render other dynamic groups here */}
        {otherDynamicGroups.map(group => (
          <AccordionItem 
            key={group.headerValue} 
            title={groupTitle(group)}
            defaultOpen={dynamicGroupCounts[group.headerValue] > 0}
            activeCount={dynamicGroupCounts[group.headerValue]}
          >
            <div className="look-filter-list hide-scrollbar"> 
              {group.options.length > 0 ? group.options.map(cat => (
                <FilterOption
                  key={cat.name}
                  label={tagLabel(cat.name)}
                  icon={cat.icon}
                  isSelected={currentSelectedCategories.includes(cat.name)}
                  onClick={() => onCategoryToggle(cat.name)}
                />
              )) : (
                <p className="look-mod-note py-2">{t('modrinth.no_options_for', { title: groupTitle(group) })}</p>
              )}
            </div>
          </AccordionItem>
        ))}

        <AccordionItem
          title={t('modrinth.environment')}
          defaultOpen={totalEnvironmentFilters > 0}
          activeCount={totalEnvironmentFilters}
        > 
          <div className="look-filter-list">
            <FilterOption
              label={t('modrinth.client')}
              icon={<Icon icon="solar:monitor-linear" />}
              isSelected={filterClientRequired}
              onClick={onClientRequiredToggle}
            />
            <FilterOption
              label={t('modrinth.server')}
              icon={<Icon icon="solar:server-linear" />}
              isSelected={filterServerRequired}
              onClick={onServerRequiredToggle}
            />
          </div>
        </AccordionItem>
    </div>
  );
}; 