import { Dialog } from "../bausteine/Dialog";
import { Knopf } from "../bausteine/Knopf";
import { beantwortet, starten, type Frage } from "../speicher/start";
import { useT } from "../sprache";

type Von<A extends Frage["art"]> = { frage: Extract<Frage, { art: A }> };

export function OrdnerFehlt({ frage }: Von<"ordner">) {
  const t = useT();
  const los = (ordnerAnlegen: boolean) => {
    beantwortet();
    void starten({ ...frage.wunsch, ordnerAnlegen });
  };
  return (
    <Dialog
      titel={t.start.ordnerTitel}
      zu={beantwortet}
      dringend
      fuss={
        <>
          <Knopf stufe="still" className="links" onClick={() => los(true)}>
            {t.start.ordnerNeu}
          </Knopf>
          <Knopf stufe="haupt" data-fokus onClick={() => los(false)}>
            {t.allgemein.nochmal}
          </Knopf>
        </>
      }
    >
      <p>{t.start.ordnerText}</p>
      <code className="pfad">{frage.pfad}</code>
      <p className="leise">{t.start.ordnerNeuText}</p>
    </Dialog>
  );
}

export function Startfehler({ frage }: Von<"fehler">) {
  const t = useT();
  const { fehler } = frage;
  return (
    <Dialog
      titel={t.start.fehlerTitel}
      zu={beantwortet}
      dringend
      fuss={
        <>
          <Knopf onClick={beantwortet}>{t.allgemein.schliessen}</Knopf>
          <Knopf
            stufe="haupt"
            data-fokus
            onClick={() => {
              beantwortet();
              void starten(frage.wunsch);
            }}
          >
            {t.allgemein.nochmal}
          </Knopf>
        </>
      }
    >
      <p>
        <b>{fehler.titel}</b>
      </p>
      {fehler.text && <p>{fehler.text}</p>}
      {fehler.technisch && (
        <details className="technisch">
          <summary>{t.allgemein.technisch}</summary>
          <pre>{fehler.technisch}</pre>
        </details>
      )}
    </Dialog>
  );
}
