import { useId, useRef, type KeyboardEvent, type ReactNode } from "react";

interface SchalterProps {
  name: string;
  erklaerung?: string;
  an: boolean;
  aendern: (an: boolean) => void;
  gesperrt?: boolean;
}

/** Zeile mit Name, Erklärung und Schalter */
export function Schalterzeile({ name, erklaerung, an, aendern, gesperrt }: SchalterProps) {
  const id = useId();
  return (
    <div className="schalterzeile">
      <div>
        <b id={id}>{name}</b>
        {erklaerung && <small id={`${id}-e`}>{erklaerung}</small>}
      </div>
      <button
        type="button"
        role="switch"
        className="schalter"
        aria-checked={an}
        disabled={gesperrt}
        aria-labelledby={id}
        aria-describedby={erklaerung ? `${id}-e` : undefined}
        onClick={() => aendern(!an)}
      />
    </div>
  );
}

export interface Moeglichkeit<W extends string> {
  wert: W;
  text: string;
  symbol?: ReactNode;
  anzahl?: number;
  aus?: boolean;
  /** nur das Symbol zeigen, der Text wird Name und Hinweis */
  nurSymbol?: boolean;
}

interface UmschalterProps<W extends string> {
  name: string;
  wert: W;
  liste: Moeglichkeit<W>[];
  aendern: (wert: W) => void;
}

/** Wenige gleichrangige Möglichkeiten nebeneinander; Pfeiltasten wandern. */
export function Umschalter<W extends string>({ name, wert, liste, aendern }: UmschalterProps<W>) {
  const gruppe = useRef<HTMLDivElement>(null);
  const taste = (e: KeyboardEvent) => {
    const schritt = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!schritt || e.altKey) return;
    e.preventDefault();
    const offen = liste.filter((m) => !m.aus);
    const stelle = offen.findIndex((m) => m.wert === wert);
    const ziel = offen[(stelle + schritt + offen.length) % offen.length];
    if (!ziel) return;
    aendern(ziel.wert);
    const knoepfe = gruppe.current?.querySelectorAll<HTMLElement>("button");
    knoepfe?.[liste.indexOf(ziel)]?.focus();
  };
  const fokusziel = liste.some((m) => m.wert === wert) ? wert : liste[0]?.wert;
  return (
    <div className="umschalter" role="radiogroup" aria-label={name} ref={gruppe} onKeyDown={taste}>
      {liste.map((m) => (
        <button
          key={m.wert}
          type="button"
          role="radio"
          aria-checked={m.wert === wert}
          aria-label={m.nurSymbol ? m.text : undefined}
          data-hinweis={m.nurSymbol ? m.text : undefined}
          tabIndex={m.wert === fokusziel ? 0 : -1}
          disabled={m.aus}
          onClick={() => aendern(m.wert)}
        >
          {m.symbol}
          {!m.nurSymbol && m.text}
          {m.anzahl !== undefined && <small>{m.anzahl}</small>}
        </button>
      ))}
    </div>
  );
}
