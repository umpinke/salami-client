import { useState, type ReactNode } from "react";
import { useT } from "../sprache";
import { Rueckfrage } from "./Dialog";

/**
 * Für jeden Dialog mit langem Vorgang: Esc, Schließen und „Abbrechen“ fragen erst nach, solange etwas läuft.
 * Liefert den Weg zum Schließen und die Rückfrage dazu; beides gehört in denselben Dialog.
 */
export function useAbbruch(laeuft: boolean, schliessen: () => void, text?: string): [zu: () => void, frage: ReactNode] {
  const t = useT().allgemein;
  const [fragt, setFragt] = useState(false);
  // Wird es inzwischen fertig, verschwindet die Frage und kommt beim nächsten Lauf nicht von selbst wieder.
  if (fragt && !laeuft) setFragt(false);
  const frage = fragt && laeuft && (
    <Rueckfrage
      titel={t.wirklichAbbrechen}
      ja={t.jaAbbrechen}
      nein={t.weitermachen}
      gefahr
      bestaetigen={() => {
        setFragt(false);
        schliessen();
      }}
      zu={() => setFragt(false)}
    >
      <p>{text ?? t.abbrechenText}</p>
    </Rueckfrage>
  );
  return [() => (laeuft ? setFragt(true) : schliessen()), frage];
}
