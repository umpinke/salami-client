import { ChevronLeft, ChevronRight, Minus, Plus, Settings } from "lucide-react";
import { lazy, Suspense, useState } from "react";
import { useAnsicht } from "../speicher/ansicht";
import { useDaten } from "../speicher/daten";
import { ALLE, blaettern, gehen, SEITEN, useSeite, useSeiten, type Seite } from "../speicher/seiten";
import { prozent, useT } from "../sprache";
import { Fensterknoepfe } from "./Fensterknoepfe";
import { Konten } from "./Konten";
import { Laeufe } from "./Laeufe";
import { zoomen } from "./tastatur";

const Einstellungen = lazy(() => import("../seiten/einstellungen/Einstellungen"));

/** Reiter, hinter denen schon eine Seite steckt; die übrigen zeigt nur die Vorschau mit `?alle=1`. */
const FERTIG: Seite[] = ["spielen", "profile", "mods", "skins"];

export function Leiste() {
  const t = useT().leiste;
  const seite = useSeite();
  const { liste, stelle } = useSeiten();
  const { zoom, sprache } = useAnsicht();
  const version = useDaten((s) => s.programm?.version);
  const [einstellungen, setEinstellungen] = useState(false);

  return (
    <header className="leiste" data-tauri-drag-region>
      <img className="leiste-logo" src="/logo.png" alt="Salami Client" data-hinweis={version && `Salami Client ${version}`} />
      <nav className="reiter" aria-label={t.reiter}>
        {SEITEN.filter((s) => ALLE || FERTIG.includes(s)).map((s) => (
          <button key={s} type="button" aria-current={s === seite || (s === "profile" && seite === "profil") ? "page" : undefined} onClick={() => gehen(s)}>
            {t[s]}
          </button>
        ))}
      </nav>
      <div className="verlauf">
        <button type="button" className="leistenknopf" aria-label={t.zurueck} data-hinweis={t.zurueck} disabled={stelle === 0} onClick={() => blaettern(-1)}>
          <ChevronLeft aria-hidden />
        </button>
        <button type="button" className="leistenknopf" aria-label={t.vor} data-hinweis={t.vor} disabled={stelle >= liste.length - 1} onClick={() => blaettern(1)}>
          <ChevronRight aria-hidden />
        </button>
      </div>
      <div className="leiste-ende">
        <div className="zoom">
          <button type="button" className="leistenknopf" aria-label={t.kleiner} data-hinweis={t.kleiner} onClick={() => zoomen(-1)}>
            <Minus aria-hidden />
          </button>
          <button type="button" className="leistenknopf zoomwert" aria-label={t.zoom(prozent(zoom, sprache))} onClick={() => zoomen(0)}>
            {prozent(zoom, sprache)}
          </button>
          <button type="button" className="leistenknopf" aria-label={t.groesser} data-hinweis={t.groesser} onClick={() => zoomen(1)}>
            <Plus aria-hidden />
          </button>
        </div>
        <Laeufe />
        <Konten />
        <button type="button" className="leistenknopf" aria-label={t.einstellungen} data-hinweis={t.einstellungen} onClick={() => setEinstellungen(true)}>
          <Settings aria-hidden />
        </button>
        <Fensterknoepfe />
      </div>
      {einstellungen && (
        <Suspense>
          <Einstellungen zu={() => setEinstellungen(false)} />
        </Suspense>
      )}
    </header>
  );
}
