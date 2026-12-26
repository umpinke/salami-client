import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { befehle } from "./bruecke/befehle";
import { Fehlergrenze } from "./rahmen/Fehlergrenze";
import { setzen, useAnsicht } from "./speicher/ansicht";
import { datenVerbinden, oeffnen, useDaten } from "./speicher/daten";
import { ablaufVerbinden, aussenAbholen } from "./speicher/start";
import { anrufVerbinden } from "./anruf/speicher";
import { freundeHolen, freundeVerbinden } from "./seiten/freunde/speicher";
import { questsHolen, questsVerbinden } from "./seiten/quests/speicher";
import { clipsHolen, clipsVerbinden } from "./seiten/clips/speicher";
import { beschaeftigtVerbinden } from "./speicher/beschaeftigt";
import { neuesHolen, neuesVerbinden } from "./speicher/neues";
import { altesLesen } from "./umzug-alt";
import { stickHolen } from "./stick/speicher";
import "./stil/farben.css";
import "./stil/grund.css";
import "./stil/bausteine.css";
import "./stil/rahmen.css";
import "./stil/seiten.css";
import "./stil/profil.css";
import "./stil/mods.css";
import "./stil/skins.css";
import "./stil/einstellungen.css";
import "./stil/logs.css";
import "./stil/erstellen.css";
import "./stil/gemeinschaft.css";
import "./stil/anruf.css";
import "./stil/stick.css";
import "./stil/clips.css";

async function anheften(ids: string[]) {
  const da = useDaten.getState().profile?.filter((p) => ids.includes(p.id) && !p.pinned) ?? [];
  await Promise.allSettled(da.map((p) => befehle.profil_aendern({ profil: p.id, aenderung: { pinned: true } })));
}

async function los() {
  if (import.meta.env.DEV && !("__TAURI_INTERNALS__" in window)) {
    const { vorschauStarten } = await import("./bruecke/vorschau");
    vorschauStarten();
  }
  let angeheftet: string[] = [];
  const ersterStart = !useAnsicht.getState().umgezogen;
  if (ersterStart) {
    const alt = altesLesen(localStorage);
    angeheftet = alt.angeheftet;
    setzen(alt.ansicht);
  }
  // Fehler beim Öffnen sollen schon in der richtigen Sprache kommen.
  await befehle.sprache_setzen({ sprache: useAnsicht.getState().sprache }).catch(() => {});
  datenVerbinden();
  ablaufVerbinden();
  anrufVerbinden();
  freundeVerbinden();
  questsVerbinden();
  neuesVerbinden();
  beschaeftigtVerbinden();
  clipsVerbinden();
  void stickHolen();
  const wurzel = document.getElementById("wurzel");
  if (wurzel) {
    createRoot(wurzel).render(
      <StrictMode>
        <Fehlergrenze ganz>
          <App />
        </Fehlergrenze>
      </StrictMode>,
    );
  }
  await oeffnen();
  void freundeHolen();
  void questsHolen();
  void clipsHolen();
  void neuesHolen(ersterStart);
  if (ersterStart && useDaten.getState().profile) {
    await anheften(angeheftet);
    setzen({ umgezogen: true });
  }
  if (useDaten.getState().programm) await aussenAbholen();
}

void los();
