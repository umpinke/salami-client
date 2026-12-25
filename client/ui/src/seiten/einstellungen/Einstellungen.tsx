import { Clapperboard, Coffee, Database, FolderSync, Info, RefreshCw, SlidersHorizontal, Smartphone, Users, Wrench } from "lucide-react";
import { useDeferredValue, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Dialog } from "../../bausteine/Dialog";
import { Suche } from "../../bausteine/Feld";
import { Knopf } from "../../bausteine/Knopf";
import { Zustand } from "../../bausteine/Zustand";
import { useFenster } from "../../speicher/fenster";
import { useT } from "../../sprache";
import { Clipbereich } from "../clips/Clipbereich";
import { useClipsDa } from "../clips/speicher";
import { Allgemein } from "./Allgemein";
import { Daten } from "./Daten";
import { Dienste } from "./Dienste";
import { Erweitert } from "./Erweitert";
import { Gemeinsam } from "./Gemeinsam";
import { Kontenliste } from "./Kontenliste";
import { Spiel } from "./Spiel";
import { Erklaerschalter, Suchrahmen } from "./teile";
import { Ueber } from "./Ueber";
import { Updates } from "./Updates";

const SYMBOLE = { allgemein: SlidersHorizontal, spiel: Coffee, gemeinsam: FolderSync, updates: RefreshCw, clips: Clapperboard, dienste: Smartphone, konten: Users, daten: Database, erweitert: Wrench, ueber: Info } as const;
type Bereich = keyof typeof SYMBOLE;
const BEREICHE = Object.keys(SYMBOLE) as Bereich[];
const INHALT: Record<Bereich, (p: { zu: () => void }) => ReactNode> = { allgemein: Allgemein, spiel: Spiel, gemeinsam: Gemeinsam, updates: Updates, clips: Clipbereich, dienste: Dienste, konten: Kontenliste, daten: Daten, erweitert: Erweitert, ueber: Ueber };

/** Alle Einstellungen des Launchers. Jede Änderung gilt sofort. */
export default function Einstellungen({ zu }: { zu: () => void }) {
  const t = useT();
  const e = t.dialogSeiten.einstellungen;
  // Aufnehmen gibt es nur unter Windows und macOS.
  const mitClips = useClipsDa();
  const alle = BEREICHE.filter((b) => b !== "clips" || mitClips);
  const [bereich, setBereich] = useState<Bereich>(() => useFenster.getState().einstellungen ?? "allgemein");
  const [text, setText] = useState("");
  const suche = useDeferredValue(text.trim());
  const reiter = useRef<HTMLDivElement>(null);
  const waehlen = (b: Bereich) => {
    setText("");
    setBereich(b);
  };
  const taste = (k: KeyboardEvent) => {
    const jetzt = alle.indexOf(bereich);
    const ziel = { ArrowDown: (jetzt + 1) % alle.length, ArrowUp: (jetzt - 1 + alle.length) % alle.length, Home: 0, End: alle.length - 1 }[k.key];
    if (ziel === undefined) return;
    k.preventDefault();
    waehlen(alle[ziel] ?? "allgemein");
    reiter.current?.querySelectorAll<HTMLElement>("[role=tab]")[ziel]?.focus();
  };
  return (
    <Dialog titel={e.titel} zu={zu} breit>
      <Erklaerschalter />
      <div className="einstellungen">
        <div className="eseite">
          <Suche name={e.suchen} wert={text} aendern={setText} />
          <div className="ereiter" role="tablist" aria-orientation="vertical" aria-label={e.bereich} ref={reiter} onKeyDown={taste}>
            {alle.map((b) => {
              const Symbol = SYMBOLE[b];
              const an = !suche && b === bereich;
              return (
                <button key={b} type="button" role="tab" id={`e-${b}`} aria-selected={an} aria-controls="e-inhalt" tabIndex={b === bereich ? 0 : -1} data-fokus={b === bereich || undefined} onClick={() => waehlen(b)}>
                  <Symbol aria-hidden />
                  {e.bereiche[b]}
                </button>
              );
            })}
          </div>
        </div>
        <div className="eblatt" id="e-inhalt" role="tabpanel" aria-label={suche ? e.ergebnis : e.bereiche[bereich]} key={suche ? "suche" : bereich}>
          {(suche ? alle : [bereich]).map((b) => {
            const Inhalt = INHALT[b];
            return (
              <Suchrahmen key={b} value={{ suche, bereich: e.bereiche[b] }}>
                <Inhalt zu={zu} />
              </Suchrahmen>
            );
          })}
          {suche && (
            <div className="ekeine">
              <Zustand titel={e.keineTreffer} text={e.keineTrefferText(suche)} knoepfe={<Knopf onClick={() => setText("")}>{e.sucheLeeren}</Knopf>} />
            </div>
          )}
        </div>
      </div>
    </Dialog>
  );
}
