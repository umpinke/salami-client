import { Dialog } from "../bausteine/Dialog";
import { Knopf } from "../bausteine/Knopf";
import { useDaten } from "../speicher/daten";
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

export function Fremdstart({ frage }: Von<"fremd">) {
  const t = useT();
  const name = useDaten((s) => s.profile?.find((p) => p.id === frage.profil)?.name) ?? "Minecraft";
  const { direkt } = frage;
  return (
    <Dialog
      titel={t.start.fremdTitel}
      zu={beantwortet}
      schmal
      dringend
      fuss={
        <>
          <Knopf onClick={beantwortet} data-fokus>
            {t.allgemein.abbrechen}
          </Knopf>
          <Knopf
            stufe="haupt"
            onClick={() => {
              beantwortet();
              void starten({ profil: frage.profil, direkt: direkt ?? undefined });
            }}
          >
            {t.start.fremdJa}
          </Knopf>
        </>
      }
    >
      <p>{t.start.fremdText(name)}</p>
      {direkt && <p>{direkt.art === "welt" ? t.start.fremdWelt(direkt.ordner) : t.start.fremdServer(direkt.adresse)}</p>}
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
