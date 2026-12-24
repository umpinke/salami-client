import { useState } from "react";
import { Knopf } from "../bausteine/Knopf";
import { Zustand } from "../bausteine/Zustand";
import { befehle } from "../bruecke/befehle";
import type { Fehler, Programmstart } from "../bruecke/typen";
import { fehlerMelden, oeffnen, profileLaden } from "../speicher/daten";
import { melden } from "../speicher/meldungen";
import { texte, useT } from "../sprache";

async function zuruecksetzen(): Promise<Programmstart> {
  const start = await befehle.datenbank_zuruecksetzen();
  const [neueste] = await befehle.sicherungen_liste();
  if (neueste) {
    const w = await befehle.sicherung_wiederherstellen({ name: neueste.name });
    melden("gut", texte().programm.wiederhergestellt(w.profile));
    await profileLaden();
  }
  return start;
}

/** Das Programm kommt nicht an seine Daten: Datenträger weg oder Datenbank beschädigt. */
export function Datenfehler({ fehler }: { fehler: Fehler }) {
  const t = useT();
  const [laedt, setLaedt] = useState(false);
  const los = async (auftrag: () => Promise<Programmstart | null>) => {
    setLaedt(true);
    await oeffnen(auftrag).catch(fehlerMelden);
    setLaedt(false);
  };
  const kaputt = fehler.code === "datenbank_kaputt";
  return (
    <Zustand
      fehler
      titel={fehler.titel}
      text={[fehler.text, fehler.pfad].filter(Boolean).join(" ")}
      knoepfe={
        <>
          {kaputt ? (
            <Knopf disabled={laedt} onClick={() => void los(zuruecksetzen)}>
              {t.programm.sicherungLaden}
            </Knopf>
          ) : (
            fehler.code === "ordner_fehlt" && (
              <>
                <Knopf disabled={laedt} onClick={() => void los(() => befehle.spieldaten_verlegen({ vorgabe: false }))}>
                  {t.programm.ordnerWaehlen}
                </Knopf>
                <Knopf disabled={laedt} onClick={() => void los(() => befehle.spieldaten_verlegen({ vorgabe: true }))}>
                  {t.programm.normalerOrdner}
                </Knopf>
              </>
            )
          )}
          <Knopf stufe="haupt" laedt={laedt} onClick={() => void los(() => befehle.programm_erneut_oeffnen())}>
            {t.allgemein.nochmal}
          </Knopf>
        </>
      }
    />
  );
}
