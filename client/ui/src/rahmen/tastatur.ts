import { useEffect } from "react";
import { befehle } from "../bruecke/befehle";
import { setzen, useAnsicht, ZOOM } from "../speicher/ansicht";
import { blaettern } from "../speicher/seiten";
import { schriftzoomAusgleichen } from "./schriftzoom";

/** 1 größer, -1 kleiner, 0 zurück auf 100 % */
export function zoomen(richtung: 1 | -1 | 0) {
  const wert = richtung ? useAnsicht.getState().zoom + richtung * ZOOM.schritt : 1;
  setzen({ zoom: Math.round(Math.min(ZOOM.max, Math.max(ZOOM.min, wert)) * 100) / 100 });
}

const offen = () => document.querySelector("dialog[open], .menue") !== null;

/** Größe und Zurück/Vor per Tastatur und mit den Seitentasten der Maus */
export function useTastatur() {
  useEffect(() => {
    const taste = (e: KeyboardEvent) => {
      const strg = e.ctrlKey || e.metaKey;
      if (strg && !e.altKey) {
        const richtung = ({ "+": 1, "=": 1, "-": -1, _: -1, "0": 0 } as const)[e.key];
        if (richtung !== undefined) {
          e.preventDefault();
          zoomen(richtung);
        }
      }
      const pfeil = ({ ArrowLeft: -1, ArrowRight: 1 } as const)[e.key];
      // In Textfeldern springt Cmd + Pfeil an den Zeilenanfang.
      const tippt = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
      if (pfeil && (e.altKey || (e.metaKey && !tippt)) && !e.ctrlKey && !offen()) {
        e.preventDefault();
        blaettern(pfeil);
      }
    };
    const maus = (e: MouseEvent) => {
      if (e.button !== 3 && e.button !== 4) return;
      e.preventDefault();
      if (!offen()) blaettern(e.button === 3 ? -1 : 1);
    };
    const rad = (e: WheelEvent) => {
      if (e.ctrlKey) e.preventDefault();
    };
    const fokus = () => document.documentElement.classList.toggle("ruht", !document.hasFocus());
    window.addEventListener("keydown", taste);
    window.addEventListener("mouseup", maus);
    window.addEventListener("wheel", rad, { passive: false });
    window.addEventListener("focus", fokus);
    window.addEventListener("blur", fokus);
    return () => {
      window.removeEventListener("keydown", taste);
      window.removeEventListener("mouseup", maus);
      window.removeEventListener("wheel", rad);
      window.removeEventListener("focus", fokus);
      window.removeEventListener("blur", fokus);
    };
  }, []);

  // Neuer Zoom ändert die Innenmaße, also kommt danach immer ein `resize`.
  useEffect(() => {
    schriftzoomAusgleichen();
    window.addEventListener("resize", schriftzoomAusgleichen);
    return () => window.removeEventListener("resize", schriftzoomAusgleichen);
  }, []);

  const zoom = useAnsicht((s) => s.zoom);
  useEffect(() => {
    void befehle.fenster_zoom({ faktor: zoom }).catch(() => {});
  }, [zoom]);
}
