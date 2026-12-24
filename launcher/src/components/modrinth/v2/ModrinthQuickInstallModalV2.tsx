"use client";

import React, { useState, useEffect } from 'react';
import type {
  ModrinthSearchHit,
  ModrinthVersion,
} from '../../../types/modrinth';
import type { UnifiedVersion } from '../../../types/unified';
import { Icon } from '@iconify/react';
import { Modal } from '../../ui/Modal';
import { Button } from '../../ui/buttons/Button';
import { useThemeStore } from '../../../store/useThemeStore'; // For accent color on Installed button
import { ModrinthQuickProfile } from './ModrinthQuickProfile'; // New import
import { LoadingSpinner } from '../../ui/LoadingSpinner';
import { EmptyState } from '../../ui/EmptyState';
import { Fact, KanteButton } from './FeinkostParts';
// Potentially import Profile type if available and not 'any'
// import type { Profile } from '../../../types/profile';
import { toast } from 'react-hot-toast';
import { useTranslation } from 'react-i18next';

interface ModrinthQuickInstallModalV2Props {
  isOpen: boolean;
  onClose: () => void;
  project: ModrinthSearchHit | null;
  versions: UnifiedVersion[] | null;
  isLoading: boolean;
  error: string | null;
  profiles: any[]; // Replace 'any' with actual Profile type
  selectedProfileId?: string | null; // For highlighting
  installStatus: Record<string, boolean>;
  installingProfiles: Record<string, boolean>;
  onInstallToProfile: (profileId: string) => void;
  onUninstallClick?: (profileId: string, project: ModrinthSearchHit, version: UnifiedVersion) => Promise<void>;
  findBestVersionForProfile: (
    profile: any, // Replace 'any' with Profile type
    versions: UnifiedVersion[],
  ) => UnifiedVersion | null;
  onInstallToNewProfile: (
    profileName: string,
    project: ModrinthSearchHit,
    version: UnifiedVersion,
    sourceProfileIdToCopy: string | null, // Added
  ) => Promise<void>;
}

