import type { LookDefinition } from "../types";
import { KlassikContentItem } from "./KlassikContentItem";
import { KlassikNav } from "./KlassikNav";
import { KlassikPlayView } from "./KlassikPlayView";
import { KlassikProfileDetail } from "./KlassikProfileDetail";
import "./texts";
import "./look.css";
import "./inner.css";
import "./logs.css";
import "./dialogs.css";

/**
 * Look „Klassik“: der bekannte Launcher-Aufbau – Textreiter oben, auf der Startseite links groß die
 * eigene Spielfigur mit Profilwahl und Start-Knopf, rechts Neuigkeiten als Bildkarten, unten zuletzt
 * gespielte Profile. Tiefes Violett als Grund, der Akzent für die Hauptaktion.
 */
export const look: LookDefinition = {
  id: "klassik",
  navPlacement: "top",
  Nav: KlassikNav,
  PlayView: KlassikPlayView,
  ownsBackground: true,
  ProfileDetail: KlassikProfileDetail,
  ContentItem: KlassikContentItem,
  contentListClassName: "klas-table flex flex-col",
};
