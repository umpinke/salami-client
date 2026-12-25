import { Copy, FolderOpen, LifeBuoy } from "lucide-react";
import { Auswahl } from "../../bausteine/Menue";
import { Knopf } from "../../bausteine/Knopf";
import { befehle } from "../../bruecke/befehle";
import type { Einstellungen } from "../../bruecke/typen";
import { fehlerMelden, useDaten } from "../../speicher/daten";
import { melden } from "../../speicher/meldungen";
import { useT } from "../../sprache";
import { Stickbereich } from "../../stick/Stickbereich";
import { arbeiten, useArbeit } from "../profil/arbeit";
import { Textfeld } from "../profil/teile";
import { Abschnitt, aendern, Kippzeile, Zeile } from "./teile";

const STUFEN: Einstellungen["log_level"][] = ["error", "warn", "info", "debug", "trace"];
const BEFEHLE = ["pre_launch", "wrapper", "post_exit"] as const;

export function Erweitert() {
  const w = useT().dialogSeiten.einstellungen.erweitert;
  const werte = useDaten((s) => s.einstellungen);
  const letzter = useDaten((s) => s.laeufe[0]?.id ?? null);
  const arbeit = useArbeit("einstellungen/hilfe");
  const speichern = () =>
    void arbeiten(["einstellungen/hilfe"], async () => {
      const datei = await befehle.hilfe_speichern({ lauf: letzter });
      if (datei) melden("gut", w.gespeichert(datei));
    });
  const kopieren = () =>
    void arbeiten(["einstellungen/hilfe"], async () => {
      await befehle.hilfe_kopieren({ lauf: letzter });
      melden("gut", w.kopiert);
    });
  return (
    <>
      <Abschnitt titel={w.hilfe}>
        <Zeile
          name={w.log}
          text={w.logText}
          auch={w.logAuch}
          stand={w.logStand}
          unten={
            <div className="eknoepfe">
              <Knopf symbol={<LifeBuoy aria-hidden />} laedt={arbeit !== undefined} onClick={speichern}>
                {w.logSpeichern}
              </Knopf>
              <Knopf symbol={<Copy aria-hidden />} disabled={arbeit !== undefined} onClick={kopieren}>
                {w.logKopieren}
              </Knopf>
              <Knopf stufe="still" symbol={<FolderOpen aria-hidden />} onClick={() => void befehle.launcher_ordner_oeffnen({ ordner: "protokolle" }).catch(fehlerMelden)}>
                {w.logOrdner}
              </Knopf>
            </div>
          }
        />
        {werte && (
          <Zeile name={w.stufe} text={w.stufeText} auch="Debug Log Protokoll">
            <Auswahl
              name={w.stufe}
              text={w.stufen[werte.log_level]}
              punkte={STUFEN.map((s) => ({ id: s, text: w.stufen[s], gewaehlt: s === werte.log_level, tun: () => void aendern({ log_level: s }) }))}
            />
          </Zeile>
        )}
      </Abschnitt>
      <Stickbereich />
      {werte && (
        <>
          <Abschnitt titel={w.anmeldung}>
            <Kippzeile name={w.browser} text={w.browserText} auch="Login Microsoft" an={werte.use_browser_based_login} aendern={(an) => void aendern({ use_browser_based_login: an })} />
          </Abschnitt>
          <Abschnitt titel={w.befehle}>
            <Zeile
              name={w.eigene}
              text={w.eigeneText}
              auch="Hooks Wrapper"
              warnung={w.eigeneWarnung}
              unten={
                <div className="efelder">
                  {BEFEHLE.map((b) => (
                    <Textfeld key={b} name={w.wann[b]} wert={werte.hooks[b] ?? ""} platzhalter={w.beispiel[b]} speichern={(text) => aendern({ hooks: { [b]: text || null } })} />
                  ))}
                </div>
              }
            />
          </Abschnitt>
        </>
      )}
    </>
  );
}
