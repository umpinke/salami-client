import type { LookDefinition } from "../types";
import { KlarContentItem } from "./KlarContentItem";
import { KlarNav } from "./KlarNav";
import { KlarPlayView } from "./KlarPlayView";
import "./texts";
import "./look.css";
import "./inner.css";
import "./logs.css";
import "./dialogs.css";
import "./settings.css";

/**
 * Look „Klar“: clean und übersichtlich – schmale Leiste links, ruhige Karten auf warmem Dunkel,
 * eine klare Sans-Schrift (Inter) und nur die Akzentfarbe als Farbe. Keine Hintergrund-Effekte.
 */
export const look: LookDefinition = {
  id: "klar",
  navPlacement: "left",
  Nav: KlarNav,
  PlayView: KlarPlayView,
  ownsBackground: true,
  ContentItem: KlarContentItem,
  contentListClassName: "klar-table flex flex-col",
};
