// Kleine Bauteile, die mehrere Reiter dieser Seite brauchen.
import { Check, Minus, RefreshCw, X } from "lucide-react";
import { useId, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { stelleVon, type Stelle } from "../../bausteine/ebene";
import { Knopf, Symbolknopf } from "../../bausteine/Knopf";
import { Balken, Zustand } from "../../bausteine/Zustand";
import type { Fehler, Profil, Profilaenderung } from "../../bruecke/typen";
import { befehle } from "../../bruecke/befehle";
import { alsFehler, fehlerMelden, profileLaden, useDaten, useLauf } from "../../speicher/daten";
import { prozent, useT, type Sprache } from "../../sprache";
import { useAnsicht } from "../../speicher/ansicht";
import { arbeitAbbrechen, type Arbeit } from "./arbeit";

/** Ändert ein Profil. Lehnt der Spieler die native Rückfrage ab, bleibt einfach alles, wie es war. */
export async function aendern(profil: string, aenderung: Profilaenderung): Promise<boolean> {
  try {
    const neu = await befehle.profil_aendern({ profil, aenderung });
    // Gleich zeigen; die Liste kommt danach ohnehin neu.
    useDaten.setState((s) => ({ profile: s.profile?.map((p) => (p.id === neu.id ? neu : p)) ?? null }));
    await profileLaden();
    return true;
  } catch (f) {
    if (alsFehler(f).code !== "bestaetigung_noetig") fehlerMelden(f);
    return false;
  }
}

export function groesse(bytes: number, sprache: Sprache): string {
  const einheiten = ["byte", "kilobyte", "megabyte", "gigabyte", "terabyte"];
  let stufe = 0;
  let wert = bytes;
  while (wert >= 1000 && stufe < einheiten.length - 1) {
    wert /= 1000;
    stufe++;
  }
  return new Intl.NumberFormat(sprache, { style: "unit", unit: einheiten[stufe], unitDisplay: "short", maximumFractionDigits: wert < 10 && stufe > 1 ? 1 : 0 }).format(wert);
}

export const datum = (zeit: number, sprache: Sprache) => new Intl.DateTimeFormat(sprache, { dateStyle: "medium", timeStyle: "short" }).format(zeit);

interface HakenProps {
  name: string;
  an: boolean | "teils";
  aendern: (e: MouseEvent) => void;
}

export function Haken({ name, an, aendern }: HakenProps) {
  return (
    <button
      type="button"
      role="checkbox"
      className="haken"
      aria-checked={an === "teils" ? "mixed" : an}
      aria-label={name}
      onClick={(e) => {
        e.stopPropagation();
        aendern(e);
      }}
    >
      {an === "teils" ? <Minus aria-hidden /> : an ? <Check aria-hidden /> : null}
    </button>
  );
}

/** `arbeitet` sperrt ihn, ohne ihm den Fokus zu nehmen. */
export function Kippschalter({ name, an, aus, arbeitet, aendern }: { name: string; an: boolean; aus?: boolean; arbeitet?: boolean; aendern: (an: boolean) => void }) {
  return (
    <button type="button" role="switch" className="schalter" aria-checked={an} aria-label={name} aria-busy={arbeitet || undefined} disabled={aus} onClick={() => !arbeitet && aendern(!an)} />
  );
}

/** Erscheint erst nach einem Moment, damit schnelles Laden nicht flackert. */
export function Laedt({ titel }: { titel: string }) {
  return (
    <div className="spaeter">
      <Zustand laedt titel={titel} />
    </div>
  );
}

export function Kaputt({ titel, fehler, nochmal }: { titel: string; fehler: Fehler; nochmal: () => void }) {
  const t = useT();
  return (
    <Zustand
      fehler
      titel={titel}
      text={`${fehler.titel} ${fehler.text}`.trim()}
      knoepfe={
        <Knopf symbol={<RefreshCw aria-hidden />} onClick={nochmal}>
          {t.allgemein.nochmal}
        </Knopf>
      }
    />
  );
}

/** Eine laufende Aktion mit Abbrechen, als Zeile über der Liste */
export function Laufzeile({ text, arbeit }: { text: string; arbeit: Arbeit }) {
  const t = useT();
  const sprache = useAnsicht((s) => s.sprache);
  return (
    <div className="laufzeile" role="status">
      <span>{text}</span>
      <Balken name={text} anteil={arbeit.anteil} />
      <small>{arbeit.anteil !== undefined && prozent(arbeit.anteil, sprache)}</small>
      <Symbolknopf name={t.allgemein.abbrechen} onClick={() => arbeitAbbrechen(arbeit)}>
        <X />
      </Symbolknopf>
    </div>
  );
}

/** „Gilt nach Neustart“, solange dieses Profil läuft */
export function Laufhinweis({ profil }: { profil: Profil }) {
  const t = useT().profilSeite;
  const lauf = useLauf(profil.id);
  if (!lauf) return null;
  return (
    <p className="laufhinweis" role="status">
      <i className="punkt" />
      {t.laeuftHinweis}
    </p>
  );
}

interface TextProps {
  name: string;
  wert: string;
  /** Verlassen oder Eingabe speichert, Esc nimmt zurück. `false`: abgelehnt, das Alte gilt wieder. */
  speichern: (wert: string) => Promise<boolean> | void;
  platzhalter?: string;
  hilfe?: string;
  mehrzeilig?: boolean;
  maxLength?: number;
  /** leer geht nicht: das Alte kommt zurück */
  pflicht?: boolean;
}

/** Textfeld, das beim Verlassen speichert */
export function Textfeld({ name, wert, speichern, platzhalter, hilfe, mehrzeilig, maxLength, pflicht }: TextProps) {
  const id = useId();
  const [text, setText] = useState(wert);
  const [bisher, setBisher] = useState(wert);
  if (bisher !== wert) {
    setBisher(wert);
    setText(wert);
  }
  const zurueck = useRef(false);
  const fertig = async () => {
    if (zurueck.current) {
      zurueck.current = false;
      return;
    }
    const neu = text.trim();
    if (neu === wert || (pflicht && !neu)) return setText(wert);
    if ((await speichern(neu)) === false) setText(wert);
  };
  const eigenschaften = {
    id,
    value: text,
    placeholder: platzhalter,
    maxLength,
    spellCheck: false,
    autoComplete: "off",
    "aria-describedby": hilfe ? `${id}-h` : undefined,
    onBlur: () => void fertig(),
    onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
      if (e.key === "Enter" && (!mehrzeilig || e.ctrlKey)) {
        e.preventDefault();
        e.currentTarget.blur();
      }
      if (e.key === "Escape" && text !== wert) {
        e.preventDefault();
        e.stopPropagation();
        zurueck.current = true;
        setText(wert);
        e.currentTarget.blur();
      }
    },
  };
  return (
    <div className="feld">
      <label className="feld-name" htmlFor={id}>
        {name}
      </label>
      <div className="eingabe" data-mehrzeilig={mehrzeilig || undefined}>
        {mehrzeilig ? <textarea rows={2} {...eigenschaften} onChange={(e) => setText(e.target.value)} /> : <input {...eigenschaften} onChange={(e) => setText(e.target.value)} />}
      </div>
      {hilfe && (
        <small className="feld-hilfe" id={`${id}-h`}>
          {hilfe}
        </small>
      )}
    </div>
  );
}

/** Menü einer Zeile: am Knopf (noch ein Klick schließt) oder per Rechtsklick an der Maus */
export function useZeilenmenue<T extends { id: string }>() {
  const [offen, setOffen] = useState<{ eintrag: T; an: Stelle } | null>(null);
  return {
    offen,
    zu: () => setOffen(null),
    amKnopf: (eintrag: T, e: MouseEvent) => {
      const an = stelleVon(e.currentTarget);
      setOffen((m) => (m?.eintrag.id === eintrag.id ? null : { eintrag, an }));
    },
    anDerMaus: (eintrag: T, e: MouseEvent) => {
      e.preventDefault();
      setOffen({ eintrag, an: { links: e.clientX, rechts: e.clientX, oben: e.clientY, unten: e.clientY } });
    },
  };
}

export function Werkzeug({ children }: { children: ReactNode }) {
  return <div className="werkzeug pwerkzeug">{children}</div>;
}
