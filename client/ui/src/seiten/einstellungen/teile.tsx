// Zeilen und Abschnitte der Einstellungen. Bei einer Suche blendet sich jede Zeile selbst aus, die nicht passt.
import { CircleHelp, Minus, Plus } from "lucide-react";
import { createContext, use, useId, useState, type ReactNode } from "react";
import { Symbolknopf } from "../../bausteine/Knopf";
import { befehle } from "../../bruecke/befehle";
import type { Einstellungsaenderung } from "../../bruecke/typen";
import { useAnsicht } from "../../speicher/ansicht";
import { alsFehler, fehlerMelden, useDaten } from "../../speicher/daten";
import { useT } from "../../sprache";
import type { Geladen } from "../profil/arbeit";
import { Kippschalter } from "../profil/teile";
import { passt } from "./suche";

export const Suchrahmen = createContext({ suche: "", bereich: "" });
const Abschnittsname = createContext("");

export function Abschnitt({ titel, children }: { titel: string; children: ReactNode }) {
  const id = useId();
  const { suche, bereich } = use(Suchrahmen);
  return (
    <Abschnittsname value={titel}>
      <section className="eabschnitt" aria-labelledby={id}>
        <h3 id={id}>
          {suche && bereich !== titel && <small>{bereich}</small>}
          {titel}
        </h3>
        {children}
      </section>
    </Abschnittsname>
  );
}

interface ZeileProps {
  name: string;
  /** steht hinter dem „?“ */
  text: string;
  /** immer sichtbar: aktueller Wert oder Warnung */
  stand?: ReactNode;
  warnung?: string;
  /** weitere Wörter, unter denen man sie sucht */
  auch?: string;
  /** Bedienung rechts */
  children?: ReactNode;
  /** volle Breite darunter */
  unten?: ReactNode;
}

export function Zeile({ name, text, stand, warnung, auch, children, unten }: ZeileProps) {
  const t = useT().dialogSeiten.einstellungen;
  const id = useId();
  const { suche, bereich } = use(Suchrahmen);
  const abschnitt = use(Abschnittsname);
  const alle = useAnsicht((s) => s.erklaerungenOffen);
  const [auf, setAuf] = useState(false);
  if (suche && !passt(suche, name, text, auch, abschnitt, bereich)) return null;
  const offen = alle || auf;
  return (
    <div className="ezeile" role="group" aria-labelledby={id} aria-describedby={offen ? `${id}-e` : undefined}>
      <div className="ezeile-kopf">
        <div className="ezeile-name">
          <b id={id}>{name}</b>
          {!alle && (
            <button type="button" className="efrage" aria-expanded={auf} aria-controls={`${id}-e`} aria-label={t.erklaerung(name)} onClick={() => setAuf(!auf)}>
              ?
            </button>
          )}
        </div>
        {children && <div className="ezeile-ende">{children}</div>}
      </div>
      {stand && <p className="ezeile-stand">{stand}</p>}
      {offen && (
        <p className="ezeile-text" id={`${id}-e`}>
          {text}
        </p>
      )}
      {warnung && <p className="ezeile-warnung">{warnung}</p>}
      {unten}
    </div>
  );
}

export function Kippzeile({ an, aendern, ...rest }: Omit<ZeileProps, "children"> & { an: boolean; aendern: (an: boolean) => void }) {
  return (
    <Zeile {...rest}>
      <Kippschalter name={rest.name} an={an} aendern={aendern} />
    </Zeile>
  );
}

interface ZaehlerProps {
  weniger: string;
  mehr: string;
  text: string;
  unten: boolean;
  oben: boolean;
  schritt: (richtung: 1 | -1) => void;
}

export function Zaehler({ weniger, mehr, text, unten, oben, schritt }: ZaehlerProps) {
  return (
    <div className="ezaehler">
      <Symbolknopf name={weniger} disabled={unten} onClick={() => schritt(-1)}>
        <Minus />
      </Symbolknopf>
      <span aria-live="polite">{text}</span>
      <Symbolknopf name={mehr} disabled={oben} onClick={() => schritt(1)}>
        <Plus />
      </Symbolknopf>
    </div>
  );
}

/** Zeigt erst wenige Einträge, der Rest kommt auf Wunsch. */
export function Kurzliste<T>({ alle, kurz, zeile }: { alle: T[]; kurz: number; zeile: (eintrag: T) => ReactNode }) {
  const t = useT().dialogSeiten.einstellungen;
  const [ganz, setGanz] = useState(false);
  const zeigen = ganz || alle.length <= kurz + 1 ? alle : alle.slice(0, kurz);
  return (
    <>
      <ul className="eliste">{zeigen.map(zeile)}</ul>
      {zeigen.length < alle.length && (
        <button type="button" className="textknopf" onClick={() => setGanz(true)}>
          {t.alleZeigen(alle.length)}
        </button>
      )}
    </>
  );
}

/** Eine Liste, die noch lädt oder nicht zu lesen war */
export function Stand({ von }: { von: Pick<Geladen<unknown>, "daten" | "fehler" | "nochmal"> }) {
  const t = useT();
  if (von.daten) return null;
  if (!von.fehler) return <p className="ezeile-stand">{t.dialogSeiten.einstellungen.laedt}</p>;
  return (
    <p className="ezeile-warnung" role="alert">
      {von.fehler.titel}{" "}
      <button type="button" className="textknopf" onClick={von.nochmal}>
        {t.allgemein.nochmal}
      </button>
    </p>
  );
}

export function Erklaerschalter() {
  const t = useT().dialogSeiten.einstellungen;
  const an = useAnsicht((s) => s.erklaerungenOffen);
  return (
    <button type="button" className="ealle" aria-pressed={an} onClick={() => useAnsicht.setState({ erklaerungenOffen: !an })}>
      <CircleHelp aria-hidden />
      {an ? t.erklaerungenAus : t.erklaerungenAn}
    </button>
  );
}

/** Bei Heiklem fragt das Programm selbst nach. Ein Nein ist kein Fehler, es bleibt einfach beim Alten. */
export const ohneNein = (f: unknown) => {
  if (alsFehler(f).code !== "bestaetigung_noetig") fehlerMelden(f);
};

export async function aendern(aenderung: Einstellungsaenderung): Promise<boolean> {
  try {
    useDaten.setState({ einstellungen: await befehle.einstellungen_aendern({ aenderung }) });
    return true;
  } catch (f) {
    ohneNein(f);
    return false;
  }
}
