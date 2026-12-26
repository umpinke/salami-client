import { Copy, Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { Fehlerkasten } from "../anmeldung/Anmeldestand";
import { anmelden } from "../anmeldung/Kontohinweis";
import { Dialog, Rueckfrage } from "../bausteine/Dialog";
import { Feld } from "../bausteine/Feld";
import { Knopf, Symbolknopf } from "../bausteine/Knopf";
import { Zustand } from "../bausteine/Zustand";
import { befehle } from "../bruecke/befehle";
import type { Teilcode } from "../bruecke/dienste";
import type { Fehler, Profil } from "../bruecke/typen";
import { versionstext } from "../seiten/gemeinsam";
import { useLaden } from "../seiten/profil/arbeit";
import { useAnsicht } from "../speicher/ansicht";
import { alsFehler, fehlerMelden } from "../speicher/daten";
import { useKonto } from "../speicher/konto";
import { melden } from "../speicher/meldungen";
import { useT } from "../sprache";
import { alsFreigabe, Freigabe, vollstaendig, type Auswahl } from "./Freigabe";

const NAMENSLAENGE = 64;

function useKopieren() {
  const t = useT().gemein.teilen;
  return (code: string) =>
    void befehle
      .text_kopieren({ text: code })
      .then(() => melden("gut", t.kopiert))
      .catch(fehlerMelden);
}

const useTag = () => {
  const sprache = useAnsicht((s) => s.sprache);
  return (zeit: number) => new Intl.DateTimeFormat(sprache, { day: "numeric", month: "long" }).format(zeit);
};

function Aendern({ code, zu, fertig }: { code: Teilcode; zu: () => void; fertig: () => void }) {
  const { gemein, allgemein } = useT();
  const t = gemein.teilen;
  const [wahl, setWahl] = useState<Auswahl>({ art: code.freigabe, namen: code.leute.map((l) => l.name) });
  const [laedt, setLaedt] = useState(false);
  const [fehler, setFehler] = useState<Fehler | null>(null);
  const speichern = async () => {
    setLaedt(true);
    setFehler(null);
    try {
      await befehle.teilen_aendern({ code: code.code, freigabe: alsFreigabe(wahl) });
      melden("gut", t.geaendert);
      fertig();
      zu();
    } catch (f) {
      const e = alsFehler(f);
      if (!e.abbruch) setFehler(e);
      setLaedt(false);
    }
  };
  return (
    <Dialog
      titel={code.name}
      zu={zu}
      fuss={
        <>
          {!vollstaendig(wahl) && <span className="links grund">{t.keineLeute}</span>}
          <Knopf onClick={zu}>{allgemein.abbrechen}</Knopf>
          <Knopf stufe="haupt" laedt={laedt} disabled={!vollstaendig(wahl)} onClick={() => void speichern()}>
            {t.speichern}
          </Knopf>
        </>
      }
    >
      <Freigabe wert={wahl} aendern={setWahl} />
      {fehler && <Fehlerkasten fehler={fehler} />}
    </Dialog>
  );
}

function Codeliste({ codes, neu }: { codes: Teilcode[]; neu: () => void }) {
  const t = useT().gemein.teilen;
  const tag = useTag();
  const kopieren = useKopieren();
  const [aendert, setAendert] = useState<Teilcode | null>(null);
  const [weg, setWeg] = useState<Teilcode | null>(null);
  const [laedt, setLaedt] = useState(false);
  const loeschen = async (code: string) => {
    setLaedt(true);
    try {
      await befehle.teilen_loeschen({ code });
    } catch (f) {
      if (alsFehler(f).code !== "gibt_es_nicht") fehlerMelden(f);
    }
    setLaedt(false);
    setWeg(null);
    neu();
  };
  if (!codes.length) return <p className="leise">{t.listeLeer}</p>;
  return (
    <ul className="codeliste">
      {codes.map((c) => (
        <li key={c.code}>
          <div>
            <b>{c.name}</b>
            <small>
              <code>{c.code}</code>
              {[c.kind === "settings" && t.einstellungen, c.freigabe === "leute" && c.leute.length ? t.nurLeute(c.leute.map((l) => l.name).join(", ")) : t.freigabe[c.freigabe], t.nutzungen(c.nutzungen), t.bis(tag(c.ablauf))]
                .filter(Boolean)
                .map((x) => (
                  <span key={String(x)}>{x}</span>
                ))}
            </small>
          </div>
          <Symbolknopf name={`${t.kopieren}: ${c.code}`} onClick={() => kopieren(c.code)}>
            <Copy />
          </Symbolknopf>
          <Symbolknopf name={t.aendern(c.name)} onClick={() => setAendert(c)}>
            <Pencil />
          </Symbolknopf>
          <Symbolknopf name={t.loeschen(c.name)} onClick={() => setWeg(c)}>
            <Trash2 />
          </Symbolknopf>
        </li>
      ))}
      {aendert && <Aendern code={aendert} zu={() => setAendert(null)} fertig={neu} />}
      {weg && (
        <Rueckfrage titel={t.loeschenTitel} ja={t.loeschenJa} gefahr laedt={laedt} bestaetigen={() => void loeschen(weg.code)} zu={() => setWeg(null)}>
          <p>
            <b>{weg.name}</b>, {weg.code}
          </p>
          <p>{t.loeschenText}</p>
        </Rueckfrage>
      )}
    </ul>
  );
}

/** Ein Profil per Code teilen; darunter alle eigenen Codes */
export default function Teilen({ profil, zu }: { profil: Profil; zu: () => void }) {
  const texte = useT();
  const t = texte.gemein.teilen;
  const tag = useTag();
  const kopieren = useKopieren();
  const konto = useKonto();
  const umfang = useLaden(`teilen/${profil.id}`, () => befehle.teilen_vorschau({ profil: profil.id }));
  const liste = useLaden(`teilen/liste/${konto?.id}`, async () => (konto ? befehle.teilen_liste() : null));
  const [name, setName] = useState(profil.name.slice(0, NAMENSLAENGE));
  const [wahl, setWahl] = useState<Auswahl>({ art: "alle", namen: [] });
  const [laedt, setLaedt] = useState(false);
  const [fehler, setFehler] = useState<Fehler | null>(null);
  const [fertig, setFertig] = useState<Teilcode | null>(null);
  const voll = !!liste.daten && liste.daten.codes.length >= liste.daten.hoechstens;
  const u = umfang.daten;

  const grund = voll ? t.vollKurz : !name.trim() ? texte.profile.nameFehlt : !vollstaendig(wahl) ? t.keineLeute : null;

  const erstellen = async () => {
    setLaedt(true);
    setFehler(null);
    try {
      setFertig(await befehle.teilen_erstellen({ profil: profil.id, name: name.trim(), freigabe: alsFreigabe(wahl) }));
      liste.nochmal();
    } catch (f) {
      const e = alsFehler(f);
      if (e.code === "kein_konto" || e.code === "neuanmeldung_noetig") anmelden(e.code !== "kein_konto", konto?.name);
      else if (!e.abbruch) setFehler(e);
      if (e.code === "voll") liste.nochmal();
    }
    setLaedt(false);
  };

  const knopf = !konto ? (
    <Knopf stufe="haupt" onClick={() => anmelden(false)}>
      {texte.gemein.konto.anmelden}
    </Knopf>
  ) : fertig ? (
    <>
      <Knopf onClick={() => setFertig(null)}>{t.neu}</Knopf>
      <Knopf stufe="haupt" symbol={<Copy aria-hidden />} onClick={() => kopieren(fertig.code)}>
        {t.kopieren}
      </Knopf>
    </>
  ) : (
    <>
      {grund && <span className="links grund">{grund}</span>}
      <Knopf stufe="haupt" laedt={laedt} disabled={!u || !!grund} onClick={() => void erstellen()}>
        {t.erstellen}
      </Knopf>
    </>
  );
  return (
    <Dialog titel={t.titel} zu={zu} fuss={knopf}>
      <div className="teilen">
        {!konto ? (
          <p>{t.anmelden}</p>
        ) : fertig ? (
          <div className="teilfertig" role="status">
            <span>{t.fertig}</span>
            <b>{fertig.code}</b>
            <p>
              {fertig.name}. {t.freigabe[fertig.freigabe]}. {t.gilt(tag(fertig.ablauf))}
            </p>
          </div>
        ) : (
          <>
            <p>{t.einleitung}</p>
            {umfang.fehler ? (
              <Zustand fehler titel={umfang.fehler.titel} text={umfang.fehler.text} knoepfe={<Knopf onClick={umfang.nochmal}>{texte.allgemein.nochmal}</Knopf>} />
            ) : (
              <>
                <Feld name={t.name} wert={name} aendern={setName} maxLength={NAMENSLAENGE} />
                <p className="teilumfang">
                  {versionstext(profil, texte)}
                  {u && <span>{u.mods.length ? t.umfang(u.mods.length) : t.ohneMods}</span>}
                </p>
                {u && u.ausgelassen.length > 0 && (
                  <details className="teilfehlt">
                    <summary>{t.fehlt(u.ausgelassen.length)}</summary>
                    <p>{t.fehltText}</p>
                    <ul>
                      {u.ausgelassen.map((a) => (
                        <li key={a.name}>
                          {a.name} <small>{t.gruende[a.grund]}</small>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
                <Freigabe wert={wahl} aendern={setWahl} />
              </>
            )}
            {fehler && <Fehlerkasten fehler={fehler} />}
          </>
        )}
        {konto && (
          <section className="teilcodes" aria-label={t.liste}>
            <h3>
              {t.liste}
              {liste.daten && <small>{t.listeZahl(liste.daten.codes.length, liste.daten.hoechstens)}</small>}
            </h3>
            {voll && !fertig && <p className="warnzeichen">{t.listeVoll}</p>}
            {liste.fehler ? (
              <p role="alert">
                {liste.fehler.titel}{" "}
                <button type="button" className="textknopf" onClick={liste.nochmal}>
                  {texte.allgemein.nochmal}
                </button>
              </p>
            ) : (
              liste.daten && <Codeliste codes={liste.daten.codes} neu={liste.nochmal} />
            )}
          </section>
        )}
      </div>
    </Dialog>
  );
}
