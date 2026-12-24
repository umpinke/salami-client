"use client";

import React, { useEffect, useState } from "react";
import { Icon } from "@iconify/react";
import { toast } from "react-hot-toast";
import { useTranslation } from "react-i18next";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type { UnifiedProjectDetails, UnifiedVersion, UnifiedModSearchResult } from "../../types/unified";
import { ModPlatform } from "../../types/unified";
import type { AccentColor } from "../../store/useThemeStore";
import type { Profile } from "../../types/profile";
import { ProgressToast } from "../ui/ProgressToast";
import { compactNumber, Fact, isLoaderTag, KanteButton, ModImage, projectTypeKey, tagLabel } from "../modrinth/v2/FeinkostParts";
import { openExternalUrl } from "../../services/tauri-service";
import { useProfileStore } from "../../store/profile-store";
import { useGlobalModalStore } from "../../hooks/useGlobalModal";
import { ModrinthQuickInstallProfilesModal } from "../modrinth/v2/ModrinthQuickInstallProfilesModal";
import UnifiedService from "../../services/unified-service";
import { ModrinthService } from "../../services/modrinth-service";
import { CurseForgeService } from "../../services/curseforge-service";
import { installContentToProfile, installContentToTarget, shouldReportInstallError } from "../../services/content-service";
import { errorText } from "../../utils/error-text";
import { ContentType, type ContentInstallTarget, type InstallContentPayload } from "../../types/content";
import { EventType, type EventPayload } from "../../types/events";
import { useNavigate } from "react-router-dom";
import { HeadTitle } from "../../themes/looks/anschnitt/PageHead";
import { findBestVersionFor } from '../../features/mod-downloader/version-selection';

interface ModDetailHeaderProps {
  project: UnifiedProjectDetails;
  accentColor: AccentColor;
  showVersions: boolean;
  onToggleVersions: () => void;
  targetProfile?: Profile;
  installTarget?: ContentInstallTarget;
  /** Der Name steht im Band der Seite statt hier (nicht in der Schublade, dort gibt es kein Band). */
  titleInBand?: boolean;
}

function getProjectTypeIcon(type: string): string {
  switch (type) {
    case "mod": return "pixel:bolt-solid";
    case "modpack": return "pixel:folder-open-solid";
    case "resourcepack": return "pixel:image-solid";
    case "shader": return "pixel:sun-solid";
    case "datapack": return "pixel:archive-solid";
    default: return "pixel:archive-solid";
  }
}

// Helper to map project type to ContentType
function mapProjectTypeToContentType(projectType: string): ContentType | null {
  switch (projectType.toLowerCase()) {
    case 'mod':
      return ContentType.Mod;
    case 'resourcepack':
      return ContentType.ResourcePack;
    case 'shader':
      return ContentType.ShaderPack;
    case 'datapack':
      return ContentType.DataPack;
    case 'modpack':
      return null; // Modpacks are handled differently
    default:
      return null;
  }
}

// Salami: gemeinsame, strikte Versionswahl (features/mod-downloader/version-selection.ts)
function findBestVersionForProfile(profile: Profile, versions: UnifiedVersion[]): UnifiedVersion | null {
  return findBestVersionFor(profile, versions);
}

