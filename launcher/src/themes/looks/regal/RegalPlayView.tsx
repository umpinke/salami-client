import { Icon } from "@iconify/react";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { MainLaunchButton } from "../../../components/launcher/MainLaunchButton";
import { PlayerRig } from "../../../components/launcher/PlayerRig";
import { ProfileIconV2 } from "../../../components/profiles/ProfileIconV2";
import { useProfileLaunch } from "../../../hooks/useProfileLaunch";
import { useResolvedLoaderVersion } from "../../../hooks/useResolvedLoaderVersion";
import { cn } from "../../../lib/utils";
import { useProfileWizardStore } from "../../../store/profile-wizard-store";
import type { Profile } from "../../../types/profile";
import { formatRelativeTime } from "../../../utils/format-relative-time";
import type { LookPlayViewProps } from "../types";

const JUMP_COUNT = 3;
const LOADER_NAMES: Record<string, string> = {
  vanilla: "Vanilla",
  fabric: "Fabric",
  quilt: "Quilt",
  forge: "Forge",
  neoforge: "NeoForge",
};

const loaderName = (profile: Profile) => LOADER_NAMES[profile.loader] ?? profile.loader;
const plainName = (profile: Profile) => profile.name.replace(/§./g, "");
const lastPlayedTime = (profile: Profile) => profile.last_played ?? profile.created ?? "";

/** Eine Zeile „Weiterspielen“: Bild, Name, Loader + Version · zuletzt gespielt, Spielen/Stoppen. */
function JumpRow({ profile }: { profile: Profile }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { isLaunching, statusMessage, handleLaunch } = useProfileLaunch({ profileId: profile.id });

  return (
    <div className="regal-jump-row" onClick={() => navigate(`/profilesv2/${profile.id}`)}>
      <span className="regal-avatar">
        <ProfileIconV2 profile={profile} size="sm" />
      </span>
      <div className="regal-jump-text">
        <b title={plainName(profile)}>{plainName(profile)}</b>
        <span>
          {isLaunching && statusMessage ? (
            statusMessage
          ) : (
            <>
              {loaderName(profile)} {profile.game_version}
              <i className="regal-bullet" aria-hidden="true" />
              {profile.last_played ? formatRelativeTime(profile.last_played) : t("regal.play.never")}
            </>
          )}
        </span>
      </div>
      <div className="regal-jump-actions">
        <button
          type="button"
          className={cn("regal-btn", isLaunching ? "regal-btn--danger" : "regal-btn--accent")}
          onClick={(event) => {
            event.stopPropagation();
            handleLaunch();
          }}
        >
          <Icon icon={isLaunching ? "solar:stop-circle-linear" : "solar:play-bold"} />
          {isLaunching ? t("profiles.stop") : t("profiles.play")}
        </button>
      </div>
    </div>
  );
}

/** Kachel in der Bibliothek: Bild, Name, Spielen-Symbol; darunter „Gespielt vor …“. */
function LibraryCard({ profile, first }: { profile: Profile; first: boolean }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { isLaunching, handleLaunch } = useProfileLaunch({ profileId: profile.id });

  return (
    <div className="regal-lib-card" onClick={() => navigate(`/profilesv2/${profile.id}`)}>
      <span className="regal-avatar">
        <ProfileIconV2 profile={profile} size="sm" />
      </span>
      <b className="regal-lib-name" title={plainName(profile)}>
        {plainName(profile)}
      </b>
      <button
        type="button"
        className={cn("regal-icon-btn", isLaunching ? "regal-icon-btn--danger" : first && "regal-icon-btn--accent")}
        aria-label={isLaunching ? t("profiles.stop") : t("profiles.play")}
        title={isLaunching ? t("profiles.stop") : t("profiles.play")}
        onClick={(event) => {
          event.stopPropagation();
          handleLaunch();
        }}
      >
        <Icon icon={isLaunching ? "solar:stop-circle-linear" : "solar:play-bold"} />
      </button>
      <span className="regal-lib-meta">
        <Icon icon="solar:clock-circle-linear" />
        {profile.last_played ? t("regal.play.played", { time: formatRelativeTime(profile.last_played) }) : t("regal.play.never")}
      </span>
    </div>
  );
}

