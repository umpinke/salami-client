"use client";

import React, { useState, useMemo, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { SearchStyleInput } from "../../ui/Input";
import { IconButton } from "../../ui/buttons/IconButton";
import { Icon } from "@iconify/react";
import type { AccentColor } from "../../../store/useThemeStore";
import { cn } from "../../../lib/utils";
import { useProfileStore } from "../../../store/profile-store";

interface ModrinthQuickProfileProps {
  accentColor: AccentColor;
  projectTitle: string;
  versionNumber?: string;
  profileName: string;
  onProfileNameChange: (name: string) => void;
  error: string | null;
  isLoading?: boolean;

  selectedSourceProfileId: string | null;
  onSourceProfileChange: (profileId: string | null) => void;
}



export const ModrinthQuickProfile: React.FC<ModrinthQuickProfileProps> = ({
  accentColor,
  projectTitle,
  versionNumber,
  profileName,
  onProfileNameChange,
  error,
  isLoading = false,
  selectedSourceProfileId,
  onSourceProfileChange,
}) => {
  const { t } = useTranslation();
  const [showSourceSelectInput, setShowSourceSelectInput] = useState(false);
  const [profileSearchValue, setProfileSearchValue] = useState('');
  const [maxProfilesToShow, setMaxProfilesToShow] = useState(9);
  const { profiles: storeProfiles, loading: profilesLoading } =
    useProfileStore();



  const handleToggleCopySection = () => {
    if (selectedSourceProfileId) {
      onSourceProfileChange(null);
      setShowSourceSelectInput(false);
    } else {
      setShowSourceSelectInput(!showSourceSelectInput);
    }
  };

  const isActuallyCopying = selectedSourceProfileId !== null;

  // Filter profiles based on search
  const filteredProfiles = useMemo(() => {
    if (!profileSearchValue.trim()) return storeProfiles;
    const searchTerm = profileSearchValue.toLowerCase().trim();
    return storeProfiles.filter(profile =>
      profile.name.toLowerCase().includes(searchTerm) ||
      profile.game_version?.toLowerCase().includes(searchTerm) ||
      profile.loader?.toLowerCase().includes(searchTerm) ||
      profile.loader_version?.toLowerCase().includes(searchTerm)
    );
  }, [storeProfiles, profileSearchValue]);

  // Reset maxProfilesToShow when search changes
  useEffect(() => {
    setMaxProfilesToShow(9);
  }, [profileSearchValue]);

  const displayedProfiles = filteredProfiles.slice(0, maxProfilesToShow);

  const handleLoadMoreProfiles = () => {
    setMaxProfilesToShow(prev => prev + 9);
  };

  return (
    <div
      className={cn(
        "space-y-4",
        isLoading && "opacity-70 pointer-events-none",
      )}
    >
      <div>
        <h3 className="look-pick-lead">
          {isActuallyCopying
            ? t('modrinth.quick_profile.copy_prefix')
            : t('modrinth.quick_profile.install_prefix')}
          <strong>{projectTitle}</strong>
          {versionNumber && (
            <span> v{versionNumber}</span>
          )}
          {isActuallyCopying
            ? t('modrinth.quick_profile.copy_suffix')
            : t('modrinth.quick_profile.install_suffix')}
        </h3>
      </div>

      <p className="look-mod-note">
        {isActuallyCopying
          ? t('modrinth.quick_profile.copy_description', {
              name:
                storeProfiles.find((p) => p.id === selectedSourceProfileId)?.name ||
                t('modrinth.quick_profile.selected_profile'),
            })
          : t('modrinth.quick_profile.description')}
      </p>

      <div className="flex items-start gap-2">
        <div className="flex-grow">
          <label
            htmlFor="quickProfileNameInput"
            className="block text-sm font-medium text-white/70 mb-1 sr-only"
          >
            {t('modrinth.quick_profile.name_label')}
          </label>
          <SearchStyleInput
            id="quickProfileNameInput"
            value={profileName}
            onChange={(e) => onProfileNameChange(e.target.value)}
            placeholder={t('placeholders.new_profile_name')}
            icon="solar:user-linear"
            error={error || undefined}
            disabled={isLoading}
          />
        </div>
        <IconButton
          icon={
            isActuallyCopying ? (
              <Icon
                icon="solar:close-circle-linear"
                className="w-5 h-5"
              />
            ) : (
              <Icon icon="solar:copy-linear" className="w-5 h-5" />
            )
          }
          onClick={handleToggleCopySection}
          variant="ghost"
          size="md"
          disabled={isLoading}
          title={
            isActuallyCopying
              ? t('modrinth.quick_profile.clear_source')
              : t('modrinth.quick_profile.copy_from_existing')
          }
          className="flex-shrink-0 mt-0.5"
        />
      </div>


      {(showSourceSelectInput || isActuallyCopying) && (
        <div className="pt-2 animated-fade-in space-y-2">
          <div className="flex items-center justify-between">
            <label className="look-mod-note">
              {t('modrinth.quick_profile.source_label')}
            </label>
            <span className="look-mod-note">
              {t('modrinth.quick_profile.profile_count', { count: filteredProfiles.length })}
            </span>
          </div>

          {profilesLoading ? (
            <div className="look-mod-note flex items-center justify-center gap-2 p-3">
              <Icon icon="svg-spinners:ring-resize" className="h-4 w-4" />
              <span>{t('profiles.loadingProfiles')}</span>
            </div>
          ) : storeProfiles.length === 0 ? (
            <div className="look-mod-note flex items-center justify-center gap-2 p-3">
              <Icon icon="solar:folder-error-linear" className="h-4 w-4" />
              <span>{t('profiles.no_profiles_available')}</span>
            </div>
          ) : (
            <>
              {/* Search Bar */}
              <div className="look-input flex h-10 items-center gap-2 px-3">
                <Icon icon="solar:magnifer-linear" className="h-4 w-4 flex-shrink-0" />
                <input
                  type="text"
                  value={profileSearchValue}
                  onChange={(e) => setProfileSearchValue(e.target.value)}
                  placeholder={t('placeholders.search_profiles')}
                  className="min-w-0 flex-1 bg-transparent text-sm outline-none"
                  disabled={isLoading}
                />
                {profileSearchValue && (
                  <button type="button" onClick={() => setProfileSearchValue('')} aria-label="Clear search">
                    <Icon icon="lucide:x" className="h-4 w-4" />
                  </button>
                )}
              </div>

              {/* Profile Grid */}
              <div className="look-pick-grid">
                {displayedProfiles.map((profile) => (
                  <button
                    key={profile.id}
                    onClick={() => {
                      onSourceProfileChange(profile.id);
                      setShowSourceSelectInput(true);
                    }}
                    disabled={isLoading}
                    className="look-option"
                    data-selected={selectedSourceProfileId === profile.id || undefined}
                    aria-pressed={selectedSourceProfileId === profile.id}
                    title={profile.name}
                  >
                    <span className="block truncate">{profile.name}</span>
                    <small>{profile.game_version}</small>
                  </button>
                ))}

                {filteredProfiles.length > maxProfilesToShow && (
                  <button
                    onClick={handleLoadMoreProfiles}
                    disabled={isLoading}
                    className="look-option"
                  >
                    <span>
                      {t('mod_detail.more_categories', { count: Math.min(9, filteredProfiles.length - maxProfilesToShow) })}
                    </span>
                  </button>
                )}
              </div>

              {filteredProfiles.length === 0 && profileSearchValue && (
                <div className="look-mod-note py-2 text-center">
                  <span>{t('profiles.noProfilesFound')}</span>
                </div>
              )}
            </>
          )}

          {storeProfiles.length === 0 && !profilesLoading && (
            <p className="look-mod-note mt-2 text-center">
              {t('modrinth.quick_profile.no_source_profiles')}
            </p>
          )}
        </div>
      )}
    </div>
  );
};
