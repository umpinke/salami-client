import { Info, ShieldCheck, TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Fehlerkasten } from "../../anmeldung/Anmeldestand";
import { useAbbruch } from "../../bausteine/Abbruch";
import { Dialog } from "../../bausteine/Dialog";
import { Feld } from "../../bausteine/Feld";
import { Knopf } from "../../bausteine/Knopf";
import { Balken } from "../../bausteine/Zustand";
import { befehle, neuerVorgang } from "../../bruecke/befehle";
import { hoere } from "../../bruecke/ereignisse";
import type { Fehler, Inhalt, Paket } from "../../bruecke/typen";
import { useAnsicht } from "../../speicher/ansicht";
import { alsFehler, profileLaden, waehlen } from "../../speicher/daten";
import { melden } from "../../speicher/meldungen";
import { gehen } from "../../speicher/seiten";
import { fragen } from "../../speicher/start";
import { prozent, useT } from "../../sprache";
import { LADER } from "../gemeinsam";
import { anteilAus } from "./einbau";
import { dateigroesse } from "./gemeinsam";
import { Haken } from "./Haken";
import { Kachel } from "./Kachel";

const inhaltsname = (i: Inhalt) => i.display_name ?? ("file_name" in i.source ? i.source.file_name : i.id);

function Aufzaehlung({ titel, liste }: { titel: string; liste: string[] }) {
  if (!liste.length) return null;
  return (
    <details>
      <summary>{titel}</summary>
      <ul>
        {liste.map((z) => (
          <li key={z}>{z}</li>
        ))}
      </ul>
    </details>
  );
}

/**
 * Vorschau eines geöffneten Modpacks mit Sicherheitsangaben, danach das Anlegen als Profil. Auch für Packs aus Dateien.
 * `titel` ist der Name auf der Plattform; im Pack selbst steht oft nur eine Versionsnummer.
 * `zu` läuft beim Abbrechen und nach dem Anlegen; ohne Anlegen verwirft der Aufrufer das Paket.
 */
