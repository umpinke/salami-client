import type { LookDefinition } from "../types";
import { PanoramaContentItem } from "./PanoramaContentItem";
import { PanoramaNav } from "./PanoramaNav";
import { PanoramaPlayView } from "./PanoramaPlayView";
import { PanoramaProfileDetail } from "./PanoramaProfileDetail";
import "./texts";
import "./look.css";
import "./inner.css";
import "./logs.css";
import "./dialogs.css";
import "./settings.css";

/**
 * Look „Panorama“: Textreiter in einer dunklen Leiste oben, die Startseite als großes Landschaftsbild
 * mit Profilwahl und breitem Start-Knopf in der Mitte, darunter Kacheln. Fast schwarze, leicht kühle
 * Flächen, kleine Radien, der Akzent als einzige Farbe.
 */
export const look: LookDefinition = {
  id: "panorama",
  navPlacement: "top",
  Nav: PanoramaNav,
  PlayView: PanoramaPlayView,
  ownsBackground: true,
  ProfileDetail: PanoramaProfileDetail,
  ContentItem: PanoramaContentItem,
  contentListClassName: "pano-table flex flex-col",
};
