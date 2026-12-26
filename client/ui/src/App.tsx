import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Fragen } from "./ablauf/Fragen";
import { Anruffenster } from "./anruf/Anruffenster";
import { Willkommen } from "./anmeldung/Willkommen";
import { Rueckfrage } from "./bausteine/Dialog";
import { Hinweisblase } from "./bausteine/Hinweis";
import { Meldungen } from "./bausteine/Meldungen";
import { Zustand } from "./bausteine/Zustand";
import { befehle } from "./bruecke/befehle";
import { hoere } from "./bruecke/ereignisse";
import { Erstelldialoge } from "./seiten/erstellen/Erstelldialoge";
import { Sendevorschau } from "./seiten/freunde/Sendevorschau";
import { Datenfehler } from "./rahmen/Datenfehler";
import { Fehlergrenze } from "./rahmen/Fehlergrenze";
import { Leiste } from "./rahmen/Leiste";
import { useTastatur } from "./rahmen/tastatur";
import { Updates } from "./rahmen/Update";
import { useAnsicht } from "./speicher/ansicht";
import { useDaten } from "./speicher/daten";
import { oeffnen, useFenster } from "./speicher/fenster";
import { useOrt, useSeite } from "./speicher/seiten";
import { useT } from "./sprache";
import { Entsperren } from "./stick/Entsperren";
import { Stickdialoge } from "./stick/Stickdialoge";

const Spielen = lazy(() => import("./seiten/Spielen"));
const Profile = lazy(() => import("./seiten/Profile"));
const Profil = lazy(() => import("./seiten/profil/Profil"));
const Mods = lazy(() => import("./seiten/mods/Mods"));
const Skins = lazy(() => import("./seiten/skins/Skins"));
const Shop = lazy(() => import("./seiten/shop/Shop"));
const Freunde = lazy(() => import("./seiten/freunde/Freunde"));
const Quests = lazy(() => import("./seiten/quests/Quests"));
const Clips = lazy(() => import("./seiten/clips/Clips"));
const Koppeln = lazy(() => import("./handy/Koppeln"));
const Logs = lazy(() => import("./seiten/logs/Logs"));

function Seiteninhalt() {
  const t = useT();
  const seite = useSeite();
  if (seite === "spielen") return <Spielen />;
  if (seite === "profile") return <Profile />;
  if (seite === "profil") return <Profil />;
  if (seite === "mods") return <Mods />;
  if (seite === "skins") return <Skins />;
  if (seite === "shop") return <Shop />;
  if (seite === "freunde") return <Freunde />;
  if (seite === "quests") return <Quests />;
  if (seite === "clips") return <Clips />;
  if (seite === "logs") return <Logs />;
  // nur in der Vorschau erreichbar
  return <Zustand titel={t.leiste[seite]} text={t.programm.folgt} />;
}

/** Erscheint erst nach einem Augenblick; meist ist vorher alles da. */
function Oeffnet() {
  const t = useT().programm;
  const [lange, setLange] = useState(false);
  useEffect(() => {
    const uhr = setTimeout(() => setLange(true), 12_000);
    return () => clearTimeout(uhr);
  }, []);
  return (
    <div className="spaeter">
      <Zustand laedt titel={t.oeffnet} text={lange ? t.oeffnetLange : undefined} />
    </div>
  );
}

function Schliessfrage() {
  const t = useT().programm;
  const [offen, setOffen] = useState(false);
  useEffect(() => {
    const ab = hoere("fenster_geschlossen_verlangt", () => setOffen(true));
    return () => void ab.then((abmelden) => abmelden());
  }, []);
  if (!offen) return null;
  return (
    <Rueckfrage titel={t.schliessenTitel} ja={t.schliessenJa} gefahr bestaetigen={() => void befehle.fenster_schliessen({ sofort: true })} zu={() => setOffen(false)}>
      <p>{t.schliessenText}</p>
    </Rueckfrage>
  );
}

export function App() {
  const { sprache, farbe } = useAnsicht();
  const { programm, startfehler, konten, oeffnung } = useDaten();
  const ort = useOrt();
  const koppeln = useFenster((s) => s.koppeln);
  const [ohneKonto, setOhneKonto] = useState(false);
  useTastatur();

  useEffect(() => {
    document.documentElement.lang = sprache;
    void befehle.sprache_setzen({ sprache }).catch(() => {});
  }, [sprache]);
  useEffect(() => {
    document.documentElement.style.setProperty("--wahl", farbe);
  }, [farbe]);

  // Ging der angeklickte Knopf mit der alten Seite weg, geht es per Tastatur auf der neuen weiter.
  const blatt = useRef<HTMLElement>(null);
  useEffect(() => {
    const uhr = setTimeout(() => {
      if (document.activeElement === document.body) blatt.current?.focus({ preventScroll: true });
    }, 60);
    return () => clearTimeout(uhr);
  }, [ort]);

  const gesperrt = startfehler?.code === "stick_gesperrt";
  const willkommen = !gesperrt && konten?.length === 0 && !ohneKonto;
  return (
    <>
      {gesperrt ? (
        <Entsperren />
      ) : willkommen ? (
        <Willkommen ohneKonto={() => setOhneKonto(true)} />
      ) : (
        <div className="fenster">
          <Leiste />
          <main className="inhalt" ref={blatt} tabIndex={-1}>
            <Fehlergrenze key={`${ort.seite}/${oeffnung}`} ort={ort}>
              {startfehler ? (
                <Datenfehler fehler={startfehler} />
              ) : programm && konten ? (
                <Suspense fallback={<Oeffnet />}>
                  <Seiteninhalt />
                </Suspense>
              ) : (
                <Oeffnet />
              )}
            </Fehlergrenze>
          </main>
        </div>
      )}
      {!willkommen && !gesperrt && <Fragen />}
      {!willkommen && programm && <Erstelldialoge />}
      {!willkommen && !gesperrt && <Updates />}
      {koppeln && (
        <Suspense fallback={null}>
          <Koppeln zu={() => oeffnen({ koppeln: false })} />
        </Suspense>
      )}
      <Stickdialoge />
      <Sendevorschau />
      <Schliessfrage />
      <Anruffenster />
      <Meldungen />
      <Hinweisblase />
    </>
  );
}
