import { Icon } from "@iconify/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "react-hot-toast";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { MainLaunchButton } from "../../../components/launcher/MainLaunchButton";
import { PlayerRig } from "../../../components/launcher/PlayerRig";
import { ProfileIconV2 } from "../../../components/profiles/ProfileIconV2";
import { useProfileLaunch } from "../../../hooks/useProfileLaunch";
import { useResolvedLoaderVersion } from "../../../hooks/useResolvedLoaderVersion";
import { cn } from "../../../lib/utils";
import * as ConfigService from "../../../services/launcher-config-service";
import { checkUpdateAvailable, downloadAndInstallUpdate } from "../../../services/nrc-service";
import { useProfileWizardStore } from "../../../store/profile-wizard-store";
import type { Profile } from "../../../types/profile";
import type { UpdateInfo } from "../../../types/updater";
import { parseErrorMessage } from "../../../utils/error-utils";
import { formatRelativeTime } from "../../../utils/format-relative-time";
import { useMinecraftPanorama, useRecentScreenshots } from "../look-images";
import type { LookPlayViewProps } from "../types";

const RECENT_COUNT = 3;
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

/** Karte über dem Start-Knopf: gewähltes Profil, klappt zur Liste aller Profile auf. */
function ProfilePicker({
  profiles,
  selected,
  detail,
  onPick,
}: {
  profiles: Profile[];
  selected: Profile;
  detail: string;
  onPick: (profileId: string) => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  return (
    <div className="klas-picker" ref={ref}>
      <button
        type="button"
        className={cn("klas-picker-current", open && "is-open")}
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="listbox"
        aria-expanded={open}
        title={t("klas.play.pick")}
      >
        <span className="klas-picker-icon">
          <ProfileIconV2 profile={selected} size="md" />
        </span>
        <span className="klas-picker-text">
          <b title={plainName(selected)}>{plainName(selected)}</b>
          <span>{detail}</span>
        </span>
        <Icon icon="solar:alt-arrow-down-linear" className="klas-picker-chevron" />
      </button>
      {open && (
        <ul className="klas-picker-menu" role="listbox">
          {profiles.map((profile) => (
            <li key={profile.id}>
              <button
                type="button"
                role="option"
                aria-selected={profile.id === selected.id}
                className={cn("klas-picker-option", profile.id === selected.id && "is-selected")}
                onClick={() => {
                  onPick(profile.id);
                  setOpen(false);
                }}
              >
                <span className="klas-picker-option-icon">
                  <ProfileIconV2 profile={profile} size="sm" />
                </span>
                <span className="klas-picker-option-text">
                  <b>{plainName(profile)}</b>
                  <span>
                    {loaderName(profile)} {profile.game_version}
                  </span>
                </span>
                {profile.id === selected.id && <Icon icon="solar:check-read-linear" className="klas-picker-check" />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Eine Kachel „Zuletzt gespielt“: Bild, Name, zuletzt gespielt – Klick öffnet das Profil, ▶ startet es. */
function RecentTile({ profile }: { profile: Profile }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { isLaunching, statusMessage, handleLaunch } = useProfileLaunch({ profileId: profile.id });

  return (
    <div className="klas-recent" onClick={() => navigate(`/profilesv2/${profile.id}`)}>
      <span className="klas-recent-icon">
        <ProfileIconV2 profile={profile} size="sm" />
      </span>
      <span className="klas-recent-text">
        <b title={plainName(profile)}>{plainName(profile)}</b>
        <span>
          {isLaunching && statusMessage
            ? statusMessage
            : profile.last_played
              ? formatRelativeTime(profile.last_played)
              : t("klas.play.never")}
        </span>
      </span>
      <button
        type="button"
        className={cn("klas-recent-play", isLaunching && "is-running")}
        aria-label={isLaunching ? t("profiles.stop") : t("profiles.play")}
        title={isLaunching ? t("profiles.stop") : t("profiles.play")}
        onClick={(event) => {
          event.stopPropagation();
          handleLaunch();
        }}
      >
        <Icon icon={isLaunching ? "solar:stop-bold" : "solar:play-bold"} />
      </button>
    </div>
  );
}

/**
 * Drei Karten „Neuigkeiten“: Version bzw. Update, Mods und Skins – nur Echtes, keine erfundenen
 * Meldungen. Bilder: die eigenen Screenshots, sonst das Minecraft-Panorama, sonst mitgelieferte.
 */
function NewsCards({ images }: { images: (string | undefined)[] }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [version, setVersion] = useState<string | null>(null);
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const [updating, setUpdating] = useState(false);

  useEffect(() => {
    let cancelled = false;
    ConfigService.getAppVersion()
      .then((value) => !cancelled && setVersion(value))
      .catch(() => undefined);
    checkUpdateAvailable()
      .then((info) => !cancelled && setUpdate(info))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const runUpdate = async () => {
    if (updating) return;
    setUpdating(true);
    try {
      await toast.promise(downloadAndInstallUpdate(), {
        loading: t("header.update.downloading"),
        success: t("header.update.success"),
        error: (err) => t("header.update.failed", { error: parseErrorMessage(err) }),
      });
    } catch {
      // Meldung zeigt der Toast
    } finally {
      setUpdating(false);
    }
  };

  const cards = [
    {
      key: "version",
      image: images[0] ?? "/looks/panorama-news-1.jpg",
      title: update ? t("klas.news.update", { version: update.version }) : t("klas.news.version", { version: version ?? "…" }),
      text: update ? t("klas.news.update_hint") : t("klas.news.up_to_date"),
      onClick: update ? runUpdate : undefined,
      badge: update ? t("klas.news.update_now") : null,
    },
    {
      key: "mods",
      image: images[1] ?? "/looks/panorama-news-2.jpg",
      title: t("klas.news.mods"),
      text: t("klas.news.mods_hint"),
      onClick: () => navigate("/mods"),
      badge: null,
    },
    {
      key: "skins",
      image: images[2] ?? "/looks/panorama-news-3.jpg",
      title: t("klas.news.skins"),
      text: t("klas.news.skins_hint"),
      onClick: () => navigate("/skins"),
      badge: null,
    },
  ];

  return (
    <div className="klas-news">
      {cards.map((card) => (
        <button
          key={card.key}
          type="button"
          className={cn("klas-news-card", !card.onClick && "is-static")}
          onClick={card.onClick}
          disabled={!card.onClick || (card.key === "version" && updating)}
        >
          <span className="klas-news-image" style={{ backgroundImage: `url("${card.image}")` }} aria-hidden="true">
            {card.badge && <span className="klas-news-badge">{card.badge}</span>}
          </span>
          <span className="klas-news-body">
            <b>{card.title}</b>
            <span>{card.text}</span>
          </span>
          {card.onClick && <Icon icon="solar:alt-arrow-right-linear" className="klas-news-arrow" />}
        </button>
      ))}
    </div>
  );
}

/**
 * Startseite des Looks „Klassik“: links groß die eigene Spielfigur, darunter Profilwahl und breiter
 * Start-Knopf; rechts „Neuigkeiten“ als gestapelte Bildkarten, unten „Zuletzt gespielt“. Gestartet wird über
 * `MainLaunchButton` (dessen eigene Versionswahl blendet der Look aus – die Karte darüber ersetzt sie).
 */
export function KlassikPlayView({ profiles, selectedProfile, versions, onVersionChange, playerName }: LookPlayViewProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const openProfileWizard = useProfileWizardStore((state) => state.openModal);
  const resolvedLoader = useResolvedLoaderVersion(selectedProfile);

  const recent = useMemo(
    () =>
      [...profiles]
        .filter((profile) => profile.last_played)
        .sort((a, b) => lastPlayedTime(b).localeCompare(lastPlayedTime(a)))
        .slice(0, RECENT_COUNT),
    [profiles],
  );

  // Gespeicherte Fabric-/Quilt-Versionen enden auf „ (stable)“ – das gehört nicht in die Anzeige
  const loaderVersion =
    selectedProfile && selectedProfile.loader !== "vanilla"
      ? (resolvedLoader?.version ?? selectedProfile.loader_version)?.replace(/\s*\(.*\)$/, "") || null
      : null;

  const hasProfile = versions.length > 0 && !!selectedProfile;
  const faces = useMinecraftPanorama(selectedProfile?.game_version);
  const screenshots = useRecentScreenshots(profiles, 3);
  const newsImages = [0, 1, 2].map((index) => screenshots[index] ?? faces?.[index]);

  return (
    <div className="klas-home">
      <div className="klas-top">
        <section className="klas-stage">
          <div className="klas-stage-rig" aria-hidden="true">
            <div className="klas-rig">
              <PlayerRig playerName={playerName} showNametag={false} />
            </div>
          </div>
          <div className="klas-stage-launch">
            {hasProfile ? (
              <>
                <ProfilePicker
                  profiles={profiles}
                  selected={selectedProfile}
                  detail={`Minecraft ${selectedProfile.game_version} · ${
                    loaderVersion ? `${loaderName(selectedProfile)} ${loaderVersion}` : loaderName(selectedProfile)
                  }`}
                  onPick={onVersionChange}
                />
                <div className="klas-hero-launch">
                  <MainLaunchButton
                    defaultVersion={selectedProfile.id}
                    onVersionChange={onVersionChange}
                    versions={versions}
                    maxWidth="none"
                  />
                </div>
              </>
            ) : (
              <div className="klas-empty">
                <h1>{playerName ? t("klas.play.welcome", { name: playerName }) : t("klas.play.welcome_anon")}</h1>
                <p>{t("salami.play.no_profile_hint")}</p>
                <button type="button" className="klas-btn klas-btn--accent klas-btn--lg" onClick={() => openProfileWizard(null)}>
                  <Icon icon="solar:add-circle-linear" />
                  {t("salami.play.create_profile")}
                </button>
              </div>
            )}
          </div>
        </section>

        <aside className="klas-side" aria-label={t("klas.play.news")}>
          <NewsCards images={newsImages} />
        </aside>
      </div>

      {recent.length > 0 && (
        <section className="klas-section">
          <div className="klas-section-head">
            <h2 className="klas-h2">{t("klas.play.recent")}</h2>
            <button type="button" className="klas-link" onClick={() => navigate("/profiles")}>
              {t("klas.play.all_profiles")}
              <Icon icon="solar:alt-arrow-right-linear" />
            </button>
          </div>
          <div className="klas-recent-row">
            {recent.map((profile) => (
              <RecentTile key={profile.id} profile={profile} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
