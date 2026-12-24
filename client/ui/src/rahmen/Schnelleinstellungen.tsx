import { Check } from "lucide-react";
import { Dialog } from "../bausteine/Dialog";
import { Schalterzeile, Umschalter } from "../bausteine/Schalter";
import { SALAMI_ROT, setzen, useAnsicht } from "../speicher/ansicht";
import { einstellen, useDaten } from "../speicher/daten";
import { SPRACHEN, useT, type Sprache } from "../sprache";

export const FARBEN = { rot: SALAMI_ROT, blau: "#2f6fd0", gruen: "#2f9e5b", lila: "#8a4fd0" } as const;

/** Vorläufer der Einstellungen (Runde 2): was schon jetzt zum Rahmen gehört */
export function Schnelleinstellungen({ zu }: { zu: () => void }) {
  const t = useT();
  const { sprache, farbe } = useAnsicht();
  const einstellungen = useDaten((s) => s.einstellungen);
  return (
    <Dialog titel={t.einstellungen.titel} zu={zu} schmal>
      <div>
        <div className="schalterzeile">
          <b>{t.einstellungen.sprache}</b>
          <Umschalter
            name={t.einstellungen.sprache}
            wert={sprache}
            liste={(Object.keys(SPRACHEN) as Sprache[]).map((wert) => ({ wert, text: SPRACHEN[wert] }))}
            aendern={(neu) => setzen({ sprache: neu })}
          />
        </div>
        <div className="schalterzeile">
          <div>
            <b>{t.einstellungen.akzent}</b>
            <small>{t.einstellungen.akzentText}</small>
          </div>
          <div className="farbwahl">
            {(Object.keys(FARBEN) as (keyof typeof FARBEN)[]).map((f) => (
              <button
                key={f}
                type="button"
                aria-label={t.einstellungen.farben[f]}
                aria-pressed={farbe === FARBEN[f]}
                data-hinweis={t.einstellungen.farben[f]}
                style={{ background: FARBEN[f] }}
                onClick={() => setzen({ farbe: FARBEN[f] })}
              >
                {farbe === FARBEN[f] && <Check aria-hidden />}
              </button>
            ))}
          </div>
        </div>
        {einstellungen && (
          <Schalterzeile
            name={t.einstellungen.verstecken}
            erklaerung={t.einstellungen.versteckenText}
            an={einstellungen.hide_on_process_start}
            aendern={(an) => void einstellen({ hide_on_process_start: an })}
          />
        )}
      </div>
    </Dialog>
  );
}
