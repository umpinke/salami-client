import { useState } from "react";
import { Knopf } from "../bausteine/Knopf";
import { Zustand } from "../bausteine/Zustand";
import { befehle } from "../bruecke/befehle";
import type { Fehler, Programmstart } from "../bruecke/typen";
import { fehlerMelden, oeffnen } from "../speicher/daten";
import { melden } from "../speicher/meldungen";
import { texte, useT } from "../sprache";

async function zuruecksetzen(): Promise<Programmstart> {
  const { programm, profile } = await befehle.datenbank_zuruecksetzen();
  if (profile) melden("gut", texte().programm.wiederhergestellt(profile));
  return programm;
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
  // Taugt der neue Ordner nicht, bleibt diese Seite mit ihrer Auswahl stehen.
  const verlegen = (vorgabe: boolean) =>
    los(() =>
      befehle.spieldaten_verlegen({ vorgabe }).catch((f: unknown) => {
        fehlerMelden(f);
        return null;
      }),
    );
  const kaputt = fehler.code === "datenbank_kaputt";
  return (
    <Zustand
      fehler
      titel={fehler.titel}
      text={fehler.code === "ordner_fehlt" ? t.programm.ordnerFehltText : [fehler.text, fehler.pfad].filter(Boolean).join(" ")}
      knoepfe={
        <>
          {kaputt ? (
            <Knopf disabled={laedt} onClick={() => void los(zuruecksetzen)}>
              {t.programm.sicherungLaden}
            </Knopf>
          ) : (
            fehler.code === "ordner_fehlt" && (
              <>
                <Knopf disabled={laedt} onClick={() => void verlegen(false)}>
                  {t.programm.ordnerWaehlen}
                </Knopf>
                <Knopf disabled={laedt} onClick={() => void verlegen(true)}>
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
