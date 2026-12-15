import type { LookBackdropProps, LookDefinition } from "../types";
import { AnschnittContentItem } from "./AnschnittContentItem";
import { AnschnittNav } from "./AnschnittNav";
import { AnschnittPlayView } from "./AnschnittPlayView";
import { AnschnittProfileDetail } from "./AnschnittProfileDetail";
import { Slice } from "./Slice";
import "./texts";
import "./look.css";
import "./inner.css";
import "./logs.css";
import "./dialogs.css";
import "./settings.css";
import "./pages.css";

/** Roter Grund des ganzen Fensters: Startseite mit der großen Scheibe, sonst ragt eine kleinere oben rechts herein. */
function AnschnittBackdrop({ activeTab }: LookBackdropProps) {
  return <div className="schnitt-ground">
      <Slice corner={activeTab !== "play" && activeTab !== ""} />
    </div>;
}

/**
 * Look „Anschnitt“: die ganze Fläche in Salami-Rot, der Profilname riesig (Archivo, breit), rechts eine
 * große angeschnittene Scheibe. Hauptaktionen sind cremefarben mit Goldrand, weil Rot
 * hier schon der Grund ist. Wählt der Spieler einen anderen Akzent, färbt sich der ganze Launcher danach.
 */
export const look: LookDefinition = {
  id: "anschnitt",
  navPlacement: "top",
  Nav: AnschnittNav,
  PlayView: AnschnittPlayView,
  Backdrop: AnschnittBackdrop,
  ownsBackground: true,
  ProfileDetail: AnschnittProfileDetail,
  ContentItem: AnschnittContentItem,
  contentListClassName: "schnitt-table flex flex-col",
};
