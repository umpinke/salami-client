import { create } from "zustand";
import type { Sprache } from "../sprache";

export type Sortierung = "zuletzt" | "name" | "erstellt" | "neueste" | "aelteste";
export type Darstellung = "kacheln" | "liste" | "kompakt";

export const SALAMI_ROT = "#b23a3a";
export const FARBEN = { rot: SALAMI_ROT, blau: "#2f6fd0", gruen: "#2f9e5b", lila: "#8a4fd0" } as const;
export const ZOOM = { min: 0.7, max: 1.5, schritt: 0.1 };

/** Was das Fenster sich merkt. Alles Übrige gehört in die Einstellungen des Programms. */
export interface Ansicht {
  /** false bis zum ersten Start: Dann kommen Werte aus dem alten Launcher, siehe `umzug-alt.ts` */
  umgezogen: boolean;
  sprache: Sprache;
  farbe: string;
  zoom: number;
  gewaehlt: string | null;
  sortierung: Sortierung;
  versionen: string[];
  /** gewählte Gruppe in der Profilliste */
  gruppe: string | null;
  darstellung: Darstellung;
  /** Seit es Kacheln gibt; wer vorher die Vorgabe „Liste“ hatte, bekommt einmal die neue Vorgabe. */
  kacheln: boolean;
  skin: string | null;
  /** Abhängigkeiten ohne Rückfrage mitinstallieren */
  ohneNachfrage: boolean;
  erklaerungenOffen: boolean;
  /** Logs: lange Zeilen umbrechen, Thread zeigen */
  logUmbruch: boolean;
  logThread: boolean;
  /** Abstürze, deren Hinweis weggeklickt ist */
  absturzGesehen: string[];
  /** Anrufe: gewählte Geräte (`null`: das übliche) und Lautstärke des anderen, 0 bis 1,5 */
  mikrofon: string | null;
  lautsprecher: string | null;
  anruflautstaerke: number;
  /** Version, deren Neuigkeiten schon gezeigt wurden */
  neuigkeitenGesehen: string | null;
}

const NAME = "salami-ansicht";

const VORGABE: Ansicht = {
  umgezogen: false,
  sprache: "en",
  farbe: SALAMI_ROT,
  zoom: 1,
  gewaehlt: null,
  sortierung: "zuletzt",
  versionen: [],
  gruppe: null,
  darstellung: "kacheln",
  kacheln: true,
  skin: null,
  ohneNachfrage: false,
  erklaerungenOffen: false,
  logUmbruch: false,
  logThread: false,
  absturzGesehen: [],
  mikrofon: null,
  lautsprecher: null,
  anruflautstaerke: 1,
  neuigkeitenGesehen: null,
};

const ERLAUBT: { [K in keyof Ansicht]?: (w: unknown) => boolean } = {
  sprache: (w) => w === "de" || w === "en",
  farbe: (w) => /^#[0-9a-f]{6}$/i.test(String(w)),
  zoom: (w) => Number(w) >= ZOOM.min && Number(w) <= ZOOM.max,
  sortierung: (w) => ["zuletzt", "name", "erstellt", "neueste", "aelteste"].includes(String(w)),
  darstellung: (w) => w === "kacheln" || w === "liste" || w === "kompakt",
  anruflautstaerke: (w) => Number(w) >= 0 && Number(w) <= 1.5,
};

/** Übernimmt nur Werte, deren Art zur Vorgabe passt; ein kaputter Eintrag kostet nur sich selbst. */
export function lesen(roh: string | null): Ansicht {
  try {
    const daten = JSON.parse(roh ?? "{}") as Record<string, unknown>;
    if (!daten.kacheln && daten.darstellung === "liste") delete daten.darstellung;
    daten.kacheln = true;
    const gut = Object.entries(daten).filter(([k, v]) => {
      const vorgabe = VORGABE[k as keyof Ansicht];
      if (!(k in VORGABE)) return false;
      if (vorgabe === null) return v === null || typeof v === "string";
      if (Array.isArray(vorgabe)) return Array.isArray(v) && v.every((x) => typeof x === "string");
      return typeof v === typeof vorgabe && (ERLAUBT[k as keyof Ansicht]?.(v) ?? true);
    });
    return { ...VORGABE, ...(Object.fromEntries(gut) as Partial<Ansicht>) };
  } catch {
    return VORGABE;
  }
}

const gespeichert = () => {
  try {
    return localStorage.getItem(NAME);
  } catch {
    return null;
  }
};

export const useAnsicht = create<Ansicht>(() => lesen(gespeichert()));
export const setzen = (teil: Partial<Ansicht>) => useAnsicht.setState(teil);

useAnsicht.subscribe((s) => {
  try {
    localStorage.setItem(NAME, JSON.stringify(s));
  } catch {
    // voll oder gesperrt: Dann gilt es nur bis zum Schließen.
  }
});
