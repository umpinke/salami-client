import type { LucideIcon } from "lucide-react";
import { useState } from "react";
import { Fehlerkasten } from "../anmeldung/Anmeldestand";
import { Knopf } from "../bausteine/Knopf";
import type { Fehler } from "../bruecke/typen";
import { Torte } from "./quests/Torte";

/** Der Knopf verschwindet mit der Seite; per Tastatur geht es im ersten Feld oder Knopf der neuen weiter. */
function fokusDanach() {
  let versuche = 0;
  const uhr = setInterval(() => {
    const blatt = document.querySelector("main.inhalt");
    const da = document.activeElement;
    if (++versuche > 80 || !blatt || (da && da !== document.body && da !== blatt && !da.closest(".einschalten"))) return clearInterval(uhr);
    const ziel = blatt.querySelector(".einschalten") ? null : (blatt.querySelector<HTMLElement>("input:not(:disabled)") ?? blatt.querySelector<HTMLElement>("button:not(:disabled)"));
    if (!ziel) return;
    ziel.focus();
    clearInterval(uhr);
  }, 100);
}

interface EinschaltenProps {
  titel: string;
  text: string;
  punkte: { symbol: LucideIcon; titel: string; text: string; wichtig?: boolean }[];
  knopf: string;
  danach: string;
  schalten: () => Promise<Fehler | null>;
}

/** Vor dem ersten Einschalten: was es bringt und was dabei gespeichert wird, ohne Kleingedrucktes. */
export function Einschalten({ titel, text, punkte, knopf, danach, schalten }: EinschaltenProps) {
  const [laedt, setLaedt] = useState(false);
  const [fehler, setFehler] = useState<Fehler | null>(null);
  return (
    <div className="einschalten">
      <Torte anteil={0.86} saat={titel} />
      <div>
        <h2>{titel}</h2>
        <p>{text}</p>
        <ul>
          {punkte.map(({ symbol: Symbol, ...p }) => (
            <li key={p.titel} data-wichtig={p.wichtig || undefined}>
              <Symbol aria-hidden />
              <div>
                <b>{p.titel}</b>
                <span>{p.text}</span>
              </div>
            </li>
          ))}
        </ul>
        {fehler && <Fehlerkasten fehler={fehler} />}
        <Knopf
          stufe="haupt"
          gross
          laedt={laedt}
          onClick={() => {
            setLaedt(true);
            setFehler(null);
            void schalten().then((f) => {
              setLaedt(false);
              setFehler(f?.abbruch ? null : f);
              if (!f) fokusDanach();
            });
          }}
        >
          {knopf}
        </Knopf>
        <small>{danach}</small>
      </div>
    </div>
  );
}