/**
 * Startseite des Looks „Regal“: oben das gewählte Profil als breite Karte (Bild, Name, Version,
 * Start-Knopf, kleine Figur), darunter „Weiterspielen“ als Liste und die „Bibliothek“ als Raster.
 * Gestartet wird über `MainLaunchButton` bzw. `useProfileLaunch` je Zeile.
 */
export function RegalPlayView({ profiles, selectedProfile, versions, onVersionChange, playerName }: LookPlayViewProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const openProfileWizard = useProfileWizardStore((state) => state.openModal);
  const resolvedLoader = useResolvedLoaderVersion(selectedProfile);

  const sorted = useMemo(
    () => [...profiles].sort((a, b) => lastPlayedTime(b).localeCompare(lastPlayedTime(a))),
    [profiles],
  );
  const jump = sorted.filter((profile) => profile.last_played).slice(0, JUMP_COUNT);

  const modCount = selectedProfile ? selectedProfile.mod_count ?? selectedProfile.mods?.length ?? 0 : 0;
  // Gespeicherte Fabric-/Quilt-Versionen enden auf „ (stable)“ – das gehört nicht in die Anzeige
  const loaderVersion =
    selectedProfile && selectedProfile.loader !== "vanilla"
      ? (resolvedLoader?.version ?? selectedProfile.loader_version)?.replace(/\s*\(.*\)$/, "") || null
      : null;

  if (versions.length === 0 || !selectedProfile) {
    return (
      <div className="regal-home">
        <section className="regal-empty">
          <Icon icon="solar:layers-minimalistic-linear" className="regal-empty-icon" />
          <h1>{playerName ? t("regal.play.welcome", { name: playerName }) : t("regal.play.welcome_anon")}</h1>
          <p>{t("salami.play.no_profile_hint")}</p>
          <button type="button" className="regal-btn regal-btn--accent regal-btn--lg" onClick={() => openProfileWizard(null)}>
            <Icon icon="solar:add-circle-linear" />
            {t("salami.play.create_profile")}
          </button>
        </section>
      </div>
    );
  }

  return (
    <div className="regal-home">
      <section className="regal-hero">
        <span className="regal-avatar regal-avatar--lg">
          <ProfileIconV2 profile={selectedProfile} size="lg" />
        </span>
        <div className="regal-hero-text">
          <span className="regal-hero-kicker">{t("regal.play.selected")}</span>
          <h1 title={plainName(selectedProfile)}>{plainName(selectedProfile)}</h1>
          <p>
            Minecraft {selectedProfile.game_version}
            <i className="regal-bullet" aria-hidden="true" />
            {loaderVersion ? `${loaderName(selectedProfile)} ${loaderVersion}` : loaderName(selectedProfile)}
            {modCount > 0 && (
              <>
                <i className="regal-bullet" aria-hidden="true" />
                {t("regal.play.mods", { count: modCount })}
              </>
            )}
          </p>
        </div>
        <div className="regal-hero-launch">
          <MainLaunchButton
            defaultVersion={selectedProfile.id}
            onVersionChange={onVersionChange}
            versions={versions}
            maxWidth="none"
          />
        </div>
        <div className="regal-hero-rig" aria-hidden="true">
          <div className="regal-rig">
            <PlayerRig playerName={playerName} showNametag={false} />
          </div>
        </div>
      </section>

      {jump.length > 0 && (
        <section className="regal-section">
          <h2 className="regal-h2">{t("regal.play.jump_in")}</h2>
          <div className="regal-jump">
            {jump.map((profile) => (
              <JumpRow key={profile.id} profile={profile} />
            ))}
          </div>
        </section>
      )}

      <section className="regal-section">
        <div className="regal-section-head">
          <h2 className="regal-h2">{t("regal.play.library")}</h2>
          <button type="button" className="regal-btn" onClick={() => navigate("/profiles")}>
            {t("regal.play.all_profiles")}
            <Icon icon="solar:alt-arrow-right-linear" />
          </button>
        </div>
        <div className="regal-lib">
          {sorted.map((profile, index) => (
            <LibraryCard key={profile.id} profile={profile} first={index === 0} />
          ))}
        </div>
      </section>
    </div>
  );
}
