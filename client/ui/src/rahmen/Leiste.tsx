import { ChevronLeft, ChevronRight, Minus, Plus, Settings } from "lucide-react";
import { lazy, Suspense, useState } from "react";
import { befehle } from "../bruecke/befehle";
import { useAnsicht } from "../speicher/ansicht";
import { useDaten } from "../speicher/daten";
import { ALLE, blaettern, gehen, SEITEN, useSeite, useSeiten, type Seite } from "../speicher/seiten";
import { prozent, useT } from "../sprache";
import { Konten } from "./Konten";
import { Laeufe } from "./Laeufe";
import { zoomen } from "./tastatur";

const Einstellungen = lazy(() => import("../seiten/einstellungen/Einstellungen"));

/** Reiter, hinter denen schon eine Seite steckt; die übrigen zeigt nur die Vorschau mit `?alle=1`. */
const FERTIG: Seite[] = ["spielen", "profile", "mods", "skins"];

export function Fensterknoepfe() {
  const t = useT().leiste;
  const zeichen = (d: string) => (
    <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden>
      <path d={d} />
    </svg>
  );
  return (
    <div className="fensterknoepfe">
      <button type="button" aria-label={t.minimieren} onClick={() => void befehle.fenster_minimieren()}>
        {zeichen("M2 6h8")}
      </button>
      <button type="button" aria-label={t.maximieren} onClick={() => void befehle.fenster_maximieren()}>
        {zeichen("M3.5 2h5A1.5 1.5 0 0 1 10 3.5v5A1.5 1.5 0 0 1 8.5 10h-5A1.5 1.5 0 0 1 2 8.5v-5A1.5 1.5 0 0 1 3.5 2z")}
      </button>
      <button type="button" data-zu aria-label={t.schliessen} onClick={() => void befehle.fenster_schliessen()}>
        {zeichen("M2.2 2.2l7.6 7.6M9.8 2.2L2.2 9.8")}
      </button>
    </div>
  );
}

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
