import { Check, ImageUp, Trash2 } from "lucide-react";
import { Knopf } from "../../bausteine/Knopf";
import { Umschalter } from "../../bausteine/Schalter";
import { befehle, bildVomHintergrund } from "../../bruecke/befehle";
import { zoomen } from "../../rahmen/tastatur";
import { FARBEN, setzen, useAnsicht, ZOOM } from "../../speicher/ansicht";
import { fehlerMelden, hintergrundSetzen, useDaten } from "../../speicher/daten";
import { prozent, SPRACHEN, useT, type Sprache } from "../../sprache";
import { Abschnitt, aendern, Kippzeile, Zaehler, Zeile } from "./teile";

async function bildWaehlen() {
  try {
    const [d] = await befehle.datei_waehlen({ zweck: "bild" });
    if (d) await hintergrundSetzen(d.datei);
  } catch (f) {
    fehlerMelden(f);
  }
}

function Hintergrundzeile() {
  const a = useT().dialogSeiten.einstellungen.allgemein;
  const fassung = useDaten((s) => s.hintergrund);
  return (
    <Zeile
      name={a.hintergrund}
      text={a.hintergrundText}
      auch={a.hintergrundAuch}
      unten={fassung && <img className="ehintergrund" src={bildVomHintergrund(fassung)} alt={a.hintergrundBild} />}
    >
      {fassung && (
        <Knopf stufe="still" symbol={<Trash2 aria-hidden />} onClick={() => void hintergrundSetzen(null)}>
          {a.hintergrundWeg}
        </Knopf>
      )}
      <Knopf symbol={<ImageUp aria-hidden />} onClick={() => void bildWaehlen()}>
        {fassung ? a.hintergrundAnders : a.hintergrundWahl}
      </Knopf>
    </Zeile>
  );
}

export function Allgemein() {
  const t = useT();
  const e = t.dialogSeiten.einstellungen;
  const a = e.allgemein;
  const { sprache, farbe, zoom, ohneNachfrage } = useAnsicht();
  const werte = useDaten((s) => s.einstellungen);
  return (
    <>
      <Abschnitt titel={a.aussehen}>
        <Zeile name={a.sprache} text={a.spracheText} auch="Language Sprache Deutsch English">
          <Umschalter name={a.sprache} wert={sprache} liste={(Object.keys(SPRACHEN) as Sprache[]).map((wert) => ({ wert, text: SPRACHEN[wert] }))} aendern={(neu) => setzen({ sprache: neu })} />
        </Zeile>
        <Zeile name={a.farbe} text={a.farbeText} auch={a.farbeAuch}>
          <div className="farbwahl">
            {(Object.keys(FARBEN) as (keyof typeof FARBEN)[]).map((f) => (
              <button key={f} type="button" aria-label={a.farben[f]} aria-pressed={farbe === FARBEN[f]} data-hinweis={a.farben[f]} style={{ background: FARBEN[f] }} onClick={() => setzen({ farbe: FARBEN[f] })}>
                {farbe === FARBEN[f] && <Check aria-hidden />}
              </button>
            ))}
          </div>
        </Zeile>
        <Zeile name={a.groesse} text={a.groesseText} auch="Zoom Schrift">
          <Zaehler weniger={t.leiste.kleiner} mehr={t.leiste.groesser} text={prozent(zoom, sprache)} unten={zoom <= ZOOM.min} oben={zoom >= ZOOM.max} schritt={zoomen} />
        </Zeile>
        <Hintergrundzeile />
      </Abschnitt>
      {werte && (
        <Abschnitt titel={a.spielen}>
          <Kippzeile name={a.verstecken} text={a.versteckenText} an={werte.hide_on_process_start} aendern={(an) => void aendern({ hide_on_process_start: an })} />
          <Kippzeile name={a.logs} text={a.logsText} auch="Log Protokoll" an={werte.open_logs_after_starting} aendern={(an) => void aendern({ open_logs_after_starting: an })} />
        </Abschnitt>
      )}
      <Abschnitt titel={a.laden}>
        {werte && (
          <Zeile name={a.downloads} text={a.downloadsText} auch="Internet">
            <Zaehler
              weniger={a.weniger}
              mehr={a.mehr}
              text={String(werte.concurrent_downloads)}
              unten={werte.concurrent_downloads <= 1}
              oben={werte.concurrent_downloads >= 10}
              schritt={(r) => void aendern({ concurrent_downloads: werte.concurrent_downloads + r })}
            />
          </Zeile>
        )}
        <Kippzeile name={a.mitinstallieren} text={a.mitinstallierenText} auch="Mods Abhängigkeiten" an={ohneNachfrage} aendern={(an) => setzen({ ohneNachfrage: an })} />
      </Abschnitt>
    </>
  );
}
