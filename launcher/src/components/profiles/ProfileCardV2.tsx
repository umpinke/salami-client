"use client";

import type React from "react";
import { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";

import type { Profile } from "../../types/profile";
import { ProfileIconV2 } from "./ProfileIconV2";
import { ProfileMenu, menuBelow } from "./ProfileMenu";
import { toast } from "react-hot-toast";
import type { ContextMenuItem } from "../ui/SettingsContextMenu";
import { Icon } from "@iconify/react";
import { useProfileSettingsStore } from "../../store/profile-settings-store";
import { useProfileDuplicateStore } from "../../store/profile-duplicate-store";
import { useThemeStore } from "../../store/useThemeStore";
import { useGlobalModal } from "../../hooks/useGlobalModal";
import { ExportProfileModal } from "./ExportProfileModal";
import { ShareProfileModal } from "../../features/shares/ShareProfileModal";
import { useProfileLaunch } from "../../hooks/useProfileLaunch.tsx";
import { Tooltip } from "../ui/Tooltip";
import { useProfileStore } from "../../store/profile-store";
import { useMinecraftAuthStore } from "../../store/minecraft-auth-store";
import { usePlayerAvatar } from "../../hooks/usePlayerAvatar";
import { parseMotdToHtml } from "../../utils/motd-utils";
import { useTranslation } from "react-i18next";
import { usePinnedProfilesStore } from "../../store/usePinnedProfilesStore";
import { useResolvedLoaderVersion } from "../../hooks/useResolvedLoaderVersion";

// Custom JSX component for tooltip content
function StandardVersionTooltipContent() {
  const { t } = useTranslation();
  return (
    <div className="space-y-3">
      <div className="text-left">
        <div className="text-sm leading-relaxed text-white">
          {t('profiles.card.standardVersionInfo')}
        </div>
      </div>
      <div className="flex items-start gap-2">
        <Icon icon="solar:lightbulb-bold" className="text-yellow-400 text-base flex-shrink-0" />
        <div className="text-gray-300 text-xs leading-snug italic">
          <span className="text-yellow-300 font-medium">{t('profiles.card.tip')}:</span> {t('profiles.card.createOwnProfiles')}
        </div>
      </div>
    </div>
  );
}

interface ProfileCardV2Props {
  profile: Profile;
  /** band = groß im roten Band · grid = ruhige Zeile · list = dichte Zeile mit Loader-Version · compact = Kachel */
  layoutMode?: "band" | "list" | "grid" | "compact";
  /** Dieses Profil steht gerade im Band. */
  selected?: boolean;
  onSelect?: (profile: Profile) => void;
  onMods?: (profile: Profile) => void;
  onDelete?: (profileId: string, profileName: string) => void;
  onOpenFolder?: (profile: Profile) => void;
}

/** Ein Profil auf der Seite „Profile“. Aussehen: `schnitt-profil…` in themes/looks/anschnitt/profile.css. */
export function ProfileCardV2({
  profile,
  layoutMode = "grid",
  selected = false,
  onSelect,
  onMods,
  onDelete,
  onOpenFolder,
}: ProfileCardV2Props) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { openContextMenuId, setOpenContextMenuId } = useThemeStore();

  const [isContextMenuOpen, setIsContextMenuOpen] = useState(false);
  const contextMenuId = `profile-${profile.id}${layoutMode === "band" ? "-band" : ""}`;
  const [contextMenuPosition, setContextMenuPosition] = useState({ x: 0, y: 0 });
  const settingsButtonRef = useRef<HTMLButtonElement>(null);

  const { isPinned, togglePin } = usePinnedProfilesStore();
  const pinned = isPinned(profile.id);

  const { openModal } = useProfileSettingsStore();
  const { openModal: openDuplicateModal } = useProfileDuplicateStore();
  const { showModal, hideModal } = useGlobalModal();
  const resolvedLoaderVersion = useResolvedLoaderVersion(profile);

  // Konto, mit dem dieses Profil immer startet
  const accounts = useMinecraftAuthStore((state) => state.accounts);
  const preferredAccount = profile.preferred_account_id
    ? accounts.find((acc) => acc.id === profile.preferred_account_id)
    : null;
  const preferredAccountAvatarUrl = usePlayerAvatar({ uuid: preferredAccount?.id, overlay: true });

  // Settings context menu items
  const contextMenuItems: ContextMenuItem[] = [
    {
      id: "edit",
      label: t('profiles.editProfile'),
      icon: "solar:settings-linear",
      onClick: (profile) => {
        console.log("Edit Profile clicked for:", profile.name);
        openModal(profile);
      },
    },
    {
      id: "duplicate",
      label: t('profiles.duplicate'),
      icon: "solar:copy-linear",
      onClick: (profile) => {
        console.log("Duplicate Profile clicked for:", profile.name);
        openDuplicateModal(profile);
      },
    },
    {
      id: "share",
      label: t('salami.shares.menu'),
      icon: "solar:share-linear",
      onClick: (profile) => {
        const id = `share-profile-${profile.id}`;
        showModal(id, <ShareProfileModal profile={profile} onClose={() => hideModal(id)} />);
      },
    },
    {
      id: "export",
      label: t('profiles.export'),
      icon: "solar:download-linear",
      onClick: (profile) => {
        showModal(`export-profile-${profile.id}`, (
          <ExportProfileModal
            profile={profile}
            isOpen={true}
            onClose={() => hideModal(`export-profile-${profile.id}`)}
          />
        ));
      },
    },
    {
      id: "open-folder",
      label: t('profiles.openFolder'),
      icon: "solar:folder-linear",
      onClick: (profile) => {
        if (onOpenFolder) {
          onOpenFolder(profile);
        } else {
          toast.success(t('profiles.toast.opening_folder', { name: profile.name }));
          console.log("Opening folder for profile:", profile.name);
        }
      },
    },
    ...(profile.modpack_info?.source ? [{
      id: "switch_modpack",
      label: t('profiles.modpackVersions'),
      icon: "solar:refresh-circle-linear",
      onClick: (profile) => {
        console.log("Switch modpack version for profile:", profile.name);
        if (profile.modpack_info?.source) {
          // Import ModpackVersionsModal dynamically to avoid circular imports
          import("../modals/ModpackVersionsModal").then(({ ModpackVersionsModal }) => {
            showModal(`modpack-versions-${profile.id}`, (
              <ModpackVersionsModal
                isOpen={true}
                onClose={() => hideModal(`modpack-versions-${profile.id}`)}
                versions={null}
                modpackName={profile.name}
                profileId={profile.id}
                onSwitchComplete={async () => {
                  console.log("Modpack version switched successfully for:", profile.name);
                  // Refresh profiles to ensure the profile prop is updated
                  try {
                    const { fetchProfiles } = useProfileStore.getState();
                    await fetchProfiles();
                  } catch (err) {
                    console.error("Failed to refresh profiles after modpack switch:", err);
                  }
                }}
              />
            ));
          });
        }
      },
    }] : []),
    {
      id: "delete",
      label: t('profiles.delete'),
      icon: "solar:trash-bin-trash-linear",
      destructive: true,
      separator: true, // Trennstrich vor Delete
      onClick: (profile) => {
        if (onDelete) {
          onDelete(profile.id, profile.name);
        } else {
          toast.error(t('profiles.toast.delete_fallback', { name: profile.name }));
          console.log("Deleting profile:", profile.name);
        }
      },
    },
  ];

  const { isLaunching, statusMessage, handleLaunch } = useProfileLaunch({
    profileId: profile.id,
    onLaunchError: (error) => {
      console.error("Profile launch error:", error);
    },
  });

  // Close this menu if another context menu opens globally
  useEffect(() => {
    if (openContextMenuId && openContextMenuId !== contextMenuId && isContextMenuOpen) {
      setIsContextMenuOpen(false);
    }
  }, [openContextMenuId, contextMenuId, isContextMenuOpen]);

  // Format last played date
  const formatLastPlayed = (lastPlayed: string | null): string => {
    if (!lastPlayed) return t('profiles.card.neverPlayed');

    const date = new Date(lastPlayed);
    const now = new Date();
    const diffInMs = now.getTime() - date.getTime();
    const diffInMinutes = Math.floor(diffInMs / (1000 * 60));
    const diffInHours = Math.floor(diffInMinutes / 60);
    const diffInDays = Math.floor(diffInHours / 24);
    const diffInWeeks = Math.floor(diffInDays / 7);
    const diffInMonths = Math.floor(diffInDays / 30);
    const diffInYears = Math.floor(diffInDays / 365);

    if (diffInMinutes < 1) return t('profiles.card.justNow');
    if (diffInMinutes < 60) return t('profiles.card.minutesAgo', { count: diffInMinutes });
    if (diffInHours < 24) return t('profiles.card.hoursAgo', { count: diffInHours });
    if (diffInDays < 7) return t('profiles.card.daysAgo', { count: diffInDays });
    if (diffInWeeks < 4) return t('profiles.card.weeksAgo', { count: diffInWeeks });
    if (diffInMonths < 12) return t('profiles.card.monthsAgo', { count: diffInMonths });

    return t('profiles.card.yearsAgo', { count: diffInYears });
  };

  const openMenuAt = (position: { x: number; y: number }) => {
    setContextMenuPosition(position);
    setIsContextMenuOpen(true);
    setOpenContextMenuId(contextMenuId);
  };

  const closeMenu = () => {
    setIsContextMenuOpen(false);
    setOpenContextMenuId(null);
  };

  const openProfile = () => {
    if (onMods) onMods(profile);
    else navigate(`/profilesv2/${profile.id}`);
  };

  const band = layoutMode === "band";
  const loaderLabel =
    profile.loader === "vanilla"
      ? "Vanilla"
      : `${(profile.loader ?? "").charAt(0).toUpperCase()}${(profile.loader ?? "").slice(1)}`;
  const loaderVersion =
    profile.loader !== "vanilla"
      ? (resolvedLoaderVersion?.version || profile.loader_version || "").replace(/\s*\(stable\)\s*$/i, "")
      : "";
  const lastPlayed = isLaunching ? statusMessage || t('profiles.card.starting') : formatLastPlayed(profile.last_played);
  const playTitle = isLaunching ? t('profiles.stopPlaying') : t('profiles.startPlaying');
  const nameNode = <span dangerouslySetInnerHTML={{ __html: parseMotdToHtml(profile.name) }} />;

  const tool = (label: string, icon: string, onClick: () => void, pressed?: boolean) => (
    <button type="button" title={label} aria-label={label} aria-pressed={pressed} onClick={onClick}>
      <Icon icon={icon} />
    </button>
  );
  const pinTool = tool(
    pinned ? t('profiles.card.unpin') : t('profiles.card.pin'),
    pinned ? "solar:pin-bold" : "solar:pin-linear",
    () => togglePin(profile.id),
    pinned,
  );
  const menuTool = (
    <button
      type="button"
      ref={settingsButtonRef}
      onClick={(e) => (isContextMenuOpen ? closeMenu() : openMenuAt(menuBelow(e.currentTarget)))}
      title={t('profiles.profileOptions')}
      aria-label={t('profiles.profileOptions')}
      aria-haspopup="menu"
      aria-expanded={isContextMenuOpen}
      data-action="settings"
    >
      <Icon icon="solar:menu-dots-bold" />
    </button>
  );
  const menu = (
    <ProfileMenu
      profile={profile}
      isOpen={isContextMenuOpen}
      position={contextMenuPosition}
      items={contextMenuItems}
      onClose={closeMenu}
      triggerButtonRef={settingsButtonRef}
    />
  );
  const account = preferredAccount && (
    <Tooltip content={t('profiles.launchWith', { account: preferredAccount.username })}>
      <span className="schnitt-profil-konto">
        {preferredAccountAvatarUrl && <img src={preferredAccountAvatarUrl} alt="" />}
        <span>{preferredAccount.username}</span>
      </span>
    </Tooltip>
  );
  const standardMark = (label?: string) =>
    profile.is_standard_version && (
      <Tooltip content={<StandardVersionTooltipContent />}>
        <span className="schnitt-profil-marke">
          <Icon icon="solar:star-linear" />
          {label}
        </span>
      </Tooltip>
    );

  if (band) {
    const length = profile.name.length;
    return (
      <div className="schnitt-profil-band">
        <h2 data-size={length <= 5 ? "xl" : length <= 9 ? "l" : length <= 20 ? "m" : "s"} title={profile.name}>
          {nameNode}
        </h2>
        <p aria-live="polite">
          <span>{t("schnitt.play.version", { version: profile.game_version, loader: loaderLabel })}</span>
          <span>{lastPlayed}</span>
          {standardMark("Salami")}
          {account}
        </p>
        <div className="schnitt-profil-aktionen">
          <button
            type="button"
            className={`schnitt-pill schnitt-pill--lg ${isLaunching ? "schnitt-profil-stopp" : ""}`}
            onClick={() => handleLaunch()}
            title={playTitle}
          >
            {isLaunching && <Icon icon="solar:stop-bold" />}
            {isLaunching ? t('profiles.stop') : t('profiles.play')}
          </button>
          <button type="button" className="schnitt-pill" onClick={openProfile}>
            {t("schnitt.profiles.open")}
          </button>
          <span className="schnitt-tools">
            {pinTool}
            {tool(t('profiles.editProfile'), "solar:settings-linear", () => openModal(profile))}
            {menuTool}
          </span>
        </div>
        {menu}
      </div>
    );
  }

  return (
    <div
      data-layout={layoutMode}
      data-selected={selected || undefined}
      data-menu={isContextMenuOpen || undefined}
      className={`schnitt-profil ${layoutMode === "compact" ? "schnitt-karte" : "schnitt-row"}`}
      onClick={(e) => {
        if (!(e.target as Element).closest(".schnitt-profil-tools")) onSelect?.(profile);
      }}
      onDoubleClick={(e) => {
        if (!(e.target as Element).closest(".schnitt-profil-tools")) openProfile();
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        openMenuAt({ x: e.clientX, y: e.clientY });
      }}
    >
      <ProfileIconV2 profile={profile} size="sm" className="schnitt-profil-bild" />
      <div className="schnitt-profil-name">
        <h3>
          <button type="button" aria-pressed={selected} title={profile.name}>
            {nameNode}
          </button>
        </h3>
        {standardMark()}
        {account}
      </div>
      <span className="schnitt-profil-version">
        {profile.game_version}
        <span>
          {loaderLabel}
          {layoutMode === "list" && loaderVersion ? ` ${loaderVersion}` : ""}
        </span>
      </span>
      <span className="schnitt-profil-zeit" title={lastPlayed}>{lastPlayed}</span>
      <div className="schnitt-tools schnitt-profil-tools">
        {pinTool}
        {tool(t("schnitt.profiles.open"), "solar:box-linear", openProfile)}
        {menuTool}
        <button
          type="button"
          className="schnitt-profil-start"
          data-running={isLaunching || undefined}
          title={playTitle}
          aria-label={`${isLaunching ? t('profiles.stop') : t('profiles.play')}: ${profile.name}`}
          onClick={() => handleLaunch()}
        >
          <Icon icon={isLaunching ? "solar:stop-bold" : "solar:play-linear"} />
        </button>
      </div>
      {menu}
    </div>
  );
}
