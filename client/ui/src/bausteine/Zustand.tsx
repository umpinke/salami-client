import type { ReactNode } from "react";
import { MiniScheibe } from "../scheibe/MiniScheibe";

interface ZustandProps {
  titel: string;
  text?: string;
  knoepfe?: ReactNode;
  laedt?: boolean;
  fehler?: boolean;
}

/** Leer, keine Treffer, Fehler oder lädt: eine Scheibe, ein Satz, eine Handlung */
export function Zustand({ titel, text, knoepfe, laedt, fehler }: ZustandProps) {
  return (
    <div className="zustand" role={fehler ? "alert" : "status"}>
      <MiniScheibe saat="zustand" className={`zustand-bild ${laedt ? "dreht" : ""}`} />
      <h2>{titel}</h2>
      {text && <p>{text}</p>}
      {knoepfe && <div className="zustand-knoepfe">{knoepfe}</div>}
    </div>
  );
}

/** Ohne `anteil` läuft der Balken unbestimmt. */
export function Balken({ name, anteil }: { name: string; anteil?: number }) {
  const fest = anteil !== undefined;
  return (
    <div
      className="balken"
      role="progressbar"
      aria-label={name}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={fest ? Math.round(anteil * 100) : undefined}
      data-unbestimmt={fest ? undefined : ""}
    >
      <span style={fest ? { transform: `scaleX(${anteil})` } : undefined} />
    </div>
  );
}
