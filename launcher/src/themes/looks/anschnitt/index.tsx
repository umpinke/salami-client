import type { LookDefinition } from "../types";
import { AnschnittContentItem } from "./AnschnittContentItem";
import { AnschnittNav } from "./AnschnittNav";
import { AnschnittPlayView } from "./AnschnittPlayView";
import { AnschnittProfileDetail } from "./AnschnittProfileDetail";
import "./texts";
// Reihenfolge: erst Variablen, Rahmen und Bausteine, dann die Seiten
import "./look.css";
import "./bausteine.css";
import "./spielen.css";
import "./profile.css";
import "./mods.css";
import "./skins.css";
import "./shop.css";
import "./freunde.css";
import "./quests.css";
import "./clips.css";
import "./settings.css";
import "./dialogs.css";
import "./logs.css";

/**
 * Look „Anschnitt“: Leiste, Band und Blatt (CONTRACT.md). Rot, Blatt und Flächen leiten sich vom Akzent des Spielers
 * ab; Creme gefüllt ist nur die Hauptaktion der Seite.
 */
export const look: LookDefinition = {
  id: "anschnitt",
  Nav: AnschnittNav,
  PlayView: AnschnittPlayView,
  ownsBackground: true,
  ProfileDetail: AnschnittProfileDetail,
  ContentItem: AnschnittContentItem,
  contentListClassName: "schnitt-table flex flex-col",
};
