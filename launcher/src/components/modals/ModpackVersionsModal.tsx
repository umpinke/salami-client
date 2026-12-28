"use client";

import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import ReactMarkdown from "react-markdown";
import rehypeRaw from "rehype-raw";
import remarkGfm from "remark-gfm";
import { Modal } from "../ui/Modal";
import { Icon } from "@iconify/react";
import { Button } from "../ui/buttons/Button";
import type { UnifiedModpackVersionsResponse, UnifiedVersion, ModpackSwitchRequest } from "../../types/unified";
import type { ModPackSource } from "../../types/profile";
import UnifiedService from "../../services/unified-service";
import * as ProfileService from "../../services/profile-service";
import { toast } from "react-hot-toast";
import { parseErrorMessage } from "../../utils/error-utils";
import { sanitizeRichHtml } from "../../utils/html-sanitize";
import { rehypeStrictSanitize } from "../../utils/rehype-strict-sanitize";

interface ModpackVersionsModalProps {
  isOpen: boolean;
  onClose: () => void;
  versions: UnifiedModpackVersionsResponse | null;
  modpackName: string;
  profileId?: string;
  onVersionSwitch?: (version: UnifiedVersion) => void;
  onSwitchComplete?: () => void;
  isSwitching?: boolean;
}

function formatDate(dateString: string, language: string): string {
  return new Date(dateString).toLocaleDateString(language, {
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  });
}

function formatDownloads(downloads: number, language: string): string {
  return new Intl.NumberFormat(language, { notation: "compact", maximumFractionDigits: 1 }).format(downloads);
}

