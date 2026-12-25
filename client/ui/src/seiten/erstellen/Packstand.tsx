import { Balken } from "../../bausteine/Zustand";
import type { Id } from "../../bruecke/typen";
import { useAnsicht } from "../../speicher/ansicht";
import { useT } from "../../sprache";
import { anteilVon, useFortschritt } from "../profil/arbeit";
import { groesse } from "../profil/teile";

/** Wie weit eine Kopie oder ein Export ist: Dateien, Bytes und Balken */
export function Packstand({ titel, vorgang }: { titel: string; vorgang: Id }) {
  const p = useT().erstellenSeite;
  const sprache = useAnsicht((s) => s.sprache);
  const e = useFortschritt(vorgang);
  return (
    <div className="packstand">
      <span>
        <span role="status">{titel}</span>
        {e && <small>{p.umfang(e.dateien, e.dateien_gesamt, groesse(e.bytes, sprache), groesse(e.bytes_gesamt, sprache))}</small>}
      </span>
      <Balken name={titel} anteil={e ? anteilVon(e) : undefined} />
    </div>
  );
}
