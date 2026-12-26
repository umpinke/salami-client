import { X } from "lucide-react";
import { useId, useRef, useState } from "react";
import { Knopf, Symbolknopf } from "../bausteine/Knopf";
import type { Freigabe as Wahl } from "../bruecke/dienste";
import { useFreunde } from "../seiten/freunde/speicher";
import { useT } from "../sprache";

const HOECHSTENS = 50;
const NAME = /^[A-Za-z0-9_]{1,16}$/;
export interface Auswahl {
  art: Wahl["art"];
  namen: string[];
}
export const alsFreigabe = ({ art, namen }: Auswahl): Wahl => (art === "leute" ? { art, namen } : { art });
export const vollstaendig = (a: Auswahl) => a.art !== "leute" || a.namen.length > 0;

/** Wer den Code benutzen darf */
export function Freigabe({ wert, aendern }: { wert: Auswahl; aendern: (wert: Auswahl) => void }) {
  const { gemein } = useT();
  const t = gemein.teilen;
  // „Teilen“ und „Ändern“ liegen übereinander; eine gemeinsame Gruppe nähme dem unteren seine Wahl weg.
  const gruppe = useId();
  const [name, setName] = useState("");
  const [fehler, setFehler] = useState("");
  const freunde = useFreunde((s) => s.stand?.liste?.freunde) ?? [];
  const leute = useRef<HTMLDivElement>(null);
  const waehlen = (art: Wahl["art"]) => {
    aendern({ ...wert, art });
    // Das Feld erscheint oft unterhalb des Sichtbaren.
    if (art === "leute") {
      requestAnimationFrame(() => {
        leute.current?.scrollIntoView({ block: "center" });
        leute.current?.querySelector("input")?.focus({ preventScroll: true });
      });
    }
  };
  const drin = (n: string) => wert.namen.some((x) => x.toLowerCase() === n.toLowerCase());
  const dazu = (n: string) => {
    if (!NAME.test(n)) return setFehler(gemein.freunde.ungueltig);
    if (!drin(n)) {
      if (wert.namen.length >= HOECHSTENS) return setFehler(t.hoechstens);
      aendern({ ...wert, namen: [...wert.namen, n] });
    }
    setName("");
    setFehler("");
  };
  const vorschlaege = freunde.filter((f) => !drin(f.name)).slice(0, 8);
  return (
    <fieldset className="freigabe">
      <legend>{t.wer}</legend>
      {(["alle", "freunde", "leute"] as const).map((art) => (
        <label key={art}>
          <input type="radio" name={gruppe} checked={wert.art === art} onChange={() => waehlen(art)} />
          <span>
            <b>{t[art]}</b>
            <small>{t[`${art}Text`]}</small>
          </span>
        </label>
      ))}
      {wert.art === "leute" && (
        <div className="freigabe-leute" ref={leute}>
          {wert.namen.length > 0 && (
            <ul className="chips">
              {wert.namen.map((n) => (
                <li key={n}>
                  {n}
                  <Symbolknopf name={t.spielerWeg(n)} onClick={() => aendern({ ...wert, namen: wert.namen.filter((x) => x !== n) })}>
                    <X />
                  </Symbolknopf>
                </li>
              ))}
            </ul>
          )}
          <div className="freigabe-neu">
            <div className="eingabe" data-niedrig data-fehler={fehler ? "" : undefined}>
              <input
                value={name}
                maxLength={16}
                placeholder={t.spieler}
                aria-label={t.spieler}
                aria-invalid={fehler ? true : undefined}
                autoComplete="off"
                spellCheck={false}
                onChange={(e) => {
                  setName(e.target.value);
                  setFehler("");
                }}
                onKeyDown={(e) => {
                  if (e.key !== "Enter") return;
                  e.preventDefault();
                  if (name.trim()) dazu(name.trim());
                }}
              />
            </div>
            <Knopf disabled={!name.trim()} onClick={() => dazu(name.trim())}>
              {t.dazu}
            </Knopf>
          </div>
          {fehler && (
            <p className="feld-fehler" role="alert">
              {fehler}
            </p>
          )}
          {vorschlaege.length > 0 && (
            <div className="vorschlaege" role="group" aria-label={t.ausListe}>
              <small>{t.ausListe}</small>
              {vorschlaege.map((f) => (
                <button key={f.uuid} type="button" onClick={() => dazu(f.name)}>
                  {f.name}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </fieldset>
  );
}
