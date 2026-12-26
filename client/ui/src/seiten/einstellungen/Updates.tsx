import { useState } from "react";
import { Knopf } from "../../bausteine/Knopf";
import { befehle } from "../../bruecke/befehle";
import type { Updatestand } from "../../bruecke/neues";
import { useAnsicht } from "../../speicher/ansicht";
import { fehlerMelden, useDaten } from "../../speicher/daten";
import { oeffnen } from "../../speicher/fenster";
import { gibtEtwas, updateInstallieren, updateSuchen, useNeues } from "../../speicher/neues";
import { useT, wann, type Sprache } from "../../sprache";
import type { Texte } from "../../sprache/de";
import { useEreignis, useLaden } from "../profil/arbeit";
import { Abschnitt, aendern, Kippzeile, Stand, Zeile } from "./teile";

function standtext(u: Updatestand | null, t: Texte, sprache: Sprache): string | undefined {
  const s = t.gemein.einstellungen.stand;
  switch (u?.art) {
    case "nicht_moeglich":
      return s.nicht_moeglich[u.grund];
    case "ungeprueft":
      return s.ungeprueft;
    case "prueft":
      return s.prueft;
    case "aktuell":
      return s.aktuell(wann(u.geprueft, sprache));
    case "bereit":
      return s.bereit(u.version);
    case "laedt":
      return s.laedt(u.version);
    case "installiert":
      return s.installiert;
    default:
      return undefined;
  }
}

function Modzeile() {
  const e = useT().gemein.einstellungen;
  const sprache = useAnsicht((s) => s.sprache);
  const mod = useLaden("modstand", () => befehle.modstand_lesen());
  const [sucht, setSucht] = useState(false);
  useEreignis("modstand_geaendert", mod.nochmal);
  const m = mod.daten;
  const suchen = () => {
    setSucht(true);
    befehle
      .modstand_suchen()
      .then(mod.nochmal)
      .catch(fehlerMelden)
      .finally(() => setSucht(false));
  };
  return (
    <Zeile
      name={e.mod}
      text={e.modText}
      stand={m && (m.geprueft ? e.modStand(m.version, wann(m.geprueft, sprache)) : e.modMitgeliefert(m.version))}
      warnung={m?.braucht_launcher ? e.modBraucht(m.braucht_launcher) : m?.fehler ? `${m.fehler.titel} ${m.fehler.text}` : undefined}
      unten={<Stand von={mod} />}
    >
      <Knopf laedt={sucht} onClick={suchen}>
        {e.suchen}
      </Knopf>
    </Zeile>
  );
}

export function Updates() {
  const t = useT();
  const e = t.gemein.einstellungen;
  const sprache = useAnsicht((s) => s.sprache);
  const werte = useDaten((s) => s.einstellungen);
  const version = useDaten((s) => s.programm?.version) ?? "";
  const { update: u, kanal } = useNeues();
  const [sucht, setSucht] = useState(false);
  const geht = u?.art !== "nicht_moeglich";
  return (
    <>
      <Abschnitt titel={e.launcher}>
        <Zeile
          name={`${e.version}: ${version}`}
          text={geht ? e.versionText : (standtext(u, t, sprache) ?? "")}
          auch="Update"
          stand={standtext(u, t, sprache)}
          warnung={u?.art === "fehler" ? `${u.fehler.titel} ${u.fehler.text}` : kanal?.wartet ? e.betaWartet : undefined}
        >
          {gibtEtwas(u) ? (
            <Knopf
              stufe="haupt"
              onClick={() => {
                oeffnen({ update: true });
                if (u.art === "fehler") void updateInstallieren();
              }}
            >
              {u.art === "fehler" ? t.allgemein.nochmal : e.updateZeigen}
            </Knopf>
          ) : (
            geht && (
              <Knopf
                laedt={sucht || u?.art === "prueft"}
                onClick={() => {
                  setSucht(true);
                  void updateSuchen().finally(() => setSucht(false));
                }}
              >
                {e.suchen}
              </Knopf>
            )
          )}
        </Zeile>
        {geht && werte && <Kippzeile name={e.selbst} text={e.selbstText} an={werte.auto_check_updates} aendern={(an) => void aendern({ auto_check_updates: an })} />}
        {geht && werte && kanal?.beta_erlaubt === true && <Kippzeile name={e.beta} text={e.betaText} an={werte.check_beta_channel} aendern={(an) => void aendern({ check_beta_channel: an })} />}
      </Abschnitt>
      <Abschnitt titel="Minecraft">
        <Modzeile />
      </Abschnitt>
    </>
  );
}
