// Eigene kleine Seite ohne Rechte: Das Programm schiebt den Stand mit `window.salamiUpdateStand(stand)` hinein.
import { createRoot } from "react-dom/client";
import type { Updatestand } from "../bruecke/neues";
import { useAnsicht } from "../speicher/ansicht";
import { Updatefenster } from "./Updatefenster";
import "../stil/farben.css";
import "../stil/grund.css";
import "./update.css";

declare global {
  interface Window {
    salamiUpdateStand?: (stand: Updatestand) => void;
  }
}

const { sprache, farbe, umgezogen } = useAnsicht.getState();
// Vor dem ersten Start ist noch keine Sprache gewählt.
const deutsch = umgezogen ? sprache === "de" : navigator.language.toLowerCase().startsWith("de");
document.documentElement.lang = deutsch ? "de" : "en";
document.documentElement.style.setProperty("--wahl", farbe);

const wurzel = document.getElementById("wurzel");
if (wurzel) {
  const seite = createRoot(wurzel);
  const zeigen = (stand: Updatestand) => seite.render(<Updatefenster stand={stand} sprache={deutsch ? "de" : "en"} />);
  window.salamiUpdateStand = zeigen;
  zeigen({ art: "prueft" });
}