function VersionItem({
  version,
  isInstalled,
  isSelected,
  onSelect
}: {
  version: UnifiedVersion;
  isInstalled: boolean;
  isSelected: boolean;
  onSelect: (version: UnifiedVersion) => void;
}) {
  const { t, i18n } = useTranslation();
  const [isExpanded, setIsExpanded] = useState(false);
  const [curseforgeChangelog, setCurseforgeChangelog] = useState<string | null>(null);
  const [isLoadingChangelog, setIsLoadingChangelog] = useState(false);

  const toggleExpanded = async (e: React.MouseEvent) => {
    e.stopPropagation();

    // If expanding and it's a CurseForge version without changelog loaded, load it
    if (!isExpanded && version.source === "CurseForge" && !version.changelog && !curseforgeChangelog) {
      setIsLoadingChangelog(true);
      try {
        const changelog = await UnifiedService.getCurseForgeFileChangelog(
          parseInt(version.project_id),
          parseInt(version.id)
        );
        setCurseforgeChangelog(changelog);
      } catch (error) {
        console.error("Failed to load CurseForge changelog:", error);
        setCurseforgeChangelog(""); // Empty string to prevent retrying
      } finally {
        setIsLoadingChangelog(false);
      }
    }

    setIsExpanded(!isExpanded);
  };

  // Determine which changelog to show
  const displayChangelog = version.changelog || curseforgeChangelog;

  return (
    <div className="schnitt-dlg-version" data-selected={(isSelected && !isInstalled) || undefined}>
      <div className="flex items-center gap-3">
        <button
          type="button"
          className="schnitt-dlg-version-pick"
          aria-pressed={isSelected}
          disabled={isInstalled}
          onClick={() => onSelect(version)}
        >
          <span className="min-w-0 flex-1">
            <span className="schnitt-dlg-name block truncate" title={version.version_number}>
              {version.version_number}
              {isInstalled && <span className="schnitt-dlg-ok">{t('modpack_versions.current')}</span>}
            </span>
            <span className="schnitt-dlg-hint block">
              Minecraft {version.game_versions.slice(0, 2).join(', ')}
              {version.game_versions.length > 2 && ` +${version.game_versions.length - 2}`}
            </span>
          </span>
          <span className="schnitt-dlg-hint flex-none text-right tabular-nums">
            <span className="block">{formatDate(version.date_published, i18n.language)}</span>
            <span className="flex items-center justify-end gap-1">
              <Icon icon="solar:download-minimalistic-linear" className="h-3.5 w-3.5" />
              {formatDownloads(version.downloads, i18n.language)}
            </span>
          </span>
        </button>
        {(version.changelog || version.source === "CurseForge") && (
          <button
            type="button"
            onClick={toggleExpanded}
            className="schnitt-icon-btn"
            aria-expanded={isExpanded}
            title={isExpanded ? t('modpack_versions.hide_changelog') : t('modpack_versions.show_changelog')}
            aria-label={isExpanded ? t('modpack_versions.hide_changelog') : t('modpack_versions.show_changelog')}
            disabled={isLoadingChangelog}
          >
            <Icon
              icon={isLoadingChangelog ? "svg-spinners:ring-resize" : isExpanded ? "solar:alt-arrow-up-linear" : "solar:alt-arrow-down-linear"}
            />
          </button>
        )}
      </div>

      {/* Changelog Bereich */}
      {isExpanded && displayChangelog && (
        <div className="px-3 pb-3">
          <div className="max-h-64 overflow-y-auto scrollbar-thin scrollbar-thumb-white/20 scrollbar-track-transparent">
            {isLoadingChangelog ? (
              <div className="flex items-center justify-center py-4">
                <Icon icon="svg-spinners:ring-resize" className="w-5 h-5 text-white/50" />
                <span className="ml-2 text-sm text-white/50 font-minecraft">{t('modpack_versions.loading_changelog')}</span>
              </div>
            ) : displayChangelog ? (
              version.source === "CurseForge" ? (
                // Render HTML for CurseForge (sanitized)
                <div
                  className="prose prose-invert prose-sm max-w-none font-minecraft [&_*]:text-white [&_h1]:text-lg [&_h1]:font-bold [&_h1]:mb-2 [&_h1]:mt-4 [&_h1]:first:mt-0 [&_h2]:text-base [&_h2]:font-bold [&_h2]:mb-2 [&_h2]:mt-3 [&_h3]:text-sm [&_h3]:font-bold [&_h3]:mb-1 [&_h3]:mt-2 [&_p]:text-sm [&_p]:text-white/90 [&_p]:mb-2 [&_p]:leading-relaxed [&_ul]:list-disc [&_ul]:list-inside [&_ul]:text-sm [&_ul]:text-white/90 [&_ul]:mb-2 [&_ul]:space-y-1 [&_ul]:ml-4 [&_ol]:list-decimal [&_ol]:list-inside [&_ol]:text-sm [&_ol]:text-white/90 [&_ol]:mb-2 [&_ol]:space-y-1 [&_ol]:ml-4 [&_li]:leading-relaxed [&_strong]:font-bold [&_strong]:text-white [&_em]:italic [&_em]:text-white/80 [&_code]:bg-black/30 [&_code]:px-1 [&_code]:py-0.5 [&_code]:rounded [&_code]:text-xs [&_code]:font-mono [&_code]:text-white/90 [&_pre]:bg-black/30 [&_pre]:p-2 [&_pre]:rounded [&_pre]:text-xs [&_pre]:font-mono [&_pre]:text-white/90 [&_pre]:overflow-x-auto [&_pre]:mb-2 [&_blockquote]:border-l-2 [&_blockquote]:border-accent [&_blockquote]:pl-3 [&_blockquote]:italic [&_blockquote]:text-white/70 [&_blockquote]:my-2 [&_a]:text-accent [&_a]:hover:text-accent/80 [&_a]:underline"
                  dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(displayChangelog) }}
                />
              ) : (
                // Render Markdown for Modrinth
                <div className="prose prose-invert prose-sm max-w-none font-minecraft">
                  <ReactMarkdown
                    remarkPlugins={[remarkGfm]}
                    rehypePlugins={[rehypeRaw, rehypeStrictSanitize]}
                    components={{
                      h1: ({ children }) => <h1 className="text-lg font-bold text-white mb-2 mt-4 first:mt-0">{children}</h1>,
                      h2: ({ children }) => <h2 className="text-base font-bold text-white mb-2 mt-3">{children}</h2>,
                      h3: ({ children }) => <h3 className="text-sm font-bold text-white mb-1 mt-2">{children}</h3>,
                      p: ({ children }) => <p className="text-sm text-white/90 mb-2 leading-relaxed">{children}</p>,
                      ul: ({ children }) => <ul className="list-disc list-inside text-sm text-white/90 mb-2 space-y-1 ml-4">{children}</ul>,
                      ol: ({ children }) => <ol className="list-decimal list-inside text-sm text-white/90 mb-2 space-y-1 ml-4">{children}</ol>,
                      li: ({ children }) => <li className="leading-relaxed">{children}</li>,
                      strong: ({ children }) => <strong className="font-bold text-white">{children}</strong>,
                      em: ({ children }) => <em className="italic text-white/80">{children}</em>,
                      code: ({ children }) => <code className="bg-black/30 px-1 py-0.5 rounded text-xs font-mono text-white/90">{children}</code>,
                      pre: ({ children }) => <pre className="bg-black/30 p-2 rounded text-xs font-mono text-white/90 overflow-x-auto mb-2">{children}</pre>,
                      blockquote: ({ children }) => <blockquote className="border-l-2 border-accent pl-3 italic text-white/70 my-2">{children}</blockquote>,
                      a: ({ href, children }) => <a href={href} className="text-accent hover:text-accent/80 underline" target="_blank" rel="noopener noreferrer">{children}</a>,
                      table: ({ children }) => (
                        <div className="overflow-x-auto mb-2">
                          <table className="w-full border-collapse text-sm">{children}</table>
                        </div>
                      ),
                      thead: ({ children }) => <thead className="bg-black/30">{children}</thead>,
                      tbody: ({ children }) => <tbody>{children}</tbody>,
                      tr: ({ children }) => <tr className="border-b border-white/10 hover:bg-white/5">{children}</tr>,
                      th: ({ children }) => <th className="p-2 border border-white/20 text-left font-semibold text-white/90">{children}</th>,
                      td: ({ children }) => <td className="p-2 border border-white/20 text-white/80">{children}</td>,
                    }}
                  >
                    {displayChangelog}
                  </ReactMarkdown>
                </div>
              )
            ) : (
              <div className="text-sm text-white/50 font-minecraft text-center py-4">
                {t('modpack_versions.no_changelog')}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function ModpackVersionsModal({
  isOpen,
  onClose,
  versions: initialVersions,
  modpackName,
  profileId,
  onVersionSwitch,
  onSwitchComplete,
  isSwitching = false,
}: ModpackVersionsModalProps) {
  const { t } = useTranslation();
  const [versions, setVersions] = useState<UnifiedModpackVersionsResponse | null>(initialVersions);
  const [isLoadingVersions, setIsLoadingVersions] = useState(false);
  const [selectedVersion, setSelectedVersion] = useState<UnifiedVersion | null>(null);

  // Load fresh versions when modal opens by loading the current profile
  React.useEffect(() => {
    if (isOpen && profileId) {
      setIsLoadingVersions(true);


      // Load the current profile to get the latest modpack source
      ProfileService.getProfile(profileId)
        .then(profile => {
          if (profile.modpack_info?.source) {
            return UnifiedService.getModpackVersions(profile.modpack_info.source);
          } else {
            throw new Error("No modpack source found in profile");
          }
        })
        .then(versions => {
          setVersions(versions);
        })
        .catch(err => {
          console.error("Failed to load fresh modpack versions:", err);
          setVersions(initialVersions); // fallback to initial versions
        })
        .finally(() => setIsLoadingVersions(false));
    }
  }, [isOpen, profileId, initialVersions]);

  // Reset when modal closes
  React.useEffect(() => {
    if (!isOpen) {
      setVersions(initialVersions);
      setSelectedVersion(null);
    }
  }, [isOpen, initialVersions]);

  if (!isOpen || !versions) {
    return null;
  }

  // Sort versions by date (newest first)
  const sortedVersions = [...versions.all_versions].sort(
    (a, b) => new Date(b.date_published).getTime() - new Date(a.date_published).getTime()
  );

  const installedVersionId = versions.installed_version?.id;

  const handleVersionSelect = (version: UnifiedVersion) => {
    // Don't allow selecting already installed version
    if (version.id === installedVersionId) return;
    setSelectedVersion(version);
  };

  const handleSwitchVersion = async () => {
    if (!selectedVersion) return;
    const switchToastId = `modpack-switch-${profileId ?? "unknown"}`;

    // Check if we have all required information for the new modpack switching
    if (profileId && selectedVersion.files.length > 0) {
      try {
        // Find the primary file
        const primaryFile = selectedVersion.files.find(f => f.primary) || selectedVersion.files[0];

        // Create new ModPackSource based on selected version
        let newModpackSource: ModPackSource;
        if (selectedVersion.source === "Modrinth") {
          newModpackSource = {
            source: "modrinth",
            project_id: selectedVersion.project_id,
            version_id: selectedVersion.id,
          };
        } else if (selectedVersion.source === "CurseForge") {
          // For CurseForge, we need the file_id from the primary file
          const fileId = primaryFile.fingerprint; // CurseForge uses fingerprint as file_id
          if (!fileId) {
            throw new Error("CurseForge file fingerprint (file_id) not found");
          }
          newModpackSource = {
            source: "curse_forge",
            project_id: parseInt(selectedVersion.project_id), // CurseForge project_id is number
            file_id: fileId,
          };
        } else {
          throw new Error(`Unsupported modpack source: ${selectedVersion.source}`);
        }

        const request: ModpackSwitchRequest = {
          download_url: primaryFile.url,
          modpack_source: newModpackSource,
          profile_id: profileId,
        };

        // Show loading toast
        // One toast id for loading, success and error, so a failed switch does not leave the spinner behind
        const loadingToast = toast.loading(t('modpack_versions.toast.switching', { name: modpackName, version: selectedVersion.version_number }), { id: switchToastId });

        await UnifiedService.switchModpackVersion(request);

        // Replace the loading toast with the success message
        toast.success(t('modpack_versions.toast.switch_success', { name: modpackName, version: selectedVersion.version_number }), { id: loadingToast });

        // Don't refresh here - let parent components handle the refresh

        // Call completion callback if provided (wait for parent components to update their state)
        if (onSwitchComplete) {
          await onSwitchComplete();
        }

        // Close modal after parent states are updated
        onClose();

      } catch (error) {
        toast.error(t('modpack_versions.toast.switch_failed', { error: parseErrorMessage(error) }), { id: switchToastId });
      }
    } else if (onVersionSwitch) {
      // Fallback to old method if we don't have all required info
      onVersionSwitch(selectedVersion);
    }
  };

  return (
    <Modal
      title={t('modpack_versions.title', { name: modpackName })}
      onClose={onClose}
      width="lg"
      className="max-h-[80vh]"
      footer={
        <div className="flex justify-end items-center gap-3">
          <Button
            variant="secondary"
            onClick={onClose}
            disabled={isSwitching}
          >
            {t('common.cancel')}
          </Button>
          <Button
            variant="3d"
            onClick={handleSwitchVersion}
            disabled={!selectedVersion || isSwitching}
            icon={isSwitching ? <Icon icon="svg-spinners:ring-resize" className="h-4 w-4" /> : null}
          >
            {isSwitching ? t('modpack_versions.button.switching') : selectedVersion ? t('modpack_versions.button.switch_version') : t('modpack_versions.button.select_version')}
          </Button>
        </div>
      }
    >
      <div className="p-6">
        {isLoadingVersions ? (
          <div className="schnitt-dlg-wait">
            <Icon icon="svg-spinners:ring-resize" />
            <span>{t('modpack_versions.loading')}</span>
          </div>
        ) : (
          <p className="schnitt-dlg-hint mb-3">
            {versions.updates_available && <span className="schnitt-dlg-ok mr-2">{t('modpack_versions.updates_available')}</span>}
            {t('modpack_versions.select_hint')}
          </p>
        )}

        <div>
          {sortedVersions.map((version) => (
            <VersionItem
              key={version.id}
              version={version}
              isInstalled={version.id === installedVersionId}
              isSelected={selectedVersion?.id === version.id}
              onSelect={handleVersionSelect}
            />
          ))}
        </div>

        {sortedVersions.length === 0 && (
          <div className="schnitt-dlg-wait">
            {t('modpack_versions.no_versions')}
          </div>
        )}
      </div>
    </Modal>
  );
}
