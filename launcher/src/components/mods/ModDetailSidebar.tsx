"use client";

import React from "react";
import { Icon } from "@iconify/react";
import { toast } from "react-hot-toast";
import { useTranslation } from "react-i18next";
import i18n from "../../i18n/i18n";
import { useNavigate } from "react-router-dom";
import type { UnifiedProjectDetails } from "../../types/unified";
import { UnifiedDependencyType } from "../../types/unified";
import type { AccentColor } from "../../store/useThemeStore";
import { openExternalUrl } from "../../services/tauri-service";
import { ModImage, projectTypeKey, SectionHeading, tagLabel } from "../modrinth/v2/FeinkostParts";

interface ModDetailSidebarProps {
  project: UnifiedProjectDetails;
  accentColor: AccentColor;
}

interface LinkItemProps {
  icon: string;
  label: string;
  url: string | null;
}

function LinkItem({ icon, label, url }: LinkItemProps) {
  if (!url) return null;

  const handleClick = async () => {
    try {
      await openExternalUrl(url);
    } catch (error) {
      console.error("Failed to open URL:", error);
      toast.error(i18n.t('common.open_link_failed'));
    }
  };

  return (
    <button type="button" onClick={handleClick} className="look-mod-link">
      <Icon icon={icon} />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      <Icon icon="solar:arrow-right-up-linear" />
    </button>
  );
}

