import { TriangleAlert, Usb } from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Fehlerkasten } from "../anmeldung/Anmeldestand";
import { useAbbruch } from "../bausteine/Abbruch";
import { Dialog } from "../bausteine/Dialog";
import { Feld } from "../bausteine/Feld";
import { Knopf } from "../bausteine/Knopf";
import { Schalterzeile } from "../bausteine/Schalter";
import { Zustand } from "../bausteine/Zustand";
import { befehle, neuerVorgang } from "../bruecke/befehle";
import type { Laufwerk, Stickfertig, Stickumfang } from "../bruecke/stick";
import type { Fehler, Id } from "../bruecke/typen";
import { Packstand } from "../seiten/erstellen/Packstand";
import { useFortschritt } from "../seiten/profil/arbeit";
import { groesse, Haken } from "../seiten/profil/teile";
import { useAnsicht } from "../speicher/ansicht";
import { useBeschaeftigt } from "../speicher/beschaeftigt";
import { alsFehler, useDaten } from "../speicher/daten";
import { melden } from "../speicher/meldungen";
import { useT } from "../sprache";
import { NeuesPasswort } from "./Passwort";
import { passwortPruefen, rechnen } from "./speicher";

const SUCHEN = 2500;

/** Fragt immer wieder nach, solange noch gewählt wird: Ein eingesteckter Stick erscheint von selbst. */
function useLaufwerke(aktiv: boolean) {
  const [liste, setListe] = useState<Laufwerk[] | null>(null);
  const [fehler, setFehler] = useState<Fehler | null>(null);
  useEffect(() => {
    if (!aktiv) return;
    let da = true;
    let uhr: ReturnType<typeof setTimeout>;
    const holen = async () => {
      try {
        const l = await befehle.stick_laufwerke();
        if (da) {
          setListe(l);
          setFehler(null);
        }
      } catch (f) {
        if (da) setFehler(alsFehler(f));
      }
      if (da) uhr = setTimeout(() => void holen(), SUCHEN);
    };
    void holen();
    return () => {
      da = false;
      clearTimeout(uhr);
    };
  }, [aktiv]);
  return { liste, fehler };
}

function useUmfang() {
  const [umfang, setUmfang] = useState<Stickumfang>();
  const [fehler, setFehler] = useState<Fehler | null>(null);
  useEffect(() => {
    const vorgang = neuerVorgang();
    let da = true;
    befehle
      .stick_umfang({ vorgang })
      .then((u) => da && setUmfang(u))
      .catch((f: unknown) => da && setFehler(alsFehler(f)));
    return () => {
      da = false;
      void befehle.vorgang_abbrechen({ vorgang }).catch(() => {});
    };
  }, []);
  return { umfang, fehler };
}

function Laufwerkswahl({ liste, wert, waehlen }: { liste: Laufwerk[]; wert: string | undefined; waehlen: (pfad: string) => void }) {
  const t = useT().stick.erstellen;
  const sprache = useAnsicht((s) => s.sprache);
  const gruppe = useRef<HTMLDivElement>(null);
  const taste = (e: KeyboardEvent) => {
    const schritt = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    const offen = liste.filter((l) => !l.schreibgeschuetzt);
    const ziel = schritt && offen[(offen.findIndex((l) => l.pfad === wert) + schritt + offen.length) % offen.length];
    if (!ziel) return;
    e.preventDefault();
    waehlen(ziel.pfad);
    gruppe.current?.querySelectorAll<HTMLElement>("[role=radio]")[liste.indexOf(ziel)]?.focus();
  };
  return (
    <div className="stickwahl" role="radiogroup" aria-label={t.stick} ref={gruppe} onKeyDown={taste}>
      {liste.map((l) => (
        <button key={l.pfad} type="button" role="radio" aria-checked={l.pfad === wert} disabled={l.schreibgeschuetzt} tabIndex={l.pfad === wert ? 0 : -1} onClick={() => waehlen(l.pfad)}>
          <Usb aria-hidden />
          <span>
            <b>{l.name}</b>
            <small>
              {[l.vorhanden && t.vorhanden(l.vorhanden.version), l.dateisystem, t.frei(groesse(l.frei, sprache), groesse(l.gesamt, sprache))].filter(Boolean).join(" · ")}
            </small>
          </span>
          {l.schreibgeschuetzt && <em>{t.schreibschutz}</em>}
        </button>
      ))}
    </div>
  );
}

