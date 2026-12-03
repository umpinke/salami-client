import { Icon } from "@iconify/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "react-hot-toast";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { MainLaunchButton } from "../../../components/launcher/MainLaunchButton";
import { PlayerRig } from "../../../components/launcher/PlayerRig";
import { useFriendsStore } from "../../../features/friends/friends-store";
import { useResolvedLoaderVersion } from "../../../hooks/useResolvedLoaderVersion";
import { cn } from "../../../lib/utils";
import * as ConfigService from "../../../services/launcher-config-service";
import { checkUpdateAvailable, downloadAndInstallUpdate } from "../../../services/nrc-service";
import { useProfileWizardStore } from "../../../store/profile-wizard-store";
import type { Profile } from "../../../types/profile";
import type { UpdateInfo } from "../../../types/updater";
import { parseErrorMessage } from "../../../utils/error-utils";
import { formatRelativeTime } from "../../../utils/format-relative-time";
import type { LookPlayViewProps } from "../types";

const RECENT_COUNT = 4;
const NOTE_LINES = 3;
const LOADER_NAMES: Record<string, string> = {
  vanilla: "Vanilla",
  fabric: "Fabric",
  quilt: "Quilt",
  forge: "Forge",
  neoforge: "NeoForge",
};
const LOADER_ICONS: Record<string, string> = {
  vanilla: "solar:box-minimalistic-linear",
  fabric: "solar:layers-linear",
  quilt: "solar:layers-linear",
  forge: "solar:sledgehammer-linear",
  neoforge: "solar:sledgehammer-linear",
};

const loaderName = (profile: Profile) => LOADER_NAMES[profile.loader] ?? profile.loader;

function greetingKey(): string {
  const hour = new Date().getHours();
  if (hour < 11) return "klar.play.morning";
  if (hour < 18) return "klar.play.day";
  return "klar.play.evening";
}

