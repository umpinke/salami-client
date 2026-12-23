"use client";

import { SettingsNote } from "../../ui/settings/SettingsNote";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Profile } from "../../../types/profile";
import { invoke } from "@tauri-apps/api/core";
import { Icon } from "@iconify/react";
import { useThemeStore } from "../../../store/useThemeStore";
import { Button } from "../../ui/buttons/Button";
import { gsap } from "gsap";
import { toast } from "react-hot-toast";
import * as ProfileService from "../../../services/profile-service";
import { parseErrorMessage } from "../../../utils/error-utils";
import type { NoriskModpacksConfig, NoriskPackDefinition } from "../../../types/noriskPacks";
import { PackPicker } from "../PackPicker";
import { loadPacks, usePacks } from "../../../hooks/usePacks";

interface NRCTabProps {
  profile: Profile;
  editedProfile: Profile;
  updateProfile: (updates: Partial<Profile>) => void;
  onRefresh?: () => Promise<Profile>;
}

export function NRCTab({
  profile,
  editedProfile,
  updateProfile,
  onRefresh,
}: NRCTabProps) {
  const { t } = useTranslation();
  const { packs: noriskPacks, loading } = usePacks();
  const [packCompatibilityWarning, setPackCompatibilityWarning] = useState<string | null>(null);
  const [showYellowWarning, setShowYellowWarning] = useState(false);
  const [checkingCompatibility, setCheckingCompatibility] = useState(false);
  const [isRepairing, setIsRepairing] = useState(false);
  const accentColor = useThemeStore((state) => state.accentColor);
  const isBackgroundAnimationEnabled = useThemeStore(
    (state) => state.isBackgroundAnimationEnabled,
  );
  const tabRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isBackgroundAnimationEnabled && tabRef.current) {
      gsap.fromTo(
        tabRef.current,
        { opacity: 0 },
        { opacity: 1, duration: 0.4, ease: "power2.out" },
      );
    }
  }, [isBackgroundAnimationEnabled]);


  const selectedPackId = editedProfile.selected_norisk_pack_id || "";

  // Check pack compatibility when selection changes
  useEffect(() => {
    const checkPackCompatibility = async () => {
      if (!editedProfile.selected_norisk_pack_id || editedProfile.selected_norisk_pack_id === "") {
        setPackCompatibilityWarning(null);
        setShowYellowWarning(false);
        return;
      }

      setCheckingCompatibility(true);
      setPackCompatibilityWarning(null);
      setShowYellowWarning(false);

      try {
        // Get resolved packs with all mods
        const resolvedPacks = await loadPacks();

        // Check if the selected pack has NoRisk Client mods
        if (!resolvedPacks[editedProfile.selected_norisk_pack_id]) {
          setShowYellowWarning(true);
          return;
        }
      } catch (err) {
        console.warn("Failed to check pack compatibility:", err);
        setShowYellowWarning(true);
      } finally {
        setCheckingCompatibility(false);
      }
    };

    checkPackCompatibility();
  }, [editedProfile.selected_norisk_pack_id]);

  const handleRepair = async () => {
    try {
      setIsRepairing(true);
      await ProfileService.repairProfile(profile.id);
      toast.success(t('profiles.repair_success'));
    } catch (err) {
      console.error("Failed to repair profile:", err);
      const errorMessage = parseErrorMessage(err);
      toast.error(t('profiles.repair_failed', { error: errorMessage }));
    } finally {
      setIsRepairing(false);
    }
  };

  return (
    <div ref={tabRef} className="space-y-6 select-none">
      <div className="space-y-6">


        {/* NoRisk Pack Selection */}
        <div className="space-y-3">
          <div className="space-y-2">
            <label className="look-set-title">
              {t('nrc.info_title')}
            </label>
            <p className="look-set-hint">
              {t('nrc.info_description')}
            </p>
          </div>
          {(
            <>
              <PackPicker
                label={t('nrc.pack_label')}
                packs={noriskPacks}
                value={editedProfile.selected_norisk_pack_id || null}
                onChange={(packId) => updateProfile({ selected_norisk_pack_id: packId })}
                loading={loading}
              />

              {/* Show warning or description */}
              {showYellowWarning ? (
                <div>
                  <SettingsNote tone="warning">{t('nrc.incompatible_warning')}</SettingsNote>
                </div>
              ) : editedProfile.selected_norisk_pack_id === null || editedProfile.selected_norisk_pack_id === "" ? (
                <div>
                  <SettingsNote tone="warning">{t('nrc.no_features_warning')}</SettingsNote>
                </div>
              ) : (
                editedProfile.selected_norisk_pack_id && noriskPacks[editedProfile.selected_norisk_pack_id] && (
                  <div>
                    <p className="look-set-hint">
                      {noriskPacks[editedProfile.selected_norisk_pack_id].description}
                    </p>
                  </div>
                )
              )}

              {/* Compatibility Checking */}
              {checkingCompatibility && (
                <div className="look-set-wait">
                  <Icon
                    icon="svg-spinners:ring-resize"
                    className="w-4 h-4"
                  />
                  <span className="text-sm font-minecraft">
                    {t('nrc.checking_compatibility')}
                  </span>
                </div>
              )}

              {/* Compatibility Warning */}
              {packCompatibilityWarning && (
                <SettingsNote tone="error">{packCompatibilityWarning}</SettingsNote>
              )}
            </>
          )}
        </div>

        {/* Repair Profile Section */}
        <div className="space-y-3">
          <label className="look-set-title">
            {t('nrc.repair_title')}
          </label>
          <div className="flex flex-col items-start gap-3">
            <p className="look-set-hint">
              {t('nrc.repair_description')}
            </p>
            <Button
              onClick={handleRepair}
              disabled={isRepairing}
              variant="secondary"
              icon={
                isRepairing ? (
                  <Icon
                    icon="svg-spinners:ring-resize"
                    className="w-4 h-4"
                  />
                ) : (
                  <Icon icon="solar:shield-check-linear" className="w-4 h-4" />
                )
              }
              size="sm"
                    className="text-sm"
            >
              {isRepairing ? t('nrc.repairing') : t('nrc.repair')}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
