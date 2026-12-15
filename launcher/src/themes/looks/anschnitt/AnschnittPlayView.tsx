import { Icon } from "@iconify/react";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { MainLaunchButton } from "../../../components/launcher/MainLaunchButton";
import { useProfileWizardStore } from "../../../store/profile-wizard-store";
import type { Profile } from "../../../types/profile";
import { formatRelativeTime } from "../../../utils/format-relative-time";
import type { LookPlayViewProps } from "../types";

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
 * Startseite des Looks „Anschnitt“: links der Profilname in riesiger Schrift, darunter der Start-Knopf
 * und die zuletzt gespielten anderen Profile. Die große Scheibe rechts liegt im `Backdrop` (index.tsx),
 * damit sie auch hinter der oberen Leiste durchläuft. Gestartet wird über `MainLaunchButton`.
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
      <div className="schnitt-front">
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

          {hasProfiles ? (
            <div className="schnitt-launch">
              <MainLaunchButton
                defaultVersion={selectedProfile?.id ?? versions[0]?.id}
                onVersionChange={onVersionChange}
                versions={versions}
                maxWidth="none"
                playLabel={t("schnitt.play.cut")}
              />
            </div>
          ) : (
            <button type="button" className="schnitt-btn schnitt-btn--accent schnitt-btn--lg" onClick={() => openProfileWizard(null)}>
              <Icon icon="solar:add-circle-linear" />
              {t("salami.play.create_profile")}
            </button>
          )}
        </div>

        {others.length > 0 && (
          <section className="schnitt-others" aria-label={t("schnitt.play.others")}>
            {others.map((profile) => (
              <button key={profile.id} type="button" className="schnitt-other" onClick={() => onVersionChange(profile.id)} title={profile.name}>
                <b>{profile.name}</b>
                <span>
                  {profile.game_version}, {profile.last_played ? formatRelativeTime(profile.last_played) : t("schnitt.play.never")}
                </span>
              </button>
            ))}
          </section>
        )}
      </div>
    </div>
  );
}
