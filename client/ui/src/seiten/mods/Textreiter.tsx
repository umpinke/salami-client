import { useRef, type KeyboardEvent } from "react";

interface TextreiterProps<W extends string> {
  name: string;
  wert: W;
  liste: { wert: W; text: string; anzahl?: number }[];
  aendern: (wert: W) => void;
}

/** Reiter als schlichter Text mit Strich; Pfeiltasten wandern. */
export function Textreiter<W extends string>({ name, wert, liste, aendern }: TextreiterProps<W>) {
  const gruppe = useRef<HTMLDivElement>(null);
  const taste = (e: KeyboardEvent) => {
    const stelle = liste.findIndex((r) => r.wert === wert);
    const ziel = { ArrowRight: (stelle + 1) % liste.length, ArrowLeft: (stelle - 1 + liste.length) % liste.length, Home: 0, End: liste.length - 1 }[e.key];
    const neu = ziel === undefined || e.altKey ? undefined : liste[ziel];
    if (!neu || ziel === undefined) return;
    e.preventDefault();
    aendern(neu.wert);
    gruppe.current?.querySelectorAll<HTMLElement>("[role=tab]")[ziel]?.focus();
  };
  return (
    <div className="textreiter" role="tablist" aria-label={name} ref={gruppe} onKeyDown={taste}>
      {liste.map((r) => (
        <button key={r.wert} type="button" role="tab" aria-selected={r.wert === wert} tabIndex={r.wert === wert ? 0 : -1} onClick={() => aendern(r.wert)}>
          {r.text}
          {r.anzahl !== undefined && <small>{r.anzahl}</small>}
        </button>
      ))}
    </div>
  );
}
