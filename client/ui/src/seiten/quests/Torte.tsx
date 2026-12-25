import { MiniScheibe } from "../../scheibe/MiniScheibe";

/** Fortschritt als Salami, die Stück für Stück ganz wird. Den Wert nennt der Text daneben. */
export function Torte({ anteil, saat, className = "" }: { anteil: number; saat: string; className?: string }) {
  return (
    <span className={`torte ${className}`} style={{ "--anteil": `${Math.round(anteil * 1000) / 10}%` } as React.CSSProperties} aria-hidden>
      <MiniScheibe saat={saat} />
      {anteil > 0 && <MiniScheibe saat={saat} className="torte-stueck" />}
    </span>
  );
}

/** Salami-Punkt neben einer Zahl */
export function Punkt() {
  return <MiniScheibe saat="punkt" className="salamipunkt" />;
}
