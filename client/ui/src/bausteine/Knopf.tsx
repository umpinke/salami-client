import { LoaderCircle } from "lucide-react";
import type { ButtonHTMLAttributes, ReactNode, Ref } from "react";

interface KnopfProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** `haupt` (Creme) gibt es je Ansicht genau einmal. */
  stufe?: "haupt" | "feld" | "still" | "gefahr";
  gross?: boolean;
  laedt?: boolean;
  symbol?: ReactNode;
  ref?: Ref<HTMLButtonElement>;
}

export function Knopf({ stufe = "feld", gross, laedt, symbol, children, disabled, className = "", ...rest }: KnopfProps) {
  return (
    <button
      type="button"
      className={`knopf ${className}`}
      data-stufe={stufe}
      data-gross={gross || undefined}
      aria-busy={laedt || undefined}
      disabled={disabled || laedt}
      {...rest}
    >
      {laedt ? <LoaderCircle className="dreht" aria-hidden /> : symbol}
      {children}
    </button>
  );
}

interface SymbolknopfProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Name für Vorleseprogramme, zugleich Hinweis unter der Maus */
  name: string;
  gedrueckt?: boolean;
  ref?: Ref<HTMLButtonElement>;
}

export function Symbolknopf({ name, gedrueckt, children, className = "", ...rest }: SymbolknopfProps) {
  return (
    <button
      type="button"
      className={`symbolknopf ${className}`}
      aria-label={name}
      aria-pressed={gedrueckt}
      data-hinweis={name}
      {...rest}
    >
      {children}
    </button>
  );
}
