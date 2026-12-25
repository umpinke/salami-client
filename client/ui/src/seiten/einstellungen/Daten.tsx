import { FolderOpen, FolderSync, RotateCcw, Save, Sparkles, Trash2 } from "lucide-react";
import { useState } from "react";
import { Rueckfrage } from "../../bausteine/Dialog";
import { Knopf, Symbolknopf } from "../../bausteine/Knopf";
import { befehle } from "../../bruecke/befehle";
import type { Aufraeumart, Geloeschtes } from "../../bruecke/typen";
import { useAnsicht } from "../../speicher/ansicht";
import { alsFehler, fehlerMelden, oeffnen, profileLaden, useDaten } from "../../speicher/daten";
import { melden } from "../../speicher/meldungen";
import { useT } from "../../sprache";
import { arbeiten, useArbeit, useEreignis, useLaden } from "../profil/arbeit";
import { datum, groesse, Haken } from "../profil/teile";
import { Abschnitt, Kurzliste, ohneNein, Stand, Zeile } from "./teile";

function Ordner() {
  const d = useT().dialogSeiten.einstellungen.daten;
  const eigener = useDaten((s) => s.einstellungen?.custom_game_directory);
  const arbeit = useArbeit("einstellungen/ordner");
  const verlegen = (vorgabe: boolean) =>
    void arbeiten(["einstellungen/ordner"], async () => {
      try {
        const programm = await befehle.spieldaten_verlegen({ vorgabe });
        if (!programm) return;
        await oeffnen(() => Promise.resolve(programm));
        melden("gut", d.ordnerFertig, d.ordnerAlte);
      } catch (f) {
        // Der neue Ort gilt schon, lässt sich aber nicht öffnen: Das klärt die Fehlerseite.
        if (["ordner_fehlt", "datenbank_kaputt"].includes(alsFehler(f).code)) await oeffnen(() => Promise.reject(f as Error));
        else ohneNein(f);
      }
    });
  return (
    <Zeile
      name={d.ordner}
      text={d.ordnerText}
      auch={d.ordnerAuch}
      stand={eigener ? <span className="epfad">{eigener}</span> : d.ordnerNormal}
      unten={
        <div className="eknoepfe">
          <Knopf symbol={<FolderSync aria-hidden />} laedt={arbeit !== undefined} onClick={() => verlegen(false)}>
            {d.ordnerWaehlen}
          </Knopf>
          {eigener && (
            <Knopf disabled={arbeit !== undefined} onClick={() => verlegen(true)}>
              {d.ordnerZurueck}
            </Knopf>
          )}
          <Knopf stufe="still" symbol={<FolderOpen aria-hidden />} onClick={() => void befehle.launcher_ordner_oeffnen({ ordner: "spieldaten" }).catch(fehlerMelden)}>
            {d.oeffnen}
          </Knopf>
        </div>
      }
    />
  );
}

function Sicherungen() {
  const { rueckgaengig } = useT().profile;
  const d = useT().dialogSeiten.einstellungen.daten;
  const sprache = useAnsicht((s) => s.sprache);
  const liste = useLaden("sicherungen", () => befehle.sicherungen_liste());
  const arbeit = useArbeit("einstellungen/sicherung");
  const sichern = () =>
    void arbeiten(["einstellungen/sicherung"], async () => {
      await befehle.sicherung_erstellen();
      await liste.neu();
      melden("gut", d.gesichert);
    });
  const zurueck = (name: string) =>
    void arbeiten(["einstellungen/sicherung"], async () => {
      try {
        const w = await befehle.sicherung_wiederherstellen({ name });
        await profileLaden();
        await liste.neu();
        const ruecknahme = () =>
          void arbeiten(["einstellungen/sicherung"], async () => {
            await befehle.sicherung_zuruecknehmen({ zurueck: w.zurueck });
            await profileLaden();
            await liste.neu();
            melden("gut", d.sicherungRueck);
          });
        melden("gut", d.sicherungZurueck(w.profile), w.kaputt ? d.sicherungKaputt(w.kaputt) : undefined, { text: rueckgaengig, tun: ruecknahme });
      } catch (f) {
        ohneNein(f);
      }
    });
  return (
    <Zeile
      name={d.sicherungen}
      text={d.sicherungenText}
      auch="Backup Sicherung Sicherungen"
      stand={d.sicherungenStand}
      unten={
        <>
          <Stand von={liste} />
          {liste.daten?.length === 0 && <p className="leise">{d.sicherungenKeine}</p>}
          {liste.daten && liste.daten.length > 0 && (
            <Kurzliste
              alle={liste.daten}
              kurz={3}
              zeile={(s) => (
                <li key={s.name}>
                  <div>
                    <b>{datum(Date.parse(s.zeit), sprache)}</b>
                  </div>
                  <Knopf symbol={<RotateCcw aria-hidden />} disabled={arbeit !== undefined} aria-label={d.sicherungLaden(datum(Date.parse(s.zeit), sprache))} onClick={() => zurueck(s.name)}>
                    {d.wiederherstellen}
                  </Knopf>
                </li>
              )}
            />
          )}
        </>
      }
    >
      <Knopf symbol={<Save aria-hidden />} laedt={arbeit !== undefined} onClick={sichern}>
        {d.sichern}
      </Knopf>
    </Zeile>
  );
}

