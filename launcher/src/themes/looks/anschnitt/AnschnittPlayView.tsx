import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { MainLaunchButton } from "../../../components/launcher/MainLaunchButton";
import { OnlineCountBadge } from "../../../components/launcher/OnlineCountBadge";
import { SpecialQuestBadge } from "../../../components/quests/SpecialQuest";
import { useProfileWizardStore } from "../../../store/profile-wizard-store";
import type { Profile } from "../../../types/profile";
import { formatRelativeTime } from "../../../utils/format-relative-time";
import type { LookPlayViewProps } from "../types";
import { Disc } from "./PageHead";

const OTHER_COUNT = 3;
const LOADER_NAMES: Record<string, string> = {
  vanilla: "Vanilla",
  fabric: "Fabric",
  quilt: "Quilt",
  forge: "Forge",
  neoforge: "NeoForge",
};

const loaderName = (profile: Profile) => LOADER_NAMES[profile.loader] ?? profile.loader;

/**
 * Schriftgrad des Profilnamens: kurze Namen riesig, lange kleiner. Maßgeblich ist das längste Wort
 * (bricht nicht um) und wie viele Zeilen der ganze Name bräuchte.
 */
function titleSize(name: string): "xl" | "l" | "m" | "s" {
  const longest = Math.max(...name.split(/\s+/).map((word) => word.length));
  if (longest <= 4 && name.length <= 4) return "xl";
  if (longest <= 8 && name.length <= 14) return "l";
  if (longest <= 11 && name.length <= 26) return "m";
  return "s";
}

/**
 * Startseite: die Bühne ist ein einziges Band mit Profilname, Start-Knopf und Scheibe; die Fußleiste darunter schneidet
 * die Scheibe an und trägt die anderen Profile, die laufende Special Quest und den Online-Zähler.
 */
export function AnschnittPlayView({ profiles, selectedProfile, versions, onVersionChange, playerName }: LookPlayViewProps) {
  const { t } = useTranslation();
  const openProfileWizard = useProfileWizardStore((state) => state.openModal);

  const others = useMemo(
    () =>
      profiles
        .filter((profile) => profile.id !== selectedProfile?.id)
        .sort((a, b) => (b.last_played ?? "").localeCompare(a.last_played ?? ""))
        .slice(0, OTHER_COUNT),
    [profiles, selectedProfile?.id],
  );

  const hasProfiles = versions.length > 0;
  const modCount = selectedProfile ? selectedProfile.mod_count ?? selectedProfile.mods?.length ?? 0 : 0;
  const title = selectedProfile?.name ?? (playerName ? t("schnitt.play.welcome", { name: playerName }) : t("schnitt.play.welcome_anon"));

  return (
    <div className="schnitt-home">
      <div className="schnitt-stage">
        <Disc />
        <div className="schnitt-main">
          <h1 className="schnitt-title" data-size={titleSize(title)} title={title}>
            {title}
          </h1>
          {selectedProfile ? (
            <p className="schnitt-meta">
              <span>{t("schnitt.play.version", { version: selectedProfile.game_version, loader: loaderName(selectedProfile) })}</span>
              <span>
                {modCount > 0 && `${t("schnitt.play.mods", { count: modCount })}, `}
                {selectedProfile.last_played
                  ? t("schnitt.play.last", { when: formatRelativeTime(selectedProfile.last_played) })
                  : t("schnitt.play.never")}
              </span>
            </p>
          ) : (
            !hasProfiles && <p className="schnitt-meta">{t("salami.play.no_profile_hint")}</p>
          )}

          <div className="schnitt-launch">
            {hasProfiles ? (
              <MainLaunchButton
                defaultVersion={selectedProfile?.id ?? versions[0]?.id}
                onVersionChange={onVersionChange}
                versions={versions}
                maxWidth="none"
                playLabel={t("schnitt.play.cut")}
              />
            ) : (
              <button type="button" className="schnitt-pill schnitt-pill--lg" onClick={() => openProfileWizard(null)}>
                {t("salami.play.create_profile")}
              </button>
            )}
          </div>
        </div>
      </div>

      <footer className="schnitt-foot">
        {others.length > 0 && (
          <section className="schnitt-foot-profiles">
            <h2 className="schnitt-foot-label">{t("schnitt.play.others")}</h2>
            {others.map((profile) => (
              <button key={profile.id} type="button" className="schnitt-foot-card" onClick={() => onVersionChange(profile.id)} title={profile.name}>
                <b>{profile.name}</b>
                <span>
                  {profile.game_version}, {profile.last_played ? formatRelativeTime(profile.last_played) : t("schnitt.play.never")}
                </span>
              </button>
            ))}
          </section>
        )}
        <section className="schnitt-foot-side">
          <SpecialQuestBadge />
          <OnlineCountBadge />
        </section>
      </footer>
    </div>
  );
}
