import { Search, X } from "lucide-react";
import { useId, type InputHTMLAttributes } from "react";
import { useT } from "../sprache";
import { Symbolknopf } from "./Knopf";

interface FeldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "onChange"> {
  name: string;
  wert: string;
  aendern: (wert: string) => void;
  fehler?: string;
}

export function Feld({ name, wert, aendern, fehler, ...rest }: FeldProps) {
  const id = useId();
  return (
    <div className="feld">
      <label className="feld-name" htmlFor={id}>
        {name}
      </label>
      <div className="eingabe" data-fehler={fehler ? "" : undefined}>
        <input
          id={id}
          value={wert}
          onChange={(e) => aendern(e.target.value)}
          autoComplete="off"
          spellCheck={false}
          aria-invalid={fehler ? true : undefined}
          aria-describedby={fehler ? `${id}-f` : undefined}
          {...rest}
        />
      </div>
      {fehler && (
        <span className="feld-fehler" id={`${id}-f`} role="alert">
          {fehler}
        </span>
      )}
    </div>
  );
}

interface SucheProps {
  /** steht als Platzhalter im Feld und ist sein Name */
  name: string;
  wert: string;
  aendern: (wert: string) => void;
}

export function Suche({ name, wert, aendern }: SucheProps) {
  const t = useT();
  return (
    <div className="eingabe suche" data-niedrig>
      <Search aria-hidden />
      <input
        type="search"
        placeholder={name}
        aria-label={name}
        value={wert}
        onChange={(e) => aendern(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Escape" || !wert) return;
          e.preventDefault();
          e.stopPropagation();
          aendern("");
        }}
        autoComplete="off"
        spellCheck={false}
      />
      {wert && (
        <Symbolknopf name={t.allgemein.leeren} onClick={() => aendern("")}>
          <X />
        </Symbolknopf>
      )}
    </div>
  );
}
