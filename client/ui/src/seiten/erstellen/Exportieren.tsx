import { ChevronRight, File, Folder, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { Fehlerkasten } from "../../anmeldung/Anmeldestand";
import { useAbbruch } from "../../bausteine/Abbruch";
import { Dialog } from "../../bausteine/Dialog";
import { Feld } from "../../bausteine/Feld";
import { Knopf } from "../../bausteine/Knopf";
import { Umschalter } from "../../bausteine/Schalter";
import { befehle, neuerVorgang } from "../../bruecke/befehle";
import type { Fehler, Ordnereintrag, Profil } from "../../bruecke/typen";
import { useAnsicht } from "../../speicher/ansicht";
import { alsFehler } from "../../speicher/daten";
import { melden } from "../../speicher/meldungen";
import { useT } from "../../sprache";
import { useLaden } from "../profil/arbeit";
import { groesse, Haken, Laedt } from "../profil/teile";
import { gewaehlte, privates, stand, umstellen, type Wahl } from "./auswahl";
import { useDateien } from "./dateien";
import { Packstand } from "./Packstand";

/** So viele Zeilen zeigt ein aufgeklappter Ordner; mehr wählt niemand einzeln. */
const HOECHSTENS = 200;

const kurz = (pfad: string) => pfad.slice(pfad.lastIndexOf("/") + 1);

export default function Exportieren({ profil, zu }: { profil: Profil; zu: () => void }) {
  const t = useT();
  const x = t.erstellenSeite.export;
  const sprache = useAnsicht((s) => s.sprache);
  const dateien = useDateien(profil.id);
  const inhalte = useLaden(profil.id, () => befehle.inhalte_liste({ profil: profil.id }));
  const [format, setFormat] = useState<"salamipack" | "mrpack">("salamipack");
  const [name, setName] = useState(profil.name);
  const [version, setVersion] = useState("1.0");
  const [wahl, setWahl] = useState<Wahl>({});
  const [offen, setOffen] = useState<ReadonlySet<string>>(new Set());
  const [vorgang, setVorgang] = useState<string | null>(null);
  const [panne, setPanne] = useState<Fehler | null>(null);

  // Verwaltete Mods schreibt das Programm selbst hinein; im Ordner zählen nur die von Hand hineingelegten.
  const eigene = (inhalte.daten?.eigene ?? []).filter((e) => e.kennung.startsWith("mods/"));
  const wurzel = dateien.wurzel?.filter((e) => e.pfad !== "mods" || eigene.length > 0);
  const bytes: Record<string, number> = { ...dateien.bytes, mods: eigene.reduce((a, e) => a + e.groesse, 0) };
  const auswahl = gewaehlte(wahl, dateien.kinder, (wurzel ?? []).map((e) => e.pfad));
  const summe = auswahl.reduce((a, p) => a + (bytes[p] ?? 0), 0);
  const heikel = privates(auswahl);
  const bereit = wurzel !== undefined && (inhalte.daten !== undefined || inhalte.fehler !== undefined);

  const beenden = () => {
    if (vorgang) void befehle.vorgang_abbrechen({ vorgang }).catch(() => {});
    else zu();
  };
  const [schliessen, abbruchfrage] = useAbbruch(vorgang !== null, beenden);
  const los = async () => {
    const neu = neuerVorgang();
    setVorgang(neu);
    setPanne(null);
    try {
      const raus = await befehle.profil_exportieren({ profil: profil.id, format, name: name.trim(), version: version.trim() || "1.0", auswahl, vorgang: neu });
      if (raus) {
        const { ausgelassen: aus } = raus;
        melden(aus.length ? "hinweis" : "gut", x.fertig(raus.name), aus.length ? x.ausgelassen(aus.slice(0, 3).join(", "), Math.max(0, aus.length - 3)) : undefined);
        zu();
      }
    } catch (f) {
      const e = alsFehler(f);
      if (!e.abbruch) setPanne(e);
    }
    setVorgang(null);
  };

  const zeilen = (liste: Ordnereintrag[], tiefe: number): React.ReactNode =>
    liste.slice(0, HOECHSTENS).map((d) => {
      const name = kurz(d.pfad);
      const auf = offen.has(d.pfad);
      const klappbar = d.ordner && d.pfad !== "mods";
      const drin = dateien.kinder[d.pfad];
      const um = () => !vorgang && setWahl((w) => umstellen(w, dateien.kinder, d.pfad));
      const groesseHier = bytes[d.pfad];
      return (
        <li key={d.pfad}>
          <div className="baumzeile" style={{ paddingLeft: 8 + tiefe * 24 }} onClick={um}>
            {klappbar ? (
              <button
                type="button"
                className="baumpfeil"
                aria-expanded={auf}
                aria-label={auf ? x.zuklappen(name) : x.aufklappen(name)}
                onClick={(e) => {
                  e.stopPropagation();
                  setOffen((o) => new Set(auf ? [...o].filter((p) => p !== d.pfad) : [...o, d.pfad]));
                }}
              >
                <ChevronRight aria-hidden />
              </button>
            ) : (
              <i className="baumpfeil" />
            )}
            <Haken name={name} an={stand(wahl, dateien.kinder, d.pfad)} aendern={um} />
            {d.ordner ? <Folder aria-hidden /> : <File aria-hidden />}
            <span>{name}</span>
            <small>{tiefe === 0 && x.bekannt[d.pfad as keyof typeof x.bekannt]}</small>
            <em>{groesseHier === undefined ? "" : d.ordner && !groesseHier ? x.leerOrdner : groesse(groesseHier, sprache)}</em>
          </div>
          {auf && drin && drin.length > 0 && <ul>{zeilen(drin, tiefe + 1)}</ul>}
        </li>
      );
    });

  return (
    <Dialog
      titel={x.titel}
      zu={schliessen}
      fuss={
        <>
          <Knopf onClick={schliessen}>{t.allgemein.abbrechen}</Knopf>
          <Knopf stufe="haupt" laedt={vorgang !== null} disabled={!bereit || !name.trim()} onClick={() => void los()}>
            {x.speichern}
          </Knopf>
        </>
      }
    >
      <div className="formular exportform">
        <Feld name={x.name} wert={name} aendern={setName} maxLength={100} disabled={vorgang !== null} fehler={name.trim() ? undefined : t.profile.nameFehlt} data-fokus onFocus={(e) => e.target.select()} />
        <div className="exportkopf">
          <div className="feld">
            <span className="feld-name">{x.format}</span>
            <Umschalter
              name={x.format}
              wert={format}
              aendern={setFormat}
              liste={[
                { wert: "salamipack", text: "Salami" },
                { wert: "mrpack", text: "Modrinth" },
              ]}
            />
          </div>
          <Feld name={x.version} wert={version} aendern={setVersion} maxLength={32} disabled={vorgang !== null} />
        </div>
        <small className="feld-hilfe">{format === "salamipack" ? x.salami : x.modrinth}</small>
        <div className="feld">
          <span className="feld-name exportsumme">
            {x.dazu}
            {bereit && <small>{x.summe(groesse(summe, sprache))}</small>}
          </span>
          {dateien.fehler ? (
            <>
              <Fehlerkasten fehler={dateien.fehler} />
              <Knopf onClick={dateien.nochmal}>{t.allgemein.nochmal}</Knopf>
            </>
          ) : !bereit ? (
            <Laedt titel={x.laedt} />
          ) : wurzel.length ? (
            <ul className="baum">{zeilen(wurzel, 0)}</ul>
          ) : (
            <p className="leise">{x.leer}</p>
          )}
          <small className="feld-hilfe">
            {x.modsImmer} {!heikel.length && x.privat}
          </small>
        </div>
        {heikel.length > 0 && (
          <section className="planwarnung" role="status">
            <TriangleAlert aria-hidden />
            <div>
              <h3>{x.achtung}</h3>
              <p>{x.achtungText(heikel.map((p) => x.bekannt[p]).join(", "))}</p>
            </div>
          </section>
        )}
      </div>
      {vorgang && <Packstand titel={x.laeuft} vorgang={vorgang} />}
      {abbruchfrage}
      {panne && <Fehlerkasten fehler={panne} />}
    </Dialog>
  );
}
