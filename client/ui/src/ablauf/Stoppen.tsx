import { useEffect } from "react";
import { Rueckfrage } from "../bausteine/Dialog";
import type { Id } from "../bruecke/typen";
import { useDaten } from "../speicher/daten";
import { beantwortet, wirklichStoppen } from "../speicher/start";
import { useT } from "../sprache";

export function Stoppen({ laeufe }: { laeufe: Id[] }) {
  const t = useT();
  const alle = useDaten((s) => s.laeufe);
  const offen = laeufe.filter((id) => alle.some((l) => l.id === id && l.laeuft));
  // Der Spieler ist der Frage zuvorgekommen und hat das Spiel selbst beendet.
  const erledigt = offen.length === 0;
  useEffect(() => {
    if (erledigt) beantwortet();
  }, [erledigt]);
  if (erledigt) return null;
  return (
    <Rueckfrage
      titel={t.start.stoppenTitel(offen.length)}
      ja={t.spielen.stoppen}
      gefahr
      bestaetigen={() => {
        beantwortet();
        void wirklichStoppen(offen);
      }}
      zu={beantwortet}
    >
      <p>{t.start.stoppenText}</p>
      <p className="leise">{t.start.stoppenFrist}</p>
    </Rueckfrage>
  );
}
