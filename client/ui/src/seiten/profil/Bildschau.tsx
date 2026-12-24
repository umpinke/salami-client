import { ChevronLeft, ChevronRight, Copy, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Knopf, Symbolknopf } from "../../bausteine/Knopf";
import { bildVomScreenshot, bildVomScreenshotKlein } from "../../bruecke/befehle";
import type { Profil, Screenshot } from "../../bruecke/typen";
import { useAnsicht } from "../../speicher/ansicht";
import { useT } from "../../sprache";
import { kopieren } from "./Screenshots";
import { datum } from "./teile";

const DANEBEN = 4;

interface BildschauProps {
  profil: Profil;
  liste: Screenshot[];
  name: string;
  zeigen: (name: string) => void;
  loeschen: (name: string) => void;
  zu: () => void;
}

/** Ein Screenshot über dem ganzen Fenster: Pfeile blättern, Leertaste vergrößert, Entf löscht, Esc schließt. */
export function Bildschau({ profil, liste, name, zeigen, loeschen, zu }: BildschauProps) {
  const t = useT();
  const s = t.profilSeite.screenshots;
  const sprache = useAnsicht((a) => a.sprache);
  const kasten = useRef<HTMLDialogElement>(null);
  const [nah, setNah] = useState<string | null>(null);
  const [kaputt, setKaputt] = useState<string | null>(null);
  const stelle = liste.findIndex((b) => b.name === name);
  const bild = liste[stelle];
  const gross = nah === name;

  useEffect(() => {
    const d = kasten.current;
    const vorher = document.activeElement as HTMLElement | null;
    if (d && !d.open) d.showModal();
    d?.focus();
    return () => {
      d?.close();
      if (vorher?.isConnected) vorher.focus();
    };
  }, []);

  if (!bild) return null;
  const blaettern = (n: number) => {
    const ziel = liste[(n + liste.length) % liste.length];
    if (ziel) zeigen(ziel.name);
  };
  const ab = Math.max(0, Math.min(stelle - DANEBEN, liste.length - 2 * DANEBEN - 1));
  const titel = datum(bild.geaendert, sprache);
  return (
    <dialog
      ref={kasten}
      className="bildschau"
      aria-label={titel}
      tabIndex={-1}
      onCancel={(e) => {
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        zu();
      }}
      onKeyDown={(e) => {
        // Die Rückfrage zum Löschen liegt darüber und hat eigene Tasten.
        if ((e.target as Element).closest("dialog") !== e.currentTarget) return;
        if (e.key === "ArrowRight") blaettern(stelle + 1);
        else if (e.key === "ArrowLeft") blaettern(stelle - 1);
        else if (e.key === "Home") blaettern(0);
        else if (e.key === "End") blaettern(liste.length - 1);
        else if (e.key === "Delete") loeschen(name);
        else if (e.key === "c" && (e.ctrlKey || e.metaKey)) kopieren(profil, name, s.kopiert);
        else if (e.key === " " && !(e.target as Element).closest("button")) setNah(gross ? null : name);
        else return;
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      <div className="bildschau-kopf">
        <b>{titel}</b>
        <span role="status">{s.von(stelle + 1, liste.length)}</span>
        {bild.masse && <span>{bild.masse.join(" × ")}</span>}
        <div>
          <Knopf symbol={<Copy aria-hidden />} onClick={() => kopieren(profil, name, s.kopiert)}>
            {s.kopieren}
          </Knopf>
          <Knopf symbol={<Trash2 aria-hidden />} onClick={() => loeschen(name)}>
            {t.profile.loeschen}
          </Knopf>
          <Symbolknopf name={t.allgemein.schliessen} onClick={zu}>
            <X />
          </Symbolknopf>
        </div>
      </div>
      <div className="bildschau-mitte" data-nah={gross || undefined} onClick={(e) => e.target === e.currentTarget && zu()}>
        {kaputt === name ? (
          <p>{s.kaputt}</p>
        ) : (
          <img key={name} src={bildVomScreenshot(profil.id, name)} alt={titel} draggable={false} onClick={() => setNah(gross ? null : name)} onError={() => setKaputt(name)} />
        )}
      </div>
      {liste.length > 1 && (
        <>
          <Symbolknopf className="bildschau-pfeil" data-seite="links" name={s.voriges} onClick={() => blaettern(stelle - 1)}>
            <ChevronLeft />
          </Symbolknopf>
          <Symbolknopf className="bildschau-pfeil" data-seite="rechts" name={s.naechstes} onClick={() => blaettern(stelle + 1)}>
            <ChevronRight />
          </Symbolknopf>
          <div className="bildschau-streifen">
            {liste.slice(ab, ab + 2 * DANEBEN + 1).map((b) => (
              <button key={b.name} type="button" tabIndex={-1} aria-label={s.oeffnen(datum(b.geaendert, sprache))} aria-current={b.name === name || undefined} onClick={() => zeigen(b.name)}>
                <img src={bildVomScreenshotKlein(profil.id, b.name, 256)} alt="" draggable={false} />
              </button>
            ))}
          </div>
        </>
      )}
      <p className="bildschau-hinweis">{s.tasten}</p>
    </dialog>
  );
}
