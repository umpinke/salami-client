"use client";

import { useEffect } from "react";
import { ErrorMessage } from "../ui/ErrorMessage";
import { useMinecraftAuthStore } from "../../store/minecraft-auth-store";
import { useProfileStore } from "../../store/profile-store";
import { useThemeStore } from "../../store/useThemeStore";
import { useLook } from "../../themes/looks/registry";
import { OnlineCountBadge } from "../launcher/OnlineCountBadge";
import { SpecialQuestBadge } from "../quests/SpecialQuest";
import { RustBetaPlayCard } from "../rust-beta/RustBetaPlayCard";
import { RetroGridEffect } from "../effects/RetroGridEffect";
import {
  BACKGROUND_EFFECTS,
  useBackgroundEffectStore,
} from "../../store/background-effect-store";
// DISABLED: Snow effect (seasonal feature)
// import { SnowEffectToggle } from "../ui/SnowEffectToggle";
import { ToggleSwitch } from "../ui/ToggleSwitch";
import { useQualitySettingsStore } from "../../store/quality-settings-store";
import { isWebGLAvailable } from "../../lib/skin3d";
import { useLauncherTheme } from "../../hooks/useLauncherTheme";
import { setDiscordState } from "../../utils/discordRpc";
import { useTranslation } from "react-i18next";

export function PlayTab() {
  const { t } = useTranslation();
  const look = useLook();
  const {
    profiles,
    selectedProfile: storeSelectedProfile,
    loading,
    error: profilesError,
    setSelectedProfile,
  } = useProfileStore();

  const { activeAccount } = useMinecraftAuthStore();
  const { staticBackground, accentColor } = useThemeStore();
  const { currentEffect, customMediaUrl, customMediaHideEffects } = useBackgroundEffectStore();
  const shouldShowEffects = !(customMediaUrl && customMediaHideEffects);
  const { isThemeActive, selectedTheme } = useLauncherTheme();

  useEffect(() => { setDiscordState("Idling"); }, []);

  // Startseite nie ohne Profile lassen (z. B. wenn der Abgleich beim Start fehlschlug)
  useEffect(() => {
    if (profiles.length === 0) {
      void useProfileStore.getState().fetchProfiles();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!storeSelectedProfile && profiles.length > 0) {
      setSelectedProfile(profiles[0]);
    }
  }, [storeSelectedProfile, profiles, setSelectedProfile]);

  const handleVersionChange = (versionId: string) => {
    const profileToSelect = profiles.find((p) => p.id === versionId) || null;
    setSelectedProfile(profileToSelect);
  };

  const currentDisplayProfile =
    storeSelectedProfile || (profiles.length > 0 ? profiles[0] : null);

  const versions = profiles.map((profile) => ({
    id: profile.id,
    label: `${profile.name}`,
    icon: profile.loader === "vanilla" ? undefined : profile.loader,
    isCustom: profile.loader !== "vanilla",
    profileId: profile.id,
  }));


  return (
    <div className="flex h-full relative">
      <div className="flex-grow flex flex-col items-center justify-center relative z-15">
        {/* Only show RetroGrid effect if no theme background is active and effects are not hidden */}
        {currentEffect === BACKGROUND_EFFECTS.RETRO_GRID && shouldShowEffects && !(isThemeActive && selectedTheme?.backgroundImage) && (
          <RetroGridEffect
            renderMode="both"
            isAnimationEnabled={!staticBackground}
            customGridLineColor={`${accentColor.value}80`}
          />
        )}

        {/* Rust Beta unten links – nur wenn in den Einstellungen eingeschaltet */}
        <div className="absolute bottom-6 left-8 z-20">
          <RustBetaPlayCard />
        </div>

        {/* Special Quest und Online-Zähler unten rechts */}
        <div className="absolute bottom-6 right-8 z-20 flex items-center gap-5">
          {/* Special Quest (z. B. Weihnachten), nur solange eine läuft */}
          <SpecialQuestBadge />
          <OnlineCountBadge />
        </div>

        {/* <VersionInfo
          profileId={currentDisplayProfile?.id || ""}
          className="absolute top-6 left-6 z-10"
        /> */}

        {profilesError && !loading && (
          <div className="absolute left-10 top-6 z-20">
            <ErrorMessage message={profilesError || t('common.unknown_error')} />
          </div>
        )}

        <look.PlayView
          profiles={profiles}
          selectedProfile={currentDisplayProfile}
          versions={versions}
          onVersionChange={handleVersionChange}
          playerName={activeAccount?.minecraft_username || activeAccount?.username}
        />
      </div>
    </div>
  );
}