function Papierkorb() {
  const d = useT().dialogSeiten.einstellungen.daten;
  const sprache = useAnsicht((s) => s.sprache);
  const liste = useLaden("papierkorb", () => befehle.papierkorb_liste());
  const [weg, setWeg] = useState<Geloeschtes | null>(null);
  const arbeit = useArbeit("einstellungen/papierkorb");
  useEreignis("profile_geaendert", () => void liste.neu());
  const tun = (auftrag: () => Promise<unknown>) =>
    void arbeiten(["einstellungen/papierkorb"], async () => {
      await auftrag();
      await liste.neu();
    });
  return (
    <Zeile
      name={d.papierkorb}
      text={d.papierkorbText}
      stand={liste.daten?.length === 0 ? d.papierkorbLeer : undefined}
      unten={
        <>
          <Stand von={liste} />
          {liste.daten && liste.daten.length > 0 && (
            <Kurzliste
              alle={liste.daten}
              kurz={4}
              zeile={(g) => (
                <li key={g.name}>
                  <div>
                    <b>{g.profil.name}</b>
                    <small>
                      {d.geloeschtAm(datum(g.geloescht, sprache))}
                      {!g.mit_ordner && `, ${d.ohneOrdner}`}
                    </small>
                  </div>
                  <Knopf
                    symbol={<RotateCcw aria-hidden />}
                    disabled={arbeit !== undefined}
                    aria-label={d.profilZurueck(g.profil.name)}
                    onClick={() =>
                      tun(async () => {
                        const p = await befehle.papierkorb_wiederherstellen({ name: g.name });
                        await profileLaden();
                        melden("gut", d.wiederDa(p.name));
                      })
                    }
                  >
                    {d.wiederherstellen}
                  </Knopf>
                  <Symbolknopf name={d.endgueltig(g.profil.name)} disabled={arbeit !== undefined} onClick={() => setWeg(g)}>
                    <Trash2 />
                  </Symbolknopf>
                </li>
              )}
            />
          )}
          {weg && (
            <Rueckfrage
              titel={d.endgueltigTitel}
              ja={d.endgueltigJa}
              gefahr
              bestaetigen={() => {
                tun(() => befehle.papierkorb_loeschen({ name: weg.name }));
                setWeg(null);
              }}
              zu={() => setWeg(null)}
            >
              <p>{weg.mit_ordner ? d.endgueltigText(weg.profil.name) : d.endgueltigOhne(weg.profil.name)}</p>
            </Rueckfrage>
          )}
        </>
      }
    >
      <Knopf stufe="still" symbol={<FolderOpen aria-hidden />} onClick={() => void befehle.launcher_ordner_oeffnen({ ordner: "papierkorb" }).catch(fehlerMelden)}>
        {d.papierkorbOrdner}
      </Knopf>
    </Zeile>
  );
}

function Aufraeumen() {
  const t = useT();
  const d = t.dialogSeiten.einstellungen.daten;
  const sprache = useAnsicht((s) => s.sprache);
  const liste = useLaden("aufraeumen", () => befehle.aufraeumen_pruefen());
  const [ohne, setOhne] = useState<Aufraeumart[]>([]);
  const [frage, setFrage] = useState(false);
  const arbeit = useArbeit("einstellungen/aufraeumen");
  const posten = liste.daten?.filter((p) => p.bytes > 0) ?? [];
  const gewaehlt = posten.filter((p) => !ohne.includes(p.art));
  const summe = groesse(gewaehlt.reduce((n, p) => n + p.bytes, 0), sprache);
  const weg = () =>
    void arbeiten(["einstellungen/aufraeumen"], async () => {
      const frei = await befehle.aufraeumen({ arten: gewaehlt.map((p) => p.art) });
      await liste.neu();
      melden("gut", d.aufgeraeumt(groesse(frei.bytes, sprache)));
    });
  return (
    <Zeile
      name={d.aufraeumen}
      text={d.aufraeumenText}
      auch={d.aufraeumenAuch}
      stand={liste.daten && !posten.length ? d.aufraeumenNichts : undefined}
      unten={
        <>
          <Stand von={liste} />
          {posten.length > 0 && (
            <ul className="eliste">
              {posten.map((p) => (
                <li key={p.art}>
                  <Haken name={d.arten[p.art]} an={!ohne.includes(p.art)} aendern={() => setOhne(ohne.includes(p.art) ? ohne.filter((a) => a !== p.art) : [...ohne, p.art])} />
                  <div>
                    <b>{d.arten[p.art]}</b>
                    <small>{d.artenText[p.art]}</small>
                  </div>
                  <span className="ezahl">{groesse(p.bytes, sprache)}</span>
                </li>
              ))}
            </ul>
          )}
          {frage && (
            <Rueckfrage
              titel={d.aufraeumenTitel}
              ja={d.aufraeumenJa(summe)}
              gefahr
              bestaetigen={() => {
                setFrage(false);
                weg();
              }}
              zu={() => setFrage(false)}
            >
              <p>{d.aufraeumenFrage(gewaehlt.map((p) => d.arten[p.art]).join(", "))}</p>
              <p className="leise">{d.aufraeumenBleibt}</p>
            </Rueckfrage>
          )}
        </>
      }
    >
      {posten.length > 0 && (
        <Knopf symbol={<Sparkles aria-hidden />} laedt={arbeit !== undefined} disabled={!gewaehlt.length} onClick={() => setFrage(true)}>
          {d.aufraeumenJa(summe)}
        </Knopf>
      )}
    </Zeile>
  );
}

export function Daten() {
  const d = useT().dialogSeiten.einstellungen.daten;
  return (
    <>
      <Abschnitt titel={d.speicherort}>
        <Ordner />
      </Abschnitt>
      <Abschnitt titel={d.sicherheit}>
        <Sicherungen />
        <Papierkorb />
      </Abschnitt>
      <Abschnitt titel={d.platz}>
        <Aufraeumen />
      </Abschnitt>
    </>
  );
}