export const ModrinthQuickInstallModalV2: React.FC<ModrinthQuickInstallModalV2Props> = ({
  isOpen,
  onClose,
  project,
  versions,
  isLoading,
  error,
  profiles,
  selectedProfileId,
  installStatus,
  installingProfiles,
  onInstallToProfile,
  onUninstallClick,
  findBestVersionForProfile,
  onInstallToNewProfile,
}) => {
  const { t } = useTranslation();
  const accentColor = useThemeStore((state) => state.accentColor); // Moved hook to the top
  const [showQuickProfileView, setShowQuickProfileView] = useState(false);
  const [isCreatingProfile, setIsCreatingProfile] = useState(false);
  const [quickProfileName, setQuickProfileName] = useState('');
  const [quickProfileError, setQuickProfileError] = useState<string | null>(null);
  const [creationResult, setCreationResult] = useState<'success' | 'error' | null>(null); // New state
  const [lastCreationErrorMessage, setLastCreationErrorMessage] = useState<string | null>(null); // New state for creation error
  const [sourceProfileToCopyId, setSourceProfileToCopyId] = useState<string | null>(null); // New state for copy

  useEffect(() => {
    if (!isOpen) {
      setShowQuickProfileView(false);
      setIsCreatingProfile(false);
      setQuickProfileName('');
      setQuickProfileError(null);
      setCreationResult(null); // Reset on close
      setLastCreationErrorMessage(null); // Reset on close
      setSourceProfileToCopyId(null); // Reset on close
    }
  }, [isOpen]);

  if (!isOpen || !project) return null;

  const switchToQuickProfileView = () => {
    setQuickProfileName(''); // Ensure name is empty when switching
    setQuickProfileError(null);
    setCreationResult(null); // Clear previous result
    setSourceProfileToCopyId(null); // Reset for fresh start
    setShowQuickProfileView(true);
  };

  const switchToProfileListView = () => {
    setShowQuickProfileView(false);
    setQuickProfileName('');
    setQuickProfileError(null);
    setCreationResult(null); // Clear previous result
  };

  const handleCreateAndInstallProfile = async () => {
    if (!quickProfileName.trim()) {
      setQuickProfileError(t('modrinth.profile_name_empty'));
      return;
    }
    setQuickProfileError(null);
    setLastCreationErrorMessage(null);

    if (!project || !versions || versions.length === 0) { // Guard clause
        toast.error(t('modrinth.errors.missing_data'));
        setCreationResult('error'); // Set error state if essential data is missing
        setLastCreationErrorMessage(t('modrinth.errors.missing_data'));
        return;
    }
    const versionToInstall = versions[0];
    if (!versionToInstall) {
        toast.error(t('modrinth.errors.no_suitable_version'));
        setCreationResult('error');
        setLastCreationErrorMessage(t('modrinth.errors.no_suitable_version'));
        return;
    }

    setIsCreatingProfile(true);
    try {
      await onInstallToNewProfile(quickProfileName.trim(), project, versionToInstall, sourceProfileToCopyId);
      setCreationResult('success');
    } catch (err: any) {
      console.error("Error in handleCreateAndInstallProfile (quick install):", err);
      setCreationResult('error');
      setLastCreationErrorMessage(err?.message || t('modrinth.unknown_error'));
    } finally {
      setIsCreatingProfile(false);
    }
  };

  const modalContent = (
    <>
      {showQuickProfileView && project ? (
        <div>
          <ModrinthQuickProfile
            accentColor={accentColor}
            projectTitle={project.title}
            versionNumber={versions && versions.length > 0 ? versions[0].version_number : undefined}
            profileName={quickProfileName}
            onProfileNameChange={(name) => {
              setQuickProfileName(name);
              if (quickProfileError && name.trim()) setQuickProfileError(null);
            }}
            error={quickProfileError}
            isLoading={isCreatingProfile}
            selectedSourceProfileId={sourceProfileToCopyId}
            onSourceProfileChange={setSourceProfileToCopyId}
          />
        </div>
      ) : isLoading ? (
        <div className="flex justify-center items-center py-8">
          <LoadingSpinner size="md" message={t('modrinth.finding_compatible_versions')} />
        </div>
      ) : error ? (
        <EmptyState icon="solar:danger-triangle-bold" message={error} compact fullHeight={false} />
      ) : versions && versions.length > 0 ? (
        <div>
          <p className="look-mod-note mb-3">
            {t('modrinth.quick_install_description')}
          </p>

          <div className="mb-1">
            <div className="look-pick-list">
              {profiles.length > 0 ? (
                [...profiles]
                  .sort((a, b) => {
                    if (a.id === selectedProfileId) return -1;
                    if (b.id === selectedProfileId) return 1;
                    return 0;
                  })
                  .map((profile) => {
                    const bestVersion = findBestVersionForProfile(
                      profile,
                      versions,
                    );
                    const isCompatible = !!bestVersion;

                    return (
                      <div
                        key={profile.id}
                        className="look-pick-row"
                        data-selected={profile.id === selectedProfileId || undefined}
                      >
                        <div className="min-w-0 flex-1">
                          <h4 title={profile.name}>{profile.name}</h4>
                          {profile.id === selectedProfileId && (
                            <div className="look-facts"><Fact>{t('modrinth.current_profile')}</Fact></div>
                          )}
                          {isCompatible && bestVersion && (
                            <div className="look-facts">
                              <Fact>{t('modrinth.version_label', { version: bestVersion.version_number })}</Fact>
                            </div>
                          )}
                        </div>

                        {installingProfiles[profile.id] ? (
                          <KanteButton
                            disabled
                            className="cursor-wait"
                            icon={<Icon icon="svg-spinners:ring-resize" className="w-3.5 h-3.5" />}
                          >
                            {t('modrinth.installing')}
                          </KanteButton>
                        ) : installStatus[profile.id] && bestVersion && onUninstallClick ? (
                          <KanteButton
                            onClick={async () => {
                              if (project && bestVersion) {
                                try {
                                  await onUninstallClick(profile.id, project, bestVersion);
                                } catch (err) {
                                  console.error("Uninstall from quick modal failed:", err);
                                }
                              }
                            }}
                            tone="danger"
                            icon={<Icon icon="solar:trash-bin-minimalistic-linear" className="w-3.5 h-3.5" />}
                          >
                            {t('common.uninstall')}
                          </KanteButton>
                        ) : !isCompatible ? (
                          <KanteButton
                            disabled
                            icon={<Icon icon="solar:danger-triangle-linear" className="w-3.5 h-3.5" />}
                          >
                            {t('modrinth.not_compatible')}
                          </KanteButton>
                        ) : (
                          <KanteButton
                            onClick={() => onInstallToProfile(profile.id)}
                            disabled={installingProfiles[profile.id]}
                            tone="primary"
                          >
                            {t('modrinth.install')}
                          </KanteButton>
                        )}
                      </div>
                    );
                  })
              ) : (
                <p className="look-mod-note p-4 text-center">
                  {t('modrinth.no_profiles_available')}
                </p>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="text-white/60 text-center py-6 px-6">
          {t('modrinth.no_versions_found')}
        </div>
      )}
    </>
  );

  const handleModalClose = () => {
    setShowQuickProfileView(false); 
    setIsCreatingProfile(false);
    setQuickProfileName('');
    setQuickProfileError(null);
    setCreationResult(null); // Reset creation result
    setLastCreationErrorMessage(null);
    setSourceProfileToCopyId(null);
    onClose();
  };

  let modalContentLayout;

  if (creationResult === 'success') {
    modalContentLayout = (
      <EmptyState
        icon="solar:check-circle-bold"
        compact
        fullHeight={false}
        message={sourceProfileToCopyId ? t('modrinth.profile_copied_installed') : t('modrinth.profile_created_installed')}
        description={
          t('modrinth.install_success_message', { title: project.title, version: versions?.[0]?.version_number || 'latest', profile: quickProfileName.trim() }) +
          (sourceProfileToCopyId && profiles.find(p => p.id === sourceProfileToCopyId)
            ? ` ${t('modrinth.settings_copied_from', { source: profiles.find(p => p.id === sourceProfileToCopyId)?.name })}`
            : '')
        }
      />
    );
  } else if (creationResult === 'error') {
    modalContentLayout = (
      <EmptyState
        icon="solar:close-circle-bold"
        compact
        fullHeight={false}
        message={t('modrinth.operation_failed')}
        description={lastCreationErrorMessage || t('modrinth.error_creating_or_installing')}
      />
    );
  } else {
    modalContentLayout = modalContent;
  }

  return (
    <Modal
      title={
        creationResult ?
          (creationResult === 'success' ? t('modrinth.operation_successful') : t('modrinth.operation_failed')) :
        showQuickProfileView ?
          (sourceProfileToCopyId ? t('modrinth.copy_profile_install_title', { title: project.title }) : t('modrinth.new_profile_for', { title: project.title })) :
          t('modrinth.quick_install_title', { title: project.title })
      }
      onClose={handleModalClose}
      width="md"
      footer={
        <div className="flex justify-between items-center w-full">
          {creationResult ? (
            <div className="w-full flex justify-end">
              <Button onClick={handleModalClose} variant="secondary">
                {t('common.close')}
              </Button>
            </div>
          ) : showQuickProfileView ? (
            <>
              <Button
                variant="secondary"
                onClick={switchToProfileListView}
                disabled={isCreatingProfile}
               
                size="sm"
                icon={<Icon icon="solar:alt-arrow-left-linear" className="w-4 h-4" />}
                className="mr-auto"
              >
                {t('modrinth.back_to_profiles')}
              </Button>
              <KanteButton
                tone="primary"
                size="lg"
                onClick={handleCreateAndInstallProfile}
                disabled={isCreatingProfile || !quickProfileName.trim()}
                icon={isCreatingProfile ? <Icon icon="line-md:loading-twotone-loop" className="w-4 h-4" /> : <Icon icon="solar:ssd-round-bold-duotone" className="w-4 h-4" />}
              >
                {isCreatingProfile ? (sourceProfileToCopyId ? t('modrinth.copying') : t('modrinth.creating')) : (sourceProfileToCopyId ? t('modrinth.copy_and_install') : t('modrinth.create_and_install'))}
              </KanteButton>
            </>
          ) : (
            // Footer for profile list view (or initial loading/error states)
            <>
              { !isLoading && !error && versions && versions.length > 0 ? (
                <Button
                  variant="secondary"
                  onClick={switchToQuickProfileView}
                  icon={<Icon icon="solar:add-circle-linear" className="w-4 h-4 mr-1" />}
                 
                  size="sm"
                  className="mr-auto"
                >
                  {t('modrinth.new_profile')}
                </Button>
              ) : <div className="mr-auto"></div> }
              <Button
                onClick={handleModalClose}
                variant="secondary"
               
                size="sm"
              >
                {t('common.close')}
              </Button>
            </>
          )}
        </div>
      }
    >
      <div className="look-pick">
        {modalContentLayout}
      </div>
    </Modal>
  );
}; 