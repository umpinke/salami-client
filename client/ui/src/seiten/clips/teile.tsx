import { useState } from "react";
import { Dialog, Rueckfrage } from "../../bausteine/Dialog";
import { Feld } from "../../bausteine/Feld";
import { Knopf } from "../../bausteine/Knopf";
import { Zustand } from "../../bausteine/Zustand";
import { befehle } from "../../bruecke/befehle";
import type { Clip } from "../../bruecke/clips";
import type { Freund } from "../../bruecke/dienste";
import { useAnsicht } from "../../speicher/ansicht";
import { alsFehler, fehlerMelden, useDaten } from "../../speicher/daten";
import { melden } from "../../speicher/meldungen";
import { gehen } from "../../speicher/seiten";
import { useT, wann, type Sprache } from "../../sprache";
import { Kopf } from "../freunde/Kopf";
import { anhaengen, oeffnen, useFreunde } from "../freunde/speicher";
import { groesse } from "../profil/teile";
import { tasteZeigen } from "./modell";
import { clipErsetzen } from "./speicher";

/** So groß darf ein Clip im Chat sein. */
export const CHATGRENZE = 50 * 1024 * 1024;

export const useMac = () => useDaten((s) => s.programm?.system === "macos");

export function useTaste() {
  const mac = useMac();
  const sprache = useAnsicht((s) => s.sprache);
  return (kuerzel: string) => tasteZeigen(kuerzel, sprache, mac);
}

/** Neues als „vor 5 Minuten“, Älteres mit Datum */
export function zeitpunkt(zeit: number, sprache: Sprache, jetzt = Date.now()): string {
  if (jetzt - zeit < 86_400_000) return wann(zeit, sprache, jetzt);
  const jahr = new Date(zeit).getFullYear() === new Date(jetzt).getFullYear() ? undefined : "numeric";
  return new Intl.DateTimeFormat(sprache, { day: "numeric", month: "short", year: jahr, hour: "2-digit", minute: "2-digit" }).format(zeit);
}

export function Umbenennen({ clip, zu }: { clip: Clip; zu: () => void }) {
  const t = useT();
  const c = t.clips;
  const [name, setName] = useState(clip.name);
  const [fehler, setFehler] = useState<string>();
  const [laedt, setLaedt] = useState(false);
  const fertig = async () => {
    const neu = name.trim();
    if (!neu || laedt) return;
    if (neu === clip.name) return zu();
    setLaedt(true);
    try {
      clipErsetzen(clip.id, await befehle.clip_umbenennen({ clip: clip.id, name: neu }));
      zu();
    } catch (f) {
      const e = alsFehler(f);
      setFehler(`${e.titel} ${e.text}`.trim());
      setLaedt(false);
    }
  };
  return (
    <Dialog
      titel={c.umbenennen}
      zu={zu}
      schmal
      fuss={
        <>
          <Knopf onClick={zu}>{t.allgemein.abbrechen}</Knopf>
          <Knopf stufe="haupt" laedt={laedt} disabled={!name.trim()} onClick={() => void fertig()}>
            {c.speichern}
          </Knopf>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void fertig();
        }}
      >
        <Feld name={c.name} wert={name} aendern={(w) => (setFehler(undefined), setName(w))} fehler={fehler} maxLength={80} data-fokus onFocus={(e) => e.currentTarget.select()} />
      </form>
    </Dialog>
  );
}

export function Loeschen({ clip, zu }: { clip: Clip; zu: () => void }) {
  const c = useT().clips;
  const [laedt, setLaedt] = useState(false);
  const los = async () => {
    setLaedt(true);
    try {
      await befehle.clip_loeschen({ clip: clip.id });
      zu();
      clipErsetzen(clip.id, null);
      melden("gut", c.geloescht(clip.name));
    } catch (f) {
      fehlerMelden(f);
      zu();
    }
  };
  return (
    <Rueckfrage titel={c.loeschenTitel} ja={c.loeschen} gefahr laedt={laedt} bestaetigen={() => void los()} zu={zu}>
      <p>{c.loeschenText(clip.name)}</p>
    </Rueckfrage>
  );
}

/** Schickt einen Clip ins Gespräch und zeigt es: Dort sieht man, wie weit er ist. */
export async function clipSenden(freund: Freund, clip: Clip) {
  const marke = await befehle.clip_anhaengen({ clip: clip.id });
  anhaengen(freund.uuid, { art: "datei", datei: marke.datei }, marke.name);
}

export function Senden({ clip, zu }: { clip: Clip; zu: () => void }) {
  const c = useT().clips;
  const sprache = useAnsicht((s) => s.sprache);
  const stand = useFreunde((s) => s.stand);
  const [an, setAn] = useState<string | null>(null);
  const freunde = stand?.verbindung === "verbunden" ? (stand.liste?.freunde ?? []) : [];
  const los = async (f: Freund) => {
    setAn(f.uuid);
    try {
      await clipSenden(f, clip);
      zu();
      oeffnen(f.uuid);
      gehen("freunde");
    } catch (e) {
      fehlerMelden(e);
      setAn(null);
    }
  };
  return (
    <Dialog titel={c.sendenTitel} zu={zu} schmal>
      {clip.groesse > CHATGRENZE ? (
        <p>{c.sendenGross(groesse(clip.groesse, sprache))}</p>
      ) : !freunde.length ? (
        <Zustand
          titel={c.sendenOhne}
          knoepfe={
            <Knopf
              onClick={() => {
                zu();
                gehen("freunde");
              }}
            >
              {c.sendenOhneKnopf}
            </Knopf>
          }
        />
      ) : (
        <ul className="clipfreunde">
          {freunde
            .toSorted((a, b) => Number(!!b.status) - Number(!!a.status) || a.name.localeCompare(b.name))
            .map((f) => (
              <li key={f.uuid}>
                <button type="button" aria-label={c.sendenZu(f.name)} disabled={an !== null} aria-busy={an === f.uuid || undefined} onClick={() => void los(f)}>
                  <Kopf von={f} />
                  <span>{f.name}</span>
                  {f.status && <i className="punkt" aria-hidden />}
                </button>
              </li>
            ))}
        </ul>
      )}
    </Dialog>
  );
}
