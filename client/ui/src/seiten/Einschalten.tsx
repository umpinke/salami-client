import type { LucideIcon } from "lucide-react";
import { useState } from "react";
import { Fehlerkasten } from "../anmeldung/Anmeldestand";
import { Knopf } from "../bausteine/Knopf";
import type { Fehler } from "../bruecke/typen";
import { Torte } from "./quests/Torte";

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