/** Erste Zeilen der Release-Notizen als kurze Stichpunkte (Markdown-Zeichen entfernt). */
function noteLines(body: string | undefined): string[] {
  if (!body) return [];
  return body
    .split(/\r?\n/)
    .map((line) => line.replace(/^[\s#>*\-–•]+/, "").replace(/[*_`]/g, "").trim())
    .filter((line) => line.length > 0)
    .slice(0, NOTE_LINES);
}

/** Profilwahl: Knopf mit Namen und Pfeil, darunter die Liste aller Profile. */
function ProfileSelect({
  profiles,
  selected,
  onSelect,
}: {
  profiles: Profile[];
  selected: Profile | null;
  onSelect: (id: string) => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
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
    <div ref={rootRef} className="klar-select">
      <button
        type="button"
        className="klar-select-button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        title={selected?.name}
      >
        <span className="klar-select-value">{selected?.name ?? t("klar.play.choose")}</span>
        <Icon icon="solar:alt-arrow-down-linear" className={cn("klar-select-chevron", open && "is-open")} />
      </button>
      {open && (
        <ul className="klar-select-list look-menu" role="listbox">
          {profiles.map((profile) => {
            const active = profile.id === selected?.id;
            return (
              <li key={profile.id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={active}
                  className={cn("klar-select-option", active && "is-active")}
                  onClick={() => {
                    onSelect(profile.id);
                    setOpen(false);
                  }}
                >
                  <span className="klar-select-option-name">{profile.name}</span>
                  <span className="klar-select-option-meta">
                    {profile.game_version} · {loaderName(profile)}
                  </span>
                  {active && <Icon icon="solar:check-read-linear" className="klar-select-check" />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** Rechte Karte „Neuigkeiten“: Version, verfügbares Update und was bei Freunden los ist – nichts Erfundenes. */
function NewsCard() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [version, setVersion] = useState<string | null>(null);
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const [updating, setUpdating] = useState(false);
  const friendsActive = useFriendsStore((state) => state.ready && state.enabled && state.signedIn);
  const online = useFriendsStore((state) => state.friends.filter((friend) => friend.online).length);
  const requests = useFriendsStore((state) => state.incoming.length);
  const unread = useFriendsStore((state) => Object.values(state.unread).reduce((sum, count) => sum + count, 0));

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

  const rows: { key: string; icon: string; text: string; to: string }[] = [];
  if (friendsActive && unread > 0) rows.push({ key: "unread", icon: "solar:chat-round-dots-linear", text: t("klar.play.unread", { count: unread }), to: "/friends" });
  if (friendsActive && requests > 0) rows.push({ key: "requests", icon: "solar:user-plus-linear", text: t("klar.play.requests", { count: requests }), to: "/friends" });
  if (friendsActive && online > 0) rows.push({ key: "online", icon: "solar:users-group-rounded-linear", text: t("klar.play.friends_online", { count: online }), to: "/friends" });

  const notes = noteLines(update?.body);

  return (
    <section className="klar-card klar-news">
      <h2 className="klar-card-title">{t("klar.play.news")}</h2>
      <div className="klar-news-head">
        <span className="klar-news-mark" aria-hidden="true">
          <Icon icon={update ? "solar:download-minimalistic-linear" : "solar:verified-check-linear"} />
        </span>
        <div className="klar-news-text">
          <b>{update ? t("klar.play.update_ready", { version: update.version }) : t("klar.play.version", { version: version ?? "…" })}</b>
          <span>{update ? t("klar.play.version", { version: version ?? "…" }) : t("klar.play.up_to_date")}</span>
        </div>
      </div>
      {notes.length > 0 && (
        <ul className="klar-news-notes">
          {notes.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
      {update && (
        <button type="button" className="klar-news-update" onClick={runUpdate} disabled={updating}>
          <Icon icon="solar:download-minimalistic-linear" />
          {t("klar.play.update_now")}
        </button>
      )}
      {rows.length > 0 && (
        <ul className="klar-news-rows">
          {rows.map((row) => (
            <li key={row.key}>
              <button type="button" onClick={() => navigate(row.to)}>
                <Icon icon={row.icon} />
                <span>{row.text}</span>
                <Icon icon="solar:arrow-right-linear" className="klar-row-arrow" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * Startseite des Looks „Klar“: links Begrüßung, Karte „Aktuelles Profil“ (Profilwahl, Kennzahlen,
 * kleine Spielfigur) und darunter der große Start-Knopf; rechts „Zuletzt gespielt“ und „Neuigkeiten“.
 * Gestartet wird über `MainLaunchButton`.
 */
export function KlarPlayView({ profiles, selectedProfile, versions, onVersionChange, playerName }: LookPlayViewProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const openProfileWizard = useProfileWizardStore((state) => state.openModal);
  const resolvedLoader = useResolvedLoaderVersion(selectedProfile);

  const recent = useMemo(
    () =>
      [...profiles]
        .sort((a, b) => (b.last_played ?? "").localeCompare(a.last_played ?? ""))
        .slice(0, RECENT_COUNT),
    [profiles],
  );

  const modCount = selectedProfile ? selectedProfile.mod_count ?? selectedProfile.mods?.length ?? 0 : 0;
  // Gespeicherte Fabric-/Quilt-Versionen enden auf „ (stable)“ – das gehört nicht in die Anzeige
  const loaderVersion =
    selectedProfile && selectedProfile.loader !== "vanilla"
      ? (resolvedLoader?.version ?? selectedProfile.loader_version)?.replace(/\s*\(.*\)$/, "") || null
      : null;
  const meta = selectedProfile
    ? [
        `Minecraft ${selectedProfile.game_version}`,
        loaderVersion ? `${loaderName(selectedProfile)} ${loaderVersion}` : loaderName(selectedProfile),
        modCount > 0 ? t("klar.play.mods", { count: modCount }) : null,
      ]
        .filter(Boolean)
        .join(" · ")
    : null;

  return (
    <div className="klar-play">
      <div className="klar-play-main">
        <header className="klar-hello">
          <h1>{playerName ? t(greetingKey(), { name: playerName }) : t("klar.play.hello_anon")}</h1>
          <p>{versions.length > 0 ? t("klar.play.subtitle") : t("salami.play.no_profile_hint")}</p>
        </header>

        {versions.length > 0 ? (
          <section className="klar-card klar-current">
            <div className="klar-current-body">
              <h2 className="klar-card-title">{t("klar.play.current")}</h2>
              <ProfileSelect profiles={profiles} selected={selectedProfile} onSelect={onVersionChange} />
              {meta && <p className="klar-current-meta">{meta}</p>}
            </div>
            <div className="klar-current-rig" aria-hidden="true">
              <div className="klar-rig">
                <PlayerRig playerName={playerName} showNametag={false} />
              </div>
            </div>
          </section>
        ) : (
          <section className="klar-card klar-empty">
            <Icon icon="solar:layers-minimalistic-linear" className="klar-empty-icon" />
            <button type="button" className="klar-create" onClick={() => openProfileWizard(null)}>
              <Icon icon="solar:add-circle-linear" />
              {t("salami.play.create_profile")}
            </button>
          </section>
        )}

        {versions.length > 0 && (
          <div className="klar-launch">
            <MainLaunchButton
              defaultVersion={selectedProfile?.id ?? versions[0]?.id}
              onVersionChange={onVersionChange}
              versions={versions}
              maxWidth="none"
            />
          </div>
        )}
      </div>

      <aside className="klar-play-side">
        {recent.length > 0 && (
          <section className="klar-card klar-recent">
            <div className="klar-card-head">
              <h2 className="klar-card-title">{t("klar.play.recent")}</h2>
              <button type="button" className="klar-link" onClick={() => navigate("/profiles")}>
                {t("klar.play.all_profiles")}
              </button>
            </div>
            <ul>
              {recent.map((profile) => {
                const active = profile.id === selectedProfile?.id;
                return (
                  <li key={profile.id}>
                    <button
                      type="button"
                      onClick={() => onVersionChange(profile.id)}
                      aria-pressed={active}
                      className={cn("klar-recent-row", active && "is-active")}
                    >
                      <span className="klar-recent-icon">
                        <Icon icon={LOADER_ICONS[profile.loader] ?? "solar:box-minimalistic-linear"} />
                      </span>
                      <span className="klar-recent-text">
                        <b>{profile.name}</b>
                        <span>
                          {profile.game_version} · {loaderName(profile)}
                          {" · "}
                          {profile.last_played ? formatRelativeTime(profile.last_played) : t("klar.play.never")}
                        </span>
                      </span>
                      <Icon icon="solar:arrow-right-linear" className="klar-row-arrow" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
        <NewsCard />
      </aside>
    </div>
  );
}
