import { Mic } from "lucide-react";
import { useT } from "../../sprache";
import { anzeige, mikrofonAn } from "./modell";
import { useClips } from "./speicher";

/** Punkt am Reiter „Clips“: Solange aufgenommen wird, sieht man das auf jeder Seite. */
export function Aufnahmeanzeige() {
  const t = useT().clips.leiste;
  const wie = useClips((s) => anzeige(s.stand, s.einstellungen));
  const mikro = useClips((s) => mikrofonAn(s.stand, s.einstellungen));
  if (wie !== "laeuft" && wie !== "pausiert" && wie !== "fehler") return null;
  const text = mikro ? `${t[wie]}. ${t.mikrofon}` : t[wie];
  return (
    <span className="aufnahme" role="img" aria-label={text} data-hinweis={text}>
      <i className="aufnahmepunkt" data-art={wie} />
      {mikro && <Mic aria-hidden />}
    </span>
  );
}