// Helper to format dates nicely
function formatDate(dateString: string): string {
  const date = new Date(dateString);
  return date.toLocaleDateString(i18n.language, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

// Helper to get platform icon for donation
function getDonationIcon(platform: string): string {
  const lower = platform.toLowerCase();
  if (lower.includes("patreon")) return "simple-icons:patreon";
  if (lower.includes("ko-fi") || lower.includes("kofi")) return "simple-icons:kofi";
  if (lower.includes("paypal")) return "simple-icons:paypal";
  if (lower.includes("github")) return "simple-icons:github";
  if (lower.includes("bmac") || lower.includes("buymeacoffee")) return "simple-icons:buymeacoffee";
  if (lower.includes("opencollective")) return "simple-icons:opencollective";
  return "solar:heart-linear";
}


function sideSupportLabel(side: string | null): string {
  const known = side === "required" || side === "optional" || side === "unsupported" ? side : "unknown";
  return i18n.t(`mod_detail.support.${known}`);
}

// Helper to group and format Minecraft versions
function formatGameVersions(versions: string[]): string[] {
  if (!versions || versions.length === 0) return [];

  // Sort versions semantically (newest first)
  const sorted = [...versions].sort((a, b) => {
    const aParts = a.split('.').map(p => parseInt(p) || 0);
    const bParts = b.split('.').map(p => parseInt(p) || 0);
    for (let i = 0; i < Math.max(aParts.length, bParts.length); i++) {
      const diff = (bParts[i] || 0) - (aParts[i] || 0);
      if (diff !== 0) return diff;
    }
    return 0;
  });

  // Group by major.minor version
  const groups = new Map<string, string[]>();
  for (const version of sorted) {
    const parts = version.split('.');
    if (parts.length >= 2) {
      const majorMinor = `${parts[0]}.${parts[1]}`;
      if (!groups.has(majorMinor)) {
        groups.set(majorMinor, []);
      }
      groups.get(majorMinor)!.push(version);
    } else {
      groups.set(version, [version]);
    }
  }

  // Format each group
  const formatted: string[] = [];
  for (const [majorMinor, groupVersions] of groups) {
    if (groupVersions.length >= 3) {
      // If 3+ versions in a group, use .x notation
      formatted.push(`${majorMinor}.x`);
    } else if (groupVersions.length === 2) {
      // For 2 versions, show range like "1.18.1–1.18.2"
      formatted.push(`${groupVersions[groupVersions.length - 1]}–${groupVersions[0]}`);
    } else {
      // Single version
      formatted.push(groupVersions[0]);
    }
  }

  return formatted;
}

export function ModDetailSidebar({ project, accentColor }: ModDetailSidebarProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const handleOpenLicense = async () => {
    if (project.license?.url) {
      try {
        await openExternalUrl(project.license.url);
      } catch (error) {
        console.error("Failed to open URL:", error);
      }
    }
  };

  // Check if there are any links
  const hasLinks =
    project.links.issues ||
    project.links.source ||
    project.links.wiki ||
    project.links.discord ||
    project.links.website;

  const hasDonations = project.donation_urls.length > 0;
  const hasEnvironmentInfo = project.client_side || project.server_side;
  const hasCompatibilityInfo = project.game_versions.length > 0 || project.loaders.length > 0 || hasEnvironmentInfo;

  const hasDependencies = project.dependencies.length > 0;

  // Format game versions for display
  const formattedVersions = formatGameVersions(project.game_versions);

  return (
    <div>
      {/* Compatibility Section */}
      {hasCompatibilityInfo && (
        <div className="look-mod-section">
          <SectionHeading size="sm">{t('mod_detail.compatibility')}</SectionHeading>

          <dl className="look-mod-dl">
            {formattedVersions.length > 0 && (
              <div data-stack>
                <dt>{t('mod_detail.minecraft_java')}</dt>
                <dd title={formattedVersions.slice(8).join(", ") || undefined}>
                  {formattedVersions.slice(0, 8).join(", ")}
                  {formattedVersions.length > 8 && ` +${formattedVersions.length - 8} ${t('common.more')}`}
                </dd>
              </div>
            )}
            {project.loaders.length > 0 && (
              <div data-stack>
                <dt>{t('mod_detail.platforms')}</dt>
                <dd>{project.loaders.map(tagLabel).join(", ")}</dd>
              </div>
            )}
            {hasEnvironmentInfo && (
              <>
                <div>
                  <dt>{t('content.filters.client')}</dt>
                  <dd>{sideSupportLabel(project.client_side)}</dd>
                </div>
                <div>
                  <dt>{t('content.filters.server')}</dt>
                  <dd>{sideSupportLabel(project.server_side)}</dd>
                </div>
              </>
            )}
          </dl>
        </div>
      )}

      {/* Dependencies Section */}
      {hasDependencies && (
        <div className="look-mod-section">
          <SectionHeading size="sm">{t('mod_detail.dependencies')} ({project.dependencies.length})</SectionHeading>

          {project.dependencies.map((dep) => (
            <button
              key={dep.project_id}
              type="button"
              onClick={() => navigate(`/mods/${dep.source.toLowerCase()}/${dep.project_id}`)}
              className="look-mod-link"
            >
              <ModImage src={dep.icon_url} title={dep.title} className="look-mod-img--sm" />
              <span className="min-w-0 flex-1">
                <span className="block truncate">{dep.title}</span>
                <small>
                  {dep.dependency_type === UnifiedDependencyType.Required ? t('mod_detail.support.required') : t('mod_detail.support.optional')}
                </small>
              </span>
              <Icon icon="solar:alt-arrow-right-linear" />
            </button>
          ))}
        </div>
      )}

      {/* Team Members Section */}
      {project.team_members.length > 0 && (
        <div className="look-mod-section">
          <SectionHeading size="sm">{t('mod_detail.team')} ({project.team_members.length})</SectionHeading>

          <div className="max-h-64 overflow-y-auto">
            {project.team_members.map((member, index) => (
              <button key={index} type="button" onClick={() => openExternalUrl(member.profile_url)} className="look-mod-link">
                <ModImage src={member.avatar_url} title={member.username} className="look-mod-img--sm" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{member.username}</span>
                  <small className="block truncate">{member.role}</small>
                </span>
                <Icon icon="solar:arrow-right-up-linear" />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Donate Section */}
      {hasDonations && (
        <div className="look-mod-section">
          <SectionHeading size="sm">{t('mod_detail.support')}</SectionHeading>

          <div>
            {project.donation_urls.map((donation, index) => (
              <LinkItem
                key={index}
                icon={getDonationIcon(donation.platform)}
                label={donation.platform}
                url={donation.url}
              />
            ))}
          </div>
        </div>
      )}

      {/* Links Section */}
      {hasLinks && (
        <div className="look-mod-section">
          <SectionHeading size="sm">{t('mod_detail.links_title')}</SectionHeading>

          <div>
            <LinkItem
              icon="solar:global-linear"
              label={t('mod_detail.links.website')}
              url={project.links.website}
            />
            <LinkItem
              icon="solar:code-linear"
              label={t('mod_detail.links.source_code')}
              url={project.links.source}
            />
            <LinkItem
              icon="solar:bug-linear"
              label={t('mod_detail.links.issue_tracker')}
              url={project.links.issues}
            />
            <LinkItem
              icon="solar:book-2-linear"
              label={t('mod_detail.links.wiki')}
              url={project.links.wiki}
            />
            <LinkItem
              icon="ic:baseline-discord"
              label={t('mod_detail.links.discord')}
              url={project.links.discord}
            />
          </div>
        </div>
      )}

      {/* Details Section */}
      <div className="look-mod-section">
        <SectionHeading size="sm">{t('mod_detail.details')}</SectionHeading>

        <dl className="look-mod-dl">
          {project.license && (
            <div>
              <dt>{t('mod_detail.license')}</dt>
              <dd>
                {project.license.url ? (
                  <button type="button" onClick={handleOpenLicense}>{project.license.name}</button>
                ) : (
                  project.license.name
                )}
              </dd>
            </div>
          )}
          <div>
            <dt>{t('mod_detail.created')}</dt>
            <dd>{formatDate(project.date_created)}</dd>
          </div>
          <div>
            <dt>{t('mod_detail.updated')}</dt>
            <dd>{formatDate(project.date_modified)}</dd>
          </div>
          <div>
            <dt>{t('mod_detail.type')}</dt>
            <dd>{projectTypeKey(project.project_type) ? t(projectTypeKey(project.project_type)!) : project.project_type}</dd>
          </div>
          <div>
            <dt>{t('mod_detail.project_id')}</dt>
            <dd className="select-text">{project.id}</dd>
          </div>
        </dl>
      </div>
    </div>
  );
}
