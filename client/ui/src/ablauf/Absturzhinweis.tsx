import { TriangleAlert, X } from "lucide-react";
import { Symbolknopf } from "../bausteine/Knopf";
import type { Id } from "../bruecke/typen";
import { setzen, useAnsicht } from "../speicher/ansicht";
import { useDaten } from "../speicher/daten";
import { fragen } from "../speicher/start";
import { useT } from "../sprache";

/** Steht da, solange der letzte Lauf dieses Profils ein Absturz war. */
export function Absturzhinweis({ profil }: { profil: Id }) {
  const t = useT().start;
  const lauf = useDaten((s) => s.laeufe.reduce<(typeof s.laeufe)[number] | undefined>((neu, l) => (l.profil === profil && l.begonnen > (neu?.begonnen ?? 0) ? l : neu), undefined));
  const gesehen = useAnsicht((s) => s.absturzGesehen);
  if (!lauf || lauf.laeuft || lauf.ende?.grund.art !== "absturz" || gesehen.includes(lauf.id)) return null;
  return (
    <div className="absturzhinweis">
      <TriangleAlert aria-hidden />
      <span>{t.absturzHinweis}</span>
      <button type="button" className="textknopf" onClick={() => fragen({ art: "absturz", lauf })}>
        {t.absturzGrund}
      </button>
      <Symbolknopf name={t.absturzWeg} onClick={() => setzen({ absturzGesehen: [...gesehen, lauf.id].slice(-30) })}>
        <X />
      </Symbolknopf>
    </div>
  );
}
