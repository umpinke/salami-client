import type { LookDefinition } from "../types";
import { RegalContentItem } from "./RegalContentItem";
import { RegalNav } from "./RegalNav";
import { RegalPlayView } from "./RegalPlayView";
import { RegalProfileDetail } from "./RegalProfileDetail";
import "./texts";
import "./look.css";
import "./inner.css";
import "./logs.css";
import "./dialogs.css";
import "./settings.css";

/**
 * Look „Regal“: aufgeräumt wie ein Bibliotheks-Launcher – heller Rahmen mit runden Symbol-Knöpfen
 * links, dunkle Inhaltsfläche mit runder Ecke, neutrale Graustufen, Profile als Liste und Raster,
 * Mods als Tabelle. Nur der Akzent ist Farbe.
 */
export const look: LookDefinition = {
  id: "regal",
  navPlacement: "left",
  Nav: RegalNav,
  PlayView: RegalPlayView,
  ownsBackground: true,
  ProfileDetail: RegalProfileDetail,
  ContentItem: RegalContentItem,
  contentListClassName: "regal-table flex flex-col",
};
