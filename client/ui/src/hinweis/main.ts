// Kleines Fenster über dem Spiel, ohne Rechte. Den ersten Hinweis legt das Programm vor dem Laden in
// `salamiErster`, weitere reicht es mit `salamiHinweis(…)` nach.
import { useAnsicht } from "../speicher/ansicht";
import "../stil/farben.css";
import "./hinweis.css";

interface Hinweis {
  gut: boolean;
  titel: string;
  text: string;
}

declare global {
  interface Window {
    salamiErster?: Hinweis;
    salamiHinweis?: (h: Hinweis) => void;
  }
}

document.documentElement.style.setProperty("--wahl", useAnsicht.getState().farbe);

window.salamiHinweis = (h) => {
  const kasten = document.getElementById("hinweis");
  if (!kasten) return;
  const [bild, titel, text] = [document.createElement("img"), document.createElement("b"), document.createElement("span")];
  bild.src = "/logo.png";
  bild.alt = "";
  titel.textContent = h.titel;
  text.textContent = h.text;
  const worte = document.createElement("div");
  worte.append(titel, text);
  kasten.dataset.gut = String(h.gut);
  kasten.replaceChildren(bild, worte);
};

if (window.salamiErster) window.salamiHinweis(window.salamiErster);
