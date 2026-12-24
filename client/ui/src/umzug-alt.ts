/**
 * Übernimmt einmalig, was der alte Launcher im Fensterspeicher abgelegt hat. Alte Namen kommen nur hier vor,
 * die alten Einträge bleiben stehen. Fehlerhafte werden übersprungen.
 */
import type { Ansicht, Sortierung } from "./speicher/ansicht";
import { SPRACHEN, systemsprache, type Sprache } from "./sprache";

type Lager = Pick<Storage, "getItem">;
type Zustand = Record<string, unknown>;

const SORTIERUNGEN: Record<string, Sortierung> = {
  last_played: "zuletzt",
  lastPlayed: "zuletzt",
  name: "name",
  created: "erstellt",
  version_newest: "neueste",
  version_oldest: "aelteste",
};

function zustand(lager: Lager, name: string): Zustand {
  try {
    const wert: unknown = JSON.parse(lager.getItem(name) ?? "null");
    const innen = (wert as { state?: unknown } | null)?.state;
    return innen && typeof innen === "object" ? (innen as Zustand) : {};
  } catch {
    return {};
  }
}

const text = (w: unknown) => (typeof w === "string" && w ? w : undefined);
const texteAus = (w: unknown) => (Array.isArray(w) ? w.filter((x): x is string => typeof x === "string" && x !== "") : []);

export interface Uebernommen {
  ansicht: Partial<Ansicht>;
  angeheftet: string[];
}

export function altesLesen(lager: Lager, sprachen?: readonly string[]): Uebernommen {
  const aussehen = zustand(lager, "norisk-theme-storage");
  const thema = zustand(lager, "launcher-theme-storage");
  const ansicht: Partial<Ansicht> = {};

  // Nur ohne gewähltes Thema galt die eigene Farbe.
  const farbe = text((aussehen.accentColor as Zustand | undefined)?.value);
  if (thema.selectedThemeId === null && farbe && /^#[0-9a-f]{6}$/i.test(farbe)) ansicht.farbe = farbe.toLowerCase();

  const sprache = text(aussehen.language)?.slice(0, 2).toLowerCase();
  if (sprache) ansicht.sprache = sprache in SPRACHEN ? (sprache as Sprache) : "en";
  else ansicht.sprache = systemsprache(sprachen);

  const sortierung = SORTIERUNGEN[text(aussehen.profilesTabSortBy) ?? ""];
  if (sortierung) ansicht.sortierung = sortierung;
  const versionen = texteAus(aussehen.profilesTabVersionFilters);
  if (versionen.length) ansicht.versionen = versionen;
  // Aus drei Ansichten werden zwei: `list` war die dichte.
  const form = text(aussehen.profilesTabLayoutMode);
  if (form) ansicht.darstellung = form === "list" ? "kompakt" : "liste";

  const zoom = zustand(lager, "salami-ui-scale").scale;
  if (typeof zoom === "number" && zoom >= 0.7 && zoom <= 1.5) ansicht.zoom = zoom;

  const gewaehlt = text(zustand(lager, "version-selection-storage").selectedVersion);
  if (gewaehlt) ansicht.gewaehlt = gewaehlt;
  const skin = text(zustand(lager, "skin-store").selectedSkinId);
  if (skin) ansicht.skin = skin;

  const ja = (name: string) => {
    try {
      return lager.getItem(name) === "1";
    } catch {
      return false;
    }
  };
  if (ja("salami-downloader-dont-ask")) ansicht.ohneNachfrage = true;
  if (ja("salami-settings-show-all-help")) ansicht.erklaerungenOffen = true;

  return { ansicht, angeheftet: texteAus(zustand(lager, "norisk-pinned-profiles").pinnedProfileIds) };
}
