import { Check, ExternalLink, FolderSearch } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { linkOeffnen } from "../anmeldung/Anmeldestand";
import { Dialog } from "../bausteine/Dialog";
import { Knopf } from "../bausteine/Knopf";
import { befehle } from "../bruecke/befehle";
import { fehlerMelden } from "../speicher/daten";
import { beantwortet, starten, type Frage } from "../speicher/start";
import { useT } from "../sprache";

const TAKT = 3000;

/** Dateien, die CurseForge nur im Browser herausgibt. Gefundene haken sich von allein ab. */
export function Handladen({ frage }: { frage: Extract<Frage, { art: "handladung" }> }) {
  const t = useT();
  const { hand, dateien } = frage.hand;
  const [fehlt, setFehlt] = useState(() => new Set(dateien.map((d) => d.sha1)));
  const prueft = useRef(false);

  const weiter = useCallback(() => {
    beantwortet();
    if (frage.danach) frage.danach();
    else void starten(frage.wunsch);
  }, [frage]);

  const fertig = fehlt.size === 0;
  useEffect(() => {
    if (fertig) return;
    const uhr = setInterval(() => {
      if (prueft.current) return;
      prueft.current = true;
      befehle
        .handladung_pruefen({ hand })
        .then((rest) => setFehlt(new Set(rest.map((d) => d.sha1))))
        // Der nächste Takt versucht es wieder.
        .catch(() => {})
        .finally(() => (prueft.current = false));
    }, TAKT);
    return () => clearInterval(uhr);
  }, [hand, fertig]);

  const ordner = async () => {
    try {
      const rest = await befehle.handladung_ordner_waehlen({ hand });
      setFehlt(new Set(rest.map((d) => d.sha1)));
    } catch (f) {
      fehlerMelden(f);
    }
  };

  return (
    <Dialog
      titel={t.start.handTitel}
      zu={beantwortet}
      fuss={
        <>
          <Knopf stufe="still" className="links" symbol={<FolderSearch aria-hidden />} onClick={() => void ordner()}>
            {t.start.handOrdner}
          </Knopf>
          <Knopf onClick={beantwortet}>{t.allgemein.abbrechen}</Knopf>
          <Knopf stufe="haupt" disabled={!fertig} onClick={weiter}>
            {frage.danach ? t.start.handFertig : t.start.handWeiter}
          </Knopf>
        </>
      }
    >
      <p>{t.start.handText}</p>
      <ul className="handliste">
        {dateien.map((d) => {
          const da = !fehlt.has(d.sha1);
          return (
            <li key={d.sha1}>
              <div>
                <b>{d.titel}</b>
                <small>{d.dateiname}</small>
              </div>
              {da ? (
                <span className="handliste-da">
                  <Check aria-hidden />
                  {t.start.handDa}
                </span>
              ) : (
                d.link && (
                  <Knopf symbol={<ExternalLink aria-hidden />} onClick={() => linkOeffnen(d.link ?? "")}>
                    {t.start.handOeffnen}
                  </Knopf>
                )
              )}
            </li>
          );
        })}
      </ul>
      <p className="leise" role="status">
        {fertig ? t.start.handAlle : t.start.handRest(fehlt.size)}
      </p>
    </Dialog>
  );
}