interface Listenpunkt {
  id: Id;
  name: string;
  text?: string;
  aus?: boolean;
}

function Auswahlliste({ titel, punkte, an, setAn, leer }: { titel: string; punkte: Listenpunkt[]; an: ReadonlySet<Id>; setAn: (an: ReadonlySet<Id>) => void; leer: string }) {
  const t = useT().stick.erstellen;
  const id = useId();
  const frei = punkte.filter((p) => !p.aus);
  const alle = frei.length > 0 && frei.every((p) => an.has(p.id));
  const um = (p: Listenpunkt) => !p.aus && setAn(new Set(an.has(p.id) ? [...an].filter((x) => x !== p.id) : [...an, p.id]));
  return (
    <section className="stickteil" aria-labelledby={id}>
      <div className="stickteil-kopf">
        <h3 id={id}>{titel}</h3>
        {frei.length > 1 && (
          <button type="button" className="textknopf" onClick={() => setAn(new Set(alle ? [] : frei.map((p) => p.id)))}>
            {alle ? t.keine : t.alle}
          </button>
        )}
      </div>
      {punkte.length ? (
        <ul className="stickliste">
          {punkte.map((p) => (
            <li key={p.id} data-aus={p.aus || undefined} onClick={() => um(p)}>
              {p.aus ? <i className="haken-platz" /> : <Haken name={p.name} an={an.has(p.id)} aendern={() => um(p)} />}
              <b>{p.name}</b>
              {p.text && <small>{p.text}</small>}
            </li>
          ))}
        </ul>
      ) : (
        <p className="leise">{leer}</p>
      )}
    </section>
  );
}

