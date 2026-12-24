"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@iconify/react";
import type { Profile } from "../../../types/profile";
import { useThemeStore } from "../../../store/useThemeStore";
import { SearchStyleInput } from "../../ui/Input";
import { Checkbox } from "../../ui/Checkbox";
import { gsap } from "gsap";
import { ProfileIcon } from "../ProfileIcon";
import { useMinecraftAuthStore } from "../../../store/minecraft-auth-store";
import { usePlayerAvatar } from "../../../hooks/usePlayerAvatar";
import type { MinecraftAccount } from "../../../types/minecraft";
import { useTranslation } from "react-i18next";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { toast } from "react-hot-toast";

interface GeneralSettingsTabProps {
  profile: Profile;
  editedProfile: Profile;
  updateProfile: (updates: Partial<Profile>) => void;
  onRefresh?: () => Promise<Profile>;
  onDelete?: () => void;
  isDeleting?: boolean;
}



export function GeneralSettingsTab({
  profile,
  editedProfile,
  updateProfile,
  onRefresh,
  onDelete,
  isDeleting,
}: GeneralSettingsTabProps) {
  const { t } = useTranslation();
  const accentColor = useThemeStore((state) => state.accentColor);
  const isBackgroundAnimationEnabled = useThemeStore(
    (state) => state.isBackgroundAnimationEnabled,
  );
  const tabRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLDivElement>(null);
  const accountRef = useRef<HTMLDivElement>(null);
  const { accounts } = useMinecraftAuthStore();

  useEffect(() => {
    if (isBackgroundAnimationEnabled) {
      if (tabRef.current) {
        gsap.fromTo(
          tabRef.current,
          { opacity: 0 },
          { opacity: 1, duration: 0.4, ease: "power2.out" },
        );
      }

      if (formRef.current) {
        gsap.fromTo(
          formRef.current.children,
          { opacity: 0, y: 20 },
          {
            opacity: 1,
            y: 0,
            duration: 0.4,
            stagger: 0.1,
            ease: "power2.out",
            delay: 0.2,
          },
        );
      }


    }
  }, [isBackgroundAnimationEnabled]);

  // Component for account avatar with caching
  function AccountAvatar({ account }: { account: MinecraftAccount }) {
    const avatarUrl = usePlayerAvatar({
      uuid: account.id,
      overlay: true,
    });

    if (!avatarUrl) {
      return null;
    }

    return (
      <img
        src={avatarUrl}
        alt={account.username}
        className="w-full h-full object-cover pixelated"
        style={{ imageRendering: 'pixelated' }}
        onError={(e) => {
          e.currentTarget.style.display = 'none';
        }}
      />
    );
  }

  const handleAccountSelect = (accountId: string | null) => {
    updateProfile({ preferred_account_id: accountId });
  };

  const handleCopyProfileId = async () => {
    try {
      await writeText(profile.id);
      toast.success(t('profiles.settings.profileIdCopied'));
    } catch (e) {
      console.error("Failed to copy profile ID:", e);
    }
  };

  return (
    <div ref={tabRef} className="space-y-6 select-none">
      <div ref={formRef} className="space-y-6">
        <div className="flex gap-6">
          <div className="flex-1 flex flex-col">
            <label className="look-set-title">
              {t('profiles.settings.profileName')}
            </label>
            <div className="flex items-center gap-4">
              <ProfileIcon
                profileId={profile.id}
                banner={profile.banner}
                profileName={profile.name}
                accentColor={accentColor.value}
                onSuccessfulUpdate={async () => {
                  try {
                    if (onRefresh) {
                      await onRefresh();
                    }
                  } catch (error) {
                    console.error("Failed to refresh profile after icon update:", error);
                  }
                }}
                className="w-12 h-12 flex-shrink-0"
              />
              <SearchStyleInput
                value={editedProfile.name}
                onChange={(e) => updateProfile({ name: e.target.value })}
                placeholder={t('profiles.settings.enterProfileName')}
                className="text-sm flex-1"
                disabled={profile.is_standard_version ? true : false}
              />
            </div>
          </div>

          <div className="flex-1 flex flex-col">
            <label className="look-set-title">
              {t('profiles.settings.group')}
            </label>
            <div className="flex h-12 items-center">
              <SearchStyleInput
                value={editedProfile.group || ""}
                onChange={(e) => updateProfile({ group: e.target.value || null })}
                placeholder={t('placeholders.group_name')}
                className="text-sm w-full"
                disabled={profile.is_standard_version ? true : false}
              />
            </div>
          </div>
        </div>

        {/* Shared Minecraft Folder Checkbox */}
        <div className="space-y-1">
          <Checkbox
            label={t('profiles.settings.useSharedFolder')}
            checked={editedProfile.use_shared_minecraft_folder ?? false}
            onChange={(event) => {
              const newValue = event.target.checked;
              updateProfile({
                use_shared_minecraft_folder: newValue
              });
            }}
            description={t('profiles.settings.sharedFolderDescription')}
            descriptionClassName="look-set-hint"
            size="lg"
          />
          <p className="look-set-hint look-set-indent">
            {t('profiles.settings.canChangeAnytime')}
          </p>
        </div>

        <div>
          <label className="look-set-title">
            {t('profiles.settings.quickPlayPath')}
          </label>
          <SearchStyleInput
            value={editedProfile.settings.quick_play_path || ""}
            onChange={(e) =>
              updateProfile({
                settings: {
                  ...editedProfile.settings,
                  quick_play_path: e.target.value || null
                }
              })
            }
            placeholder={t('profiles.settings.quickPlayPlaceholder')}
            className="text-sm"
          />
          <p className="look-set-hint mt-2">
            {t('profiles.settings.quickPlayDescription')}
          </p>
        </div>

        <div ref={accountRef} className="space-y-3">
          <h3 className="look-set-title">
            {t('profiles.settings.preferredAccount')}
          </h3>
          
          {accounts.length > 0 ? (
            <div className="look-set-tiles">
              {accounts.map((account) => {
                const isSelected = editedProfile.preferred_account_id === account.id;
                
                return (
                  <button
                    key={account.id}
                    onClick={() => handleAccountSelect(isSelected ? null : account.id)}
                    aria-pressed={isSelected}
                    data-selected={isSelected || undefined}
                    className="look-option look-set-account"
                    title={`${account.username} (${account.id})`}
                  >
                    <span className="look-set-account-head">
                      <AccountAvatar account={account} />
                    </span>
                    <span className="truncate">{account.username}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="look-set-hint">
              {t('profiles.settings.noAccountsFound')}
            </div>
          )}
        </div>

        {/* Profile ID — discreet, click to copy */}
        <div>
          <button
            type="button"
            onClick={handleCopyProfileId}
            title={t('profiles.settings.copyProfileId')}
            className="look-set-id"
          >
            <Icon icon="solar:copy-linear" />
            <span>
              {profile.id}
            </span>
          </button>
        </div>

      </div>


    </div>
  );
}