export function ModDetailHeader({ project, accentColor, showVersions, onToggleVersions, targetProfile, installTarget, titleInBand }: ModDetailHeaderProps) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { profiles, fetchProfiles } = useProfileStore();
  const showModal = useGlobalModalStore(state => state.openModal);
  const hideModal = useGlobalModalStore(state => state.closeModal);
  const [isInstalling, setIsInstalling] = useState(false);
  const [installingProfiles, setInstallingProfiles] = useState<Record<string, boolean>>({});
  const [installStatus, setInstallStatus] = useState<Record<string, boolean>>({});
  const [installModalVersions, setInstallModalVersions] = useState<UnifiedVersion[] | null>(null);

  // Check if this is a modpack
  const isModpack = project.project_type.toLowerCase() === 'modpack';

  const handleOpenProjectPage = async () => {
    try {
      await openExternalUrl(project.project_url);
    } catch (error) {
      console.error("Failed to open URL:", error);
      toast.error(t('common.open_link_failed'));
    }
  };

  // Convert UnifiedProjectDetails to format expected by modal
  const projectAsSearchResult: UnifiedModSearchResult = {
    project_id: project.id,
    source: project.source,
    title: project.title,
    slug: project.slug,
    description: project.description,
    author: project.author,
    categories: project.categories,
    display_categories: project.categories,
    downloads: project.downloads,
    follows: project.followers,
    icon_url: project.icon_url,
    project_url: project.project_url,
    project_type: project.project_type,
    gallery: project.gallery.map(g => g.url),
  };

  // Handle modpack installation (creates a new profile)
  const handleModpackInstall = async () => {
    const eventId = crypto.randomUUID();
    const toastId = `install-${eventId}`;
    let progressUnlisten: UnlistenFn | null = null;

    setIsInstalling(true);
    toast.loading(t('mod_detail.fetching_versions', { title: project.title }), { id: toastId });

    try {
      const response = await UnifiedService.getModVersions({
        source: project.source,
        project_id: project.id,
      });
      const allVersions = response.versions;

      if (!allVersions || allVersions.length === 0) {
        throw new Error(t('mod_detail.no_versions_found'));
      }

      // Sort all versions by date published, newest first
      const sortedVersions = allVersions.sort((a, b) =>
        new Date(b.date_published).getTime() - new Date(a.date_published).getTime()
      );

      // Try to find the latest 'release' version
      let latestVersion = sortedVersions.find(v => v.release_type === 'release');
      if (!latestVersion) {
        latestVersion = sortedVersions[0];
      }

      if (!latestVersion?.files?.length) {
        throw new Error(t('mod_detail.no_files_in_version'));
      }

      const primaryFile = latestVersion.files.find(f => f.primary) || latestVersion.files[0];
      if (!primaryFile) {
        throw new Error(t('mod_detail.no_primary_file'));
      }

      const fileName = primaryFile.filename || project.title || "modpack";

      // Set up event listener for progress updates
      progressUnlisten = await listen<EventPayload>("state_event", (progressEvent) => {
        const progressPayload = progressEvent.payload;
        if (progressPayload.event_type !== EventType.TaskProgress) return;
        if (progressPayload.event_id !== eventId) return;

        const progress = (progressPayload.progress ?? 0) * 100; // Convert 0-1 to 0-100

        // Update toast with progress
        toast.custom(
          () => <ProgressToast message={t('content.install.installing_file', { name: fileName })} progress={progress} />,
          { id: toastId, duration: Infinity }
        );
      });

      // Show initial progress toast
      toast.custom(
        () => <ProgressToast message={t('content.install.installing_file', { name: fileName })} progress={0} />,
        { id: toastId, duration: Infinity }
      );

      let newProfileId: string;

      if (project.source === ModPlatform.CurseForge) {
        const projectId = parseInt(project.id);
        const fileId = parseInt(latestVersion.id);

        if (isNaN(projectId) || isNaN(fileId)) {
          throw new Error(t('mod_detail.invalid_curseforge_ids'));
        }

        newProfileId = await CurseForgeService.downloadAndInstallCurseForgeModpack(
          projectId,
          fileId,
          primaryFile.filename,
          primaryFile.url,
          project.icon_url || undefined,
          primaryFile.size,
          eventId
        );
      } else {
        newProfileId = await ModrinthService.downloadAndInstallModpack(
          project.id,
          latestVersion.id,
          primaryFile.filename,
          primaryFile.url,
          project.icon_url || undefined,
          primaryFile.size,
          eventId
        );
      }

      // Clean up listener before showing success
      if (progressUnlisten) {
        progressUnlisten();
        progressUnlisten = null;
      }

      toast.success(t('mod_detail.installed_as_profile', { title: project.title }), { id: toastId, duration: 3000 });

      // Refresh profiles and navigate
      await fetchProfiles();
      navigate(`/profilesv2/${newProfileId}`);

    } catch (error: any) {
      console.error("Modpack installation failed:", error);
      toast.error(t('mod_detail.modpack_install_failed', { error: error.message || error }), { id: toastId });
    } finally {
      // Clean up listener
      if (progressUnlisten) {
        progressUnlisten();
      }
      setIsInstalling(false);
    }
  };

  const installVersionToProfile = async (profile: Profile, bestVersion: UnifiedVersion) => {
    setInstallingProfiles(prev => ({ ...prev, [profile.id]: true }));
    try {
      const primaryFile = bestVersion.files.find(f => f.primary) || bestVersion.files[0];
      if (!primaryFile) {
        toast.error(t('mod_detail.no_download_file'));
        return;
      }

      const contentType = mapProjectTypeToContentType(project.project_type);
      if (!contentType) {
        toast.error(t('mod_detail.cannot_install_type', { type: project.project_type }));
        return;
      }

      const payload: InstallContentPayload = {
        profile_id: profile.id,
        project_id: project.id,
        version_id: bestVersion.id,
        file_name: primaryFile.filename,
        download_url: primaryFile.url,
        file_hash_sha1: primaryFile.hashes?.sha1,
        file_fingerprint: primaryFile.fingerprint,
        content_name: project.title,
        version_number: bestVersion.version_number,
        content_type: contentType,
        loaders: bestVersion.loaders,
        game_versions: bestVersion.game_versions,
        source: project.source,
      };

      await installContentToTarget(payload, installTarget);
      toast.success(t('mod_detail.installed_to_profile', { title: project.title, version: bestVersion.version_number, profile: installTarget?.type === 'syncPack' ? installTarget.packName : profile.name }));
      setInstallStatus(prev => ({ ...prev, [profile.id]: true }));
    } catch (error) {
      console.error("Installation failed:", error);
      if (shouldReportInstallError(error)) toast.error(t('mod_detail.install_failed', { error: errorText(error) }));
    } finally {
      setInstallingProfiles(prev => ({ ...prev, [profile.id]: false }));
    }
  };

  const handleInstallClick = async () => {
    if (isModpack) {
      handleModpackInstall();
      return;
    }

    setIsInstalling(true);

    try {
      const response = await UnifiedService.getModVersions({
        source: project.source,
        project_id: project.id,
      });

      if (response.versions.length === 0) {
        toast.error(t('mod_detail.no_versions_available'));
        return;
      }

      if (targetProfile) {
        const bestVersion = findBestVersionForProfile(targetProfile, response.versions);
        if (!bestVersion) {
          toast.error(t('mod_detail.no_compatible_version', { profile: targetProfile.name }));
          return;
        }
        await installVersionToProfile(targetProfile, bestVersion);
        return;
      }

      setInstallModalVersions(response.versions);
    } catch (error) {
      console.error("Failed to fetch versions:", error);
      toast.error(t('mod_detail.load_versions_failed'));
    } finally {
      setIsInstalling(false);
    }
  };

  useEffect(() => {
    if (!installModalVersions) return;

    const versions = installModalVersions;
    const modalId = `install-${project.id}`;

    const handleProfileSelect = async (_: any, profile: Profile) => {
      const bestVersion = findBestVersionForProfile(profile, versions);
      if (!bestVersion) {
        toast.error(t('mod_detail.no_compatible_version', { profile: profile.name }));
        return;
      }

      setInstallingProfiles(prev => ({ ...prev, [profile.id]: true }));

      try {
        const primaryFile = bestVersion.files.find(f => f.primary) || bestVersion.files[0];
        if (!primaryFile) {
          toast.error(t('mod_detail.no_download_file'));
          return;
        }

        const contentType = mapProjectTypeToContentType(project.project_type);
        if (!contentType) {
          toast.error(t('mod_detail.cannot_install_type', { type: project.project_type }));
          return;
        }

        const payload: InstallContentPayload = {
          profile_id: profile.id,
          project_id: project.id,
          version_id: bestVersion.id,
          file_name: primaryFile.filename,
          download_url: primaryFile.url,
          file_hash_sha1: primaryFile.hashes?.sha1,
          file_fingerprint: primaryFile.fingerprint,
          content_name: project.title,
          version_number: bestVersion.version_number,
          content_type: contentType,
          loaders: bestVersion.loaders,
          game_versions: bestVersion.game_versions,
          source: project.source,
        };

        await installContentToProfile(payload);
        toast.success(t('mod_detail.installed_to_profile', { title: project.title, version: bestVersion.version_number, profile: profile.name }));
        setInstallStatus(prev => ({ ...prev, [profile.id]: true }));
      } catch (error) {
        console.error("Installation failed:", error);
        if (shouldReportInstallError(error)) toast.error(t('mod_detail.install_failed', { error: errorText(error) }));
      } finally {
        setInstallingProfiles(prev => ({ ...prev, [profile.id]: false }));
      }
    };

    showModal(
      modalId,
      <ModrinthQuickInstallProfilesModal
        project={projectAsSearchResult as any}
        profiles={profiles}
        onProfileSelect={handleProfileSelect}
        onClose={() => {
          hideModal(modalId);
          setInstallModalVersions(null);
          setIsInstalling(false);
          setInstallingProfiles({});
          setInstallStatus({});
        }}
        installingProfiles={installingProfiles}
        installStatus={installStatus}
      />,
      1200
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [installModalVersions, installingProfiles, installStatus, profiles, project.id]);

  const typeKey = projectTypeKey(project.project_type);
  const categoryTags = project.categories.filter((c) => !isLoaderTag(c));
  const loaderTags = project.categories.filter((c) => isLoaderTag(c));

  const title = (
    <button type="button" onClick={handleOpenProjectPage} title={project.title} className="look-mod-title">
      {project.title}
    </button>
  );

  return (
    <div className="look-mod-header">
      <ModImage
        src={project.icon_url}
        className="look-mod-img--lg"
        fallback={<Icon icon={getProjectTypeIcon(project.project_type)} className="h-10 w-10" />}
      />

      <div className="min-w-0 flex-1">
        {titleInBand ? <HeadTitle>{title}</HeadTitle> : title}
        {project.author && <p className="look-mod-by">{t('content.by_creator', { creator: project.author })}</p>}
        <p className="look-mod-lead">{project.description}</p>
        <div className="look-facts">
          <Fact icon="solar:download-minimalistic-linear" title={project.downloads.toLocaleString(i18n.language)}>
            {compactNumber(project.downloads, i18n.language)}
          </Fact>
          <Fact icon="solar:heart-linear" title={project.followers.toLocaleString(i18n.language)}>
            {compactNumber(project.followers, i18n.language)}
          </Fact>
          <Fact icon={project.source === ModPlatform.Modrinth ? "simple-icons:modrinth" : "simple-icons:curseforge"}>
            {project.source}
          </Fact>
          <Fact>{typeKey ? t(typeKey) : project.project_type}</Fact>
          {loaderTags.map((loader) => <Fact key={loader}>{tagLabel(loader)}</Fact>)}
          {categoryTags.slice(0, 4).map((category) => <Fact key={category}>{tagLabel(category)}</Fact>)}
          {categoryTags.length > 4 && (
            <Fact title={categoryTags.slice(4).map(tagLabel).join(", ")}>
              {t('mod_detail.more_categories', { count: categoryTags.length - 4 })}
            </Fact>
          )}
        </div>
      </div>

      <div className="look-mod-header-actions">
        <KanteButton
          tone={isInstalling ? "secondary" : "primary"}
          size="lg"
          disabled={isInstalling}
          onClick={(e) => {
            e.stopPropagation();
            handleInstallClick();
          }}
          icon={
            <Icon
              icon={isInstalling ? "solar:refresh-linear" : "solar:download-minimalistic-linear"}
              className={isInstalling ? "h-5 w-5 animate-spin-slow" : "h-5 w-5"}
            />
          }
        >
          {isInstalling ? t('modrinth.installing') : t('modrinth.install')}
        </KanteButton>
        <KanteButton
          size="lg"
          active={showVersions}
          onClick={(e) => {
            e.stopPropagation();
            onToggleVersions();
          }}
          aria-expanded={showVersions}
          icon={<Icon icon="solar:list-linear" className="h-5 w-5" />}
        >
          {showVersions ? t('modrinth.hide_versions') : t('modrinth.show_versions')}
        </KanteButton>
      </div>
    </div>
  );
}
