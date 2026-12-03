import { Icon } from "@iconify/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "react-hot-toast";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { MainLaunchButton } from "../../../components/launcher/MainLaunchButton";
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
import { useMinecraftPanorama, useRecentScreenshots, useUserImage } from "../look-images";
import { PanoramaCube } from "../PanoramaCube";
import type { LookPlayViewProps } from "../types";
import { useThemeStore } from "../../../store/useThemeStore";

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
    <div className="pano-picker" ref={ref}>
      <button
        type="button"
        className={cn("pano-picker-current", open && "is-open")}
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="listbox"
        aria-expanded={open}
        title={t("pano.play.pick")}
      >
        <span className="pano-picker-icon">
          <ProfileIconV2 profile={selected} size="md" />
        </span>
        <span className="pano-picker-text">
          <b title={plainName(selected)}>{plainName(selected)}</b>
          <span>{detail}</span>
        </span>
        <Icon icon="solar:alt-arrow-down-linear" className="pano-picker-chevron" />
      </button>
      {open && (
        <ul className="pano-picker-menu" role="listbox">
          {profiles.map((profile) => (
            <li key={profile.id}>
              <button
                type="button"
                role="option"
                aria-selected={profile.id === selected.id}
                className={cn("pano-picker-option", profile.id === selected.id && "is-selected")}
                onClick={() => {
                  onPick(profile.id);
                  setOpen(false);
                }}
              >
                <span className="pano-picker-option-icon">
                  <ProfileIconV2 profile={profile} size="sm" />
                </span>
                <span className="pano-picker-option-text">
                  <b>{plainName(profile)}</b>
                  <span>
                    {loaderName(profile)} {profile.game_version}
                  </span>
                </span>
                {profile.id === selected.id && <Icon icon="solar:check-read-linear" className="pano-picker-check" />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Eine Kachel „Zuletzt gespielt“: Bild, Name, Version – Klick öffnet das Profil, ▶ startet es. */
function RecentTile({ profile }: { profile: Profile }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { isLaunching, statusMessage, handleLaunch } = useProfileLaunch({ profileId: profile.id });

  return (
    <div className="pano-recent" onClick={() => navigate(`/profilesv2/${profile.id}`)}>
      <span className="pano-recent-icon">
        <ProfileIconV2 profile={profile} size="sm" />
      </span>
      <span className="pano-recent-text">
        <b title={plainName(profile)}>{plainName(profile)}</b>
        <span>
          {isLaunching && statusMessage
            ? statusMessage
            : profile.last_played
              ? formatRelativeTime(profile.last_played)
              : t("pano.play.never")}
        </span>
      </span>
      <button
        type="button"
        className={cn("pano-recent-play", isLaunching && "is-running")}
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
      title: update ? t("pano.news.update", { version: update.version }) : t("pano.news.version", { version: version ?? "…" }),
      text: update ? t("pano.news.update_hint") : t("pano.news.up_to_date"),
      onClick: update ? runUpdate : undefined,
      badge: update ? t("pano.news.update_now") : null,
    },
    {
      key: "mods",
      image: images[1] ?? "/looks/panorama-news-2.jpg",
      title: t("pano.news.mods"),
      text: t("pano.news.mods_hint"),
      onClick: () => navigate("/mods"),
      badge: null,
    },
    {
      key: "skins",
      image: images[2] ?? "/looks/panorama-news-3.jpg",
      title: t("pano.news.skins"),
      text: t("pano.news.skins_hint"),
      onClick: () => navigate("/skins"),
      badge: null,
    },
  ];

  return (
    <div className="pano-news">
      {cards.map((card) => (
        <button
          key={card.key}
          type="button"
          className={cn("pano-news-card", !card.onClick && "is-static")}
          onClick={card.onClick}
          disabled={!card.onClick || (card.key === "version" && updating)}
        >
          <span className="pano-news-image" style={{ backgroundImage: `url("${card.image}")` }} aria-hidden="true">
            {card.badge && <span className="pano-news-badge">{card.badge}</span>}
          </span>
          <span className="pano-news-body">
            <b>{card.title}</b>
            <span>{card.text}</span>
          </span>
        </button>
      ))}
    </div>
  );
}

/**
 * Startseite des Looks „Panorama“: großes Landschaftsbild, darauf mittig die Profilwahl und der
 * breite Start-Knopf; darunter „Zuletzt gespielt“ und „Neuigkeiten“. Gestartet wird über
 * `MainLaunchButton` (dessen eigene Versionswahl blendet der Look aus – die Karte darüber ersetzt sie).
 */
export function PanoramaPlayView({ profiles, selectedProfile, versions, onVersionChange, playerName }: LookPlayViewProps) {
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
  const customImage = useUserImage(useThemeStore((state) => state.panoramaImage));
  const faces = useMinecraftPanorama(selectedProfile?.game_version);
  const screenshots = useRecentScreenshots(profiles, 3);
  const newsImages = [0, 1, 2].map((index) => screenshots[index] ?? faces?.[index]);

  return (
    <div className="pano-home">
      <section className="pano-hero">
        {/* eigenes Bild aus den Einstellungen, sonst das Minecraft-Panorama, sonst das mitgelieferte */}
        <div
          className="pano-hero-image"
          aria-hidden="true"
          style={customImage ? { backgroundImage: `url("${customImage}")` } : faces ? { backgroundImage: "none" } : undefined}
        >
          {!customImage && faces && <PanoramaCube faces={faces} />}
        </div>
        <div className="pano-hero-center">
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
              <div className="pano-hero-launch">
                <MainLaunchButton
                  defaultVersion={selectedProfile.id}
                  onVersionChange={onVersionChange}
                  versions={versions}
                  maxWidth="none"
                />
              </div>
            </>
          ) : (
            <div className="pano-empty">
              <h1>{playerName ? t("pano.play.welcome", { name: playerName }) : t("pano.play.welcome_anon")}</h1>
              <p>{t("salami.play.no_profile_hint")}</p>
              <button type="button" className="pano-btn pano-btn--accent pano-btn--lg" onClick={() => openProfileWizard(null)}>
                <Icon icon="solar:add-circle-linear" />
                {t("salami.play.create_profile")}
              </button>
            </div>
          )}
        </div>
      </section>

      <div className="pano-below">
        {recent.length > 0 && (
          <section className="pano-section">
            <div className="pano-section-head">
              <h2 className="pano-h2">{t("pano.play.recent")}</h2>
              <button type="button" className="pano-link" onClick={() => navigate("/profiles")}>
                {t("pano.play.all_profiles")}
                <Icon icon="solar:alt-arrow-right-linear" />
              </button>
            </div>
            <div className="pano-recent-row">
              {recent.map((profile) => (
                <RecentTile key={profile.id} profile={profile} />
              ))}
            </div>
          </section>
        )}

        <section className="pano-section">
          <h2 className="pano-h2">{t("pano.play.news")}</h2>
          <NewsCards images={newsImages} />
        </section>
      </div>
    </div>
  );
}