/** Was dem Spieler am anderen Rechner fehlen wird */
function Fehltliste({ fehlt }: { fehlt: string[] }) {
  const t = useT().stick.erstellen;
  if (!fehlt.length) return null;
  return (
    <div className="stickfehlt" role="status">
      <TriangleAlert aria-hidden />
      <div>
        <b>{t.fehltTitel}</b>
        <ul>
          {fehlt.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function Fertig({ f, fehlt }: { f: Stickfertig; fehlt: string[] }) {
  const t = useT().stick.erstellen;
  const zusatz = [
    f.programm_behalten && t.behalten,
    f.vorhanden.length > 0 && t.unveraendert(f.vorhanden.join(", ")),
    f.ohne_argumente.length > 0 && t.argumente(f.ohne_argumente.join(", ")),
  ].filter((z) => typeof z === "string");
  return (
    <div className="stickfertig" role="status">
      <p>{t.fertigText(f.profile.length, f.konten)}</p>
      <Fehltliste fehlt={[...fehlt, ...(f.ausgelassen.length ? [t.ausgelassen(f.ausgelassen.slice(0, 5).join(", "), f.ausgelassen_gesamt - Math.min(5, f.ausgelassen.length))] : [])]} />
      <ol>
        {t.schritte(f.ordner.split(/[\\/]/).pop() ?? "").map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ol>
      <p className="leise">{t.schrittSystem}</p>
      {zusatz.map((z) => (
        <p key={z} className="leise">
          {z}
        </p>
      ))}
    </div>
  );
}

export function Erstelldialog({ zu }: { zu: () => void }) {
  const t = useT();
  const e = t.stick.erstellen;
  const sprache = useAnsicht((s) => s.sprache);
  const profile = useDaten((s) => s.profile) ?? [];
  const konten = useDaten((s) => s.konten) ?? [];
  const [vorgang, setVorgang] = useState<Id | null>(null);
  const [fertig, setFertig] = useState<Stickfertig | null>(null);
  const [panne, setPanne] = useState<Fehler | null>(null);
  const { liste, fehler: suchfehler } = useLaufwerke(!vorgang && !fertig);
  const { umfang, fehler: zaehlfehler } = useUmfang();
  const [gewaehlt, setGewaehlt] = useState<string>();
  const [anProfile, setAnProfile] = useState<ReadonlySet<Id>>(() => new Set(profile.map((p) => p.id)));
  const [anKonten, setAnKonten] = useState<ReadonlySet<Id>>(new Set());
  const [spieldateien, setSpieldateien] = useState(true);
  const [neu, setNeu] = useState("");
  const [wieder, setWieder] = useState("");
  const [streng, setStreng] = useState(false);
  const stand = useFortschritt(vorgang);

  const offen = liste?.filter((l) => !l.schreibgeschuetzt) ?? [];
  const stick = offen.find((l) => l.pfad === gewaehlt) ?? offen[0];
  const da = stick?.vorhanden;
  const schonDa = (id: Id) => da?.profile.includes(id) ?? false;
  const mit = profile.filter((p) => anProfile.has(p.id) && !schonDa(p.id)).map((p) => p.id);
  const mitKonten = konten.filter((k) => anKonten.has(k.id)).map((k) => k.id);
  const r = rechnen(umfang, stick, mit, spieldateien);
  // Auf einem vorhandenen Stick kann schon alles liegen.
  const fehltAllgemein = [!da && !mitKonten.length && e.fehltKonto, !da && !mit.length && e.fehltProfile, !spieldateien && e.fehltSpiel].filter((z) => typeof z === "string");
  const weg = [...r.zuGross, ...(umfang?.profile.filter((p) => mit.includes(p.id)).flatMap((p) => p.ausgelassen) ?? [])];
  const fehlt = [...fehltAllgemein, ...(weg.length ? [e.ausgelassen(weg.slice(0, 3).join(", "), Math.max(0, weg.length - 3))] : [])];
  const falsch = panne?.code === "passwort_falsch";
  const passwortFehlt = mitKonten.length > 0 && (da?.passwort ? !neu : passwortPruefen(neu, wieder) !== null);

  // Der Fehler steht weit unten; ohne Rollen sähe es aus, als täte der Knopf nichts.
  const formular = useRef<HTMLDivElement>(null);
  const zeigen = () =>
    requestAnimationFrame(() => {
      const f = formular.current;
      f?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
      f?.querySelector("[aria-invalid=true], .fehlerkasten")?.scrollIntoView({ block: "center" });
    });
  const beenden = () => {
    if (vorgang) void befehle.vorgang_abbrechen({ vorgang }).catch(() => {});
    else zu();
  };
  const [schliessen, abbruchfrage] = useAbbruch(vorgang !== null, beenden, e.abbruchText);
  useBeschaeftigt("stick", vorgang !== null);
  const los = async () => {
    setStreng(true);
    if (!stick || passwortFehlt) return void zeigen();
    const meiner = neuerVorgang();
    setVorgang(meiner);
    setPanne(null);
    try {
      const passwort = mitKonten.length ? neu : null;
      setFertig(await befehle.stick_erstellen({ wunsch: { laufwerk: stick.pfad, profile: mit, konten: mitKonten, passwort, spieldateien }, vorgang: meiner }));
    } catch (f) {
      const p = alsFehler(f);
      if (p.abbruch) melden("hinweis", e.abgebrochen);
      else setPanne(p);
    }
    setVorgang(null);
    zeigen();
  };

  if (fertig) {
    return (
      <Dialog
        key="fertig"
        titel={fertig.neu ? e.fertig : e.fertigAuf}
        zu={zu}
        fuss={
          <Knopf stufe="haupt" onClick={zu} data-fokus>
            {t.allgemein.schliessen}
          </Knopf>
        }
      >
        <Fertig f={fertig} fehlt={fehltAllgemein} />
      </Dialog>
    );
  }
  const bytes = (id: Id) => umfang?.profile.find((p) => p.id === id)?.bytes;
  const punkte = profile.map((p) => {
    const b = bytes(p.id);
    return { id: p.id, name: p.name, aus: schonDa(p.id), text: schonDa(p.id) ? e.schonDa : b !== undefined ? groesse(b, sprache) : zaehlfehler ? undefined : e.zaehlt };
  });
  return (
    <Dialog
      titel={e.titel}
      zu={schliessen}
      fuss={
        <>
          {!vorgang && stick && <Fehltliste fehlt={fehlt} />}
          {!vorgang && umfang && (
            <span className="sticksumme" data-voll={!r.passt || undefined} role="status">
              {!r.passt && `${e.voll} `}
              {stick ? e.summe(groesse(r.noetig, sprache), groesse(stick.frei, sprache)) : e.summeOhne(groesse(r.noetig, sprache))}
            </span>
          )}
          <Knopf onClick={schliessen}>{t.allgemein.abbrechen}</Knopf>
          <Knopf stufe="haupt" laedt={vorgang !== null} disabled={!stick || !r.passt} onClick={() => void los()}>
            {da ? e.losVorhanden : e.los}
          </Knopf>
        </>
      }
    >
      {vorgang ? (
        <div className="sticklauf">
          <Packstand titel={stand ? (stand.schritt === "pruefen" ? e.pruefen : e.kopieren) : e.bereitet} vorgang={vorgang} />
          <p className="leise">{e.nichtAbziehen}</p>
          {abbruchfrage}
        </div>
      ) : (
        <div className="formular stickform" ref={formular}>
          <section className="stickteil">
            {liste === null && !suchfehler ? (
              <Zustand laedt titel={e.sucht} />
            ) : liste?.length ? (
              <>
                <Laufwerkswahl liste={liste} wert={stick?.pfad} waehlen={(p) => (setGewaehlt(p), setPanne(null))} />
                {stick && <small className="feld-hilfe">{da ? e.vorhandenHilfe : e.neuHilfe}</small>}
              </>
            ) : suchfehler ? (
              <Fehlerkasten fehler={suchfehler} />
            ) : (
              <Zustand titel={e.keiner} text={e.keinerText} />
            )}
          </section>
          <Auswahlliste titel={e.profile} punkte={punkte} an={anProfile} setAn={setAnProfile} leer={e.ohneProfile} />
          {r.zuGross.length > 0 && (
            <section className="planwarnung" role="status">
              <TriangleAlert aria-hidden />
              <div>
                <h3>{e.zuGross}</h3>
                <p>{e.zuGrossText(r.zuGross.slice(0, 3).join(", ") + (r.zuGross.length > 3 ? " …" : ""))}</p>
              </div>
            </section>
          )}
          <Auswahlliste titel={e.konten} punkte={konten.map((k) => ({ id: k.id, name: k.name }))} an={anKonten} setAn={setAnKonten} leer={e.keinKonto} />
          {mitKonten.length === 0 ? (
            konten.length > 0 && <small className="feld-hilfe">{e.kontenHilfe}</small>
          ) : da?.passwort ? (
            <Feld
              name={e.passwortStick}
              type="password"
              autoComplete="current-password"
              wert={neu}
              aendern={(w) => (setNeu(w), setPanne(null))}
              fehler={falsch ? t.stick.entsperren.falsch : streng && !neu ? e.fehlt : undefined}
            />
          ) : (
            <>
              <div className="stickpasswort">
                <NeuesPasswort neu={neu} wieder={wieder} setNeu={setNeu} setWieder={setWieder} namen={[e.passwortNeu, e.passwortWieder]} streng={streng} />
              </div>
              <small className="feld-hilfe">{e.passwortHilfe}</small>
            </>
          )}
          <Schalterzeile name={e.spieldateien} erklaerung={e.spieldateienText(umfang ? groesse(umfang.spieldateien, sprache) : null)} an={spieldateien} aendern={setSpieldateien} />
          {zaehlfehler && !zaehlfehler.abbruch && <Fehlerkasten fehler={zaehlfehler} />}
          {panne && !falsch && <Fehlerkasten fehler={panne} />}
        </div>
      )}
    </Dialog>
  );
}
