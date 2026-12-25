import { useT } from "../../sprache";
import { anzeige } from "./modell";
import { useClips } from "./speicher";

/** Punkt am Reiter „Clips“: Solange aufgenommen wird, sieht man das auf jeder Seite. */
export function Aufnahmeanzeige() {
  const t = useT().clips.leiste;
  const wie = useClips((s) => anzeige(s.stand, s.einstellungen));
  if (wie !== "laeuft" && wie !== "pausiert" && wie !== "fehler") return null;
  return <i className="aufnahmepunkt" role="img" aria-label={t[wie]} data-hinweis={t[wie]} data-art={wie} />;
}