export function Packvorschau({ paket, titel, bild = null, von, zu }: { paket: Paket; titel?: string; bild?: string | null; von?: string; zu: (angelegt: boolean) => void }) {
  const t = useT();
  const m = t.modsSeite;
  const sprache = useAnsicht((s) => s.sprache);
  const v = paket.vorschau;
  const [name, setName] = useState((titel ?? v.name).slice(0, 64));
  const [ohne, setOhne] = useState<string[]>([]);
  const [vorgang, setVorgang] = useState<string | null>(null);
  const [stand, setStand] = useState<{ text: string; anteil?: number } | null>(null);
  const [fehler, setFehler] = useState<Fehler | null>(null);
  const jetzt = useRef<string | null>(null);

  useEffect(() => {
    const ab = hoere("vorgang", ({ vorgang: id, ereignis: e }) => {
      if (id === jetzt.current && e.art !== "hinweis") setStand({ text: t.spielen.schritte[e.schritt], anteil: anteilAus(e) });
    });
    return () => void ab.then((weg) => weg());
  }, [t]);

  const beenden = () => {
    if (vorgang) void befehle.vorgang_abbrechen({ vorgang }).catch(() => {});
    else zu(false);
  };
  const [schliessen, abbruchfrage] = useAbbruch(vorgang !== null, beenden);
  const anlegen = async () => {
    if (!name.trim() || vorgang) return;
    const neu = neuerVorgang();
    jetzt.current = neu;
    setVorgang(neu);
    setFehler(null);
    try {
      const { profil, hand } = await befehle.modpack_anlegen({ paket: paket.paket, name: name.trim(), ohne, vorgang: neu });
      await profileLaden();
      waehlen(profil.id);
      const fertig = () => melden("gut", m.packFertig(profil.name), undefined, { text: m.zumProfil, tun: () => gehen({ seite: "profil", profil: profil.id, reiter: "inhalte" }) });
      zu(true);
      if (hand) fragen({ art: "handladung", hand, danach: fertig });
      else fertig();
    } catch (f) {
      const e = alsFehler(f);
      jetzt.current = null;
      setVorgang(null);
      setStand(null);
      if (!e.abbruch) setFehler(e);
    }
  };

  const wahlfrei = v.inhalte.filter((i) => v.optional.includes(i.id));
  const heikel = v.programme.length + v.unbekannte_mods.length + v.skript_mods.length + v.fremde_quellen.length > 0;
  return (
    <Dialog
      titel={von ? t.gemein.teilen.vonTitel(von) : m.packTitel}
      zu={schliessen}
      fuss={
        <>
          <Knopf onClick={schliessen}>{t.allgemein.abbrechen}</Knopf>
          <Knopf stufe="haupt" data-fokus laedt={vorgang !== null} disabled={!name.trim()} onClick={() => void anlegen()}>
            {m.packAnlegen}
          </Knopf>
        </>
      }
    >
      {von && (
        <p className="packvon">
          <b>{t.gemein.teilen.von(von, v.name)}</b>
          <br />
          {t.gemein.teilen.vonWarnung}
        </p>
      )}
      <div className="packkopf">
        <Kachel titel={titel ?? v.name} bild={bild} />
        <div>
          <b>
            {titel ?? v.name} <i>{v.version}</i>
          </b>
          <small className="modfakten">
            <span>
              {v.minecraft} {LADER[v.lader]}
            </span>
            <span>{m.packInhalt(v.inhalte.length)}</span>
            <span>{m.packGroesse(dateigroesse(v.groesse_download, sprache))}</span>
          </small>
        </div>
      </div>
      <Feld name={m.packName} wert={name} aendern={setName} maxLength={64} disabled={vorgang !== null} fehler={name.trim() ? undefined : t.profile.nameFehlt} />
      {heikel ? (
        <section className="planwarnung">
          <TriangleAlert aria-hidden />
          <div>
            <h3>{m.packVorsicht}</h3>
            <p>{m.packVorsichtText}</p>
            <Aufzaehlung titel={m.packProgramme(v.programme.length)} liste={v.programme} />
            <Aufzaehlung titel={m.packSkripte(v.skript_mods.length)} liste={v.skript_mods} />
            <Aufzaehlung titel={m.packUnbekannt(v.unbekannte_mods.length)} liste={v.unbekannte_mods} />
            <Aufzaehlung titel={m.packQuellen(v.fremde_quellen.length)} liste={v.fremde_quellen} />
          </div>
        </section>
      ) : (
        <p className="packsicher" data-offen={!v.alles_bekannt || undefined}>
          {v.alles_bekannt ? <ShieldCheck aria-hidden /> : <Info aria-hidden />}
          {v.alles_bekannt ? m.packSicher : m.packGeprueft}
        </p>
      )}
      {wahlfrei.length > 0 && (
        <section className="planteil">
          <h3>{m.packOptional}</h3>
          <p className="leise">{m.packOptionalText}</p>
          <ul>
            {wahlfrei.map((i) => {
              const an = !ohne.includes(i.id);
              const um = () => !vorgang && setOhne((l) => (an ? [...l, i.id] : l.filter((x) => x !== i.id)));
              return (
                <li key={i.id} data-wahl onClick={um}>
                  <Haken name={inhaltsname(i)} an={an} aendern={um} />
                  <div>
                    <b>{inhaltsname(i)}</b>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <div className="packliste">
        <Aufzaehlung titel={m.packAlle} liste={[...new Set([...v.inhalte.map(inhaltsname), ...v.dateien])].slice(0, 500)} />
        <Aufzaehlung titel={m.packIgnoriert(v.ignoriert.length)} liste={v.ignoriert} />
        <Aufzaehlung titel={m.packFehlt(v.fehlt.length)} liste={v.fehlt} />
      </div>
      {vorgang && (
        <div className="packstand" role="status">
          <span>
            {stand?.text ?? m.wirdGeladen}
            {stand?.anteil !== undefined && <small>{prozent(stand.anteil, sprache)}</small>}
          </span>
          <Balken name={m.packAnlegen} anteil={stand?.anteil} />
        </div>
      )}
      {fehler && <Fehlerkasten fehler={fehler} />}
      {abbruchfrage}
    </Dialog>
  );
}
