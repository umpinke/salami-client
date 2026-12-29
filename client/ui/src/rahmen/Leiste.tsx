import { ChevronLeft, ChevronRight, Minus, Plus, Settings } from "lucide-react";
import { lazy, Suspense, useRef } from "react";
import { Aufnahmeanzeige } from "../seiten/clips/Aufnahmeanzeige";
import { useClips } from "../seiten/clips/speicher";
import { neues, useFreunde } from "../seiten/freunde/speicher";
import { abholbar, imShopAbholbar, useQuests } from "../seiten/quests/speicher";
import { useAnsicht } from "../speicher/ansicht";
import { useDaten } from "../speicher/daten";
import { oeffnen, useFenster } from "../speicher/fenster";
import { ALLE, blaettern, gehen, SEITEN, useSeite, useSeiten, type Seite } from "../speicher/seiten";
import { prozent, useT } from "../sprache";
import { useEinpassen } from "./einpassen";
import { Fensterknoepfe } from "./Fensterknoepfe";
import { Konten } from "./Konten";
import { Laeufe } from "./Laeufe";
import { zoomen } from "./tastatur";
import { Updateknopf } from "./Update";

const Einstellungen = lazy(() => import("../seiten/einstellungen/Einstellungen"));

/** Reiter, hinter denen schon eine Seite steckt; die übrigen zeigt nur die Vorschau mit `?alle=1`. */
const FERTIG: Seite[] = ["spielen", "profile", "mods", "skins", "shop", "freunde", "quests", "clips"];

export function Leiste() {
  const { leiste: t, gemein } = useT();
  const seite = useSeite();
  const { liste, stelle } = useSeiten();
  const { zoom, sprache } = useAnsicht();
  const version = useDaten((s) => s.programm?.version);
  const einstellungen = useFenster((s) => s.einstellungen);
  // Nur mit eingeschalteter Aufnahme; steht man gerade dort, verschwindet der Reiter nicht unter den Füßen.
  const clips = useClips((s) => !!s.stand?.verfuegbar && !!s.einstellungen?.enabled) || seite === "clips";
  const zahlen: Partial<Record<Seite, number>> = { freunde: useFreunde((s) => neues(s.stand)), quests: useQuests((s) => abholbar(s.stand)), shop: useQuests((s) => imShopAbholbar(s.stand)) };

  const leiste = useRef<HTMLElement>(null);
  useEinpassen(leiste);

  return (
    <header className="leiste" ref={leiste} data-tauri-drag-region>
      <img className="leiste-logo" src="/logo.png" alt="Salami Client" data-hinweis={version && `Salami Client ${version}`} />
      <nav className="reiter" aria-label={t.reiter}>
        {SEITEN.filter((s) => ALLE || (FERTIG.includes(s) && (s !== "clips" || clips))).map((s) => (
          <button key={s} type="button" aria-current={s === seite || (s === "profile" && seite === "profil") ? "page" : undefined} onClick={() => gehen(s)}>
            {t[s]}
            {s === "clips" && <Aufnahmeanzeige />}
            {!!zahlen[s] && (
              <span className="zahl" aria-label={(s === "quests" ? gemein.leiste.abholbar : s === "shop" ? gemein.leiste.imShopAbholbar : gemein.leiste.neues)(zahlen[s])}>
                {zahlen[s] > 99 ? "99+" : zahlen[s]}
              </span>
            )}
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
        <Updateknopf />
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
        <button type="button" className="leistenknopf" aria-label={t.einstellungen} data-hinweis={t.einstellungen} onClick={() => oeffnen({ einstellungen: "allgemein" })}>
          <Settings aria-hidden />
        </button>
        <Fensterknoepfe />
      </div>
      {einstellungen && (
        <Suspense>
          <Einstellungen zu={() => oeffnen({ einstellungen: null })} />
        </Suspense>
      )}
    </header>
  );
}
