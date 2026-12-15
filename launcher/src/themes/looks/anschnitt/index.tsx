import type { LookBackdropProps, LookDefinition } from "../types";
import { AnschnittContentItem } from "./AnschnittContentItem";
import { AnschnittNav } from "./AnschnittNav";
import { AnschnittPlayView } from "./AnschnittPlayView";
import { AnschnittProfileDetail } from "./AnschnittProfileDetail";
import { GROUND_SLOT } from "./PageHead";
import { Slice } from "./Slice";
import "./texts";
import "./look.css";
import "./inner.css";
import "./logs.css";
import "./dialogs.css";
import "./settings.css";
import "./pages.css";

/** Wo die Scheibe liegt: Profile rechts, Skins links hinter der Figur, Shop rechts hinter der Figur, sonst in der Ecke. */
const SLICE_PLACE: Record<string, string> = { "": "home", play: "home", profiles: "profiles", skins: "skins", capes: "shop" };

/** Roter Grund des ganzen Fensters mit der Salamischeibe. */
function AnschnittBackdrop({ activeTab }: LookBackdropProps) {
  return (
    <div className="schnitt-ground">
      <div className="schnitt-disc" data-place={SLICE_PLACE[activeTab] ?? "corner"}>
        <Slice />
        <div id={GROUND_SLOT} />
      </div>
    </div>
  );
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
