import { befehle } from "../bruecke/befehle";
import { useT } from "../sprache";

export function Fensterknoepfe() {
  const t = useT().leiste;
  const zeichen = (d: string) => (
    <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden>
      <path d={d} />
    </svg>
  );
  return (
    <div className="fensterknoepfe">
      <button type="button" aria-label={t.minimieren} onClick={() => void befehle.fenster_minimieren()}>
        {zeichen("M2 6h8")}
      </button>
      <button type="button" aria-label={t.maximieren} onClick={() => void befehle.fenster_maximieren()}>
        {zeichen("M3.5 2h5A1.5 1.5 0 0 1 10 3.5v5A1.5 1.5 0 0 1 8.5 10h-5A1.5 1.5 0 0 1 2 8.5v-5A1.5 1.5 0 0 1 3.5 2z")}
      </button>
      <button type="button" data-zu aria-label={t.schliessen} onClick={() => void befehle.fenster_schliessen({ sofort: false })}>
        {zeichen("M2.2 2.2l7.6 7.6M9.8 2.2L2.2 9.8")}
      </button>
    </div>
  );
}
