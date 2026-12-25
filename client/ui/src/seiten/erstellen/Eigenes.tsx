import { ChevronDown, ImagePlus, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Fehlerkasten } from "../../anmeldung/Anmeldestand";
import { Dialog } from "../../bausteine/Dialog";
import { Feld } from "../../bausteine/Feld";
import { Knopf, Symbolknopf } from "../../bausteine/Knopf";
import { Auswahl } from "../../bausteine/Menue";
import { Schalterzeile, Umschalter } from "../../bausteine/Schalter";
import { Speicherregler } from "../../bausteine/Speicherregler";
import { befehle } from "../../bruecke/befehle";
import type { Datei, Fehler, Lader, Speicher } from "../../bruecke/typen";
import { MiniScheibe } from "../../scheibe/MiniScheibe";
import { useAnsicht } from "../../speicher/ansicht";
import { alsFehler, fehlerMelden, profileLaden, useDaten, waehlen } from "../../speicher/daten";
import { melden } from "../../speicher/meldungen";
import { useT } from "../../sprache";
import { LADER } from "../gemeinsam";
import { useLaden } from "../profil/arbeit";
import { Laedt } from "../profil/teile";
import { erstellen } from "./einfuhr";
import { REIHE, useGesperrteLader, Versionswahl } from "./Versionswahl";

const NEU = "\0neu";

export function Eigenes() {
  const t = useT();
  const e = t.erstellenSeite.eigen;
  const sprache = useAnsicht((s) => s.sprache);
  const profile = useDaten((s) => s.profile);
  const vorgabe = useDaten((s) => s.einstellungen?.global_memory_settings) ?? { min: 1024, max: 4096 };
  const liste = useLaden("versionen", () => befehle.minecraft_versionen());
  const [name, setName] = useState("");
  const [bild, setBild] = useState<Datei | null>(null);
  const [gewaehlt, setGewaehlt] = useState<string | null>(null);
  const [lader, setLader] = useState<Lader>("fabric");
  const [laderVersion, setLaderVersion] = useState<string | null>(null);
  const [salami, setSalami] = useState(true);
  const [gruppe, setGruppe] = useState<string | null>(null);
  const [neueGruppe, setNeueGruppe] = useState("");
  const [gemeinsam, setGemeinsam] = useState(false);
  const [speicher, setSpeicher] = useState<Speicher | null>(null);
  const [mehr, setMehr] = useState(false);
  const [versucht, setVersucht] = useState(false);
  const [fehler, setFehler] = useState<Fehler | null>(null);
  const [laedt, setLaedt] = useState(false);

  const version = gewaehlt ?? liste.daten?.latest.release ?? "";
  const gesperrt = useGesperrteLader(version);
  const wirksam = gesperrt.includes(lader) ? "vanilla" : lader;
  const gibt = useLaden(`${wirksam}/${version}`, async () => (wirksam === "vanilla" || !version ? [] : befehle.lader_versionen({ lader: wirksam, minecraft: version })));
  const feste = gibt.daten?.some((l) => l.version === laderVersion) ? laderVersion : null;
  const paket = useLaden(`${wirksam === "fabric"}/${version}`, async () => (wirksam === "fabric" && version ? befehle.salami_pack({ minecraft: version }) : []));
  // Nur eine klare Antwort sperrt; ohne Netz entscheidet der erste Start.
  const ohnePaket = wirksam !== "fabric" ? e.salamiNurFabric : paket.daten && !paket.daten.some((m) => m.verfuegbar) ? e.salamiNochNicht(version) : null;

  const sauber = name.trim();
  const gruppen = [...new Set((profile ?? []).flatMap((p) => p.group ?? []))].sort((a, b) => a.localeCompare(b, sprache));
  const gruppenname = gruppe === NEU ? neueGruppe.trim() : gruppe;
  const gb = `${new Intl.NumberFormat(sprache, { maximumFractionDigits: 1 }).format(vorgabe.max / 1024)} GB`;

  const bildWaehlen = async () => {
    try {
      const [d] = await befehle.datei_waehlen({ zweck: "bild" });
      if (d) setBild(d);
    } catch (f) {
      fehlerMelden(f);
    }
  };
  const anlegen = async (ev: FormEvent) => {
    ev.preventDefault();
    setVersucht(true);
    if (gruppe === NEU && !gruppenname) setMehr(true);
    if (!sauber || laedt || (gruppe === NEU && !gruppenname)) return;
    setLaedt(true);
    setFehler(null);
    try {
      const p = await befehle.profil_anlegen({
        angaben: {
          name: sauber,
          minecraft: version,
          lader: wirksam,
          lader_version: feste,
          gruppe: gruppenname,
          speicher,
          gemeinsam: gemeinsam && gruppenname !== null,
          salami_pack: salami && !ohnePaket,
        },
      });
      let bildfehler: Fehler | null = null;
      if (bild) await befehle.profil_bild_setzen({ profil: p.id, stelle: "banner", datei: bild.datei }).catch((f) => (bildfehler = alsFehler(f)));
      await profileLaden();
      waehlen(p.id);
      if (bildfehler) melden("hinweis", e.symbolFehler, (bildfehler as Fehler).titel);
      else melden("gut", t.neu.fertig(p.name));
      erstellen(null);
    } catch (f) {
      setFehler(alsFehler(f));
      setLaedt(false);
    }
  };

  return (
    <Dialog
      titel={e.titel}
      zu={() => erstellen(null)}
      fuss={
        <>
          <Knopf stufe="still" className="links" disabled={laedt} onClick={() => erstellen("wege")}>
            {t.erstellenSeite.zurueck}
          </Knopf>
          <Knopf onClick={() => erstellen(null)}>{t.allgemein.abbrechen}</Knopf>
          <Knopf stufe="haupt" type="submit" form="neues-profil" laedt={laedt} disabled={!version}>
            {t.neu.erstellen}
          </Knopf>
        </>
      }
    >
      <form id="neues-profil" className="formular neuform" onSubmit={(ev) => void anlegen(ev)}>
        <div className="neuform-kopf">
          <button type="button" className="neuform-symbol" aria-label={e.symbolWaehlen} data-hinweis={e.symbolWaehlen} onClick={() => void bildWaehlen()}>
            {bild ? <ImagePlus aria-hidden /> : <MiniScheibe saat="neues-profil" />}
          </button>
          <div>
            <Feld name={t.neu.name} wert={name} aendern={setName} placeholder={t.neu.nameBeispiel} maxLength={64} fehler={versucht && !sauber ? t.profile.nameFehlt : undefined} data-fokus />
            <div className="leise neuform-bild">
              {bild ? (
                <>
                  <span>
                    {e.symbol}: {bild.name}
                  </span>
                  <Symbolknopf name={e.symbolWeg} onClick={() => setBild(null)}>
                    <X />
                  </Symbolknopf>
                </>
              ) : (
                <span>{profile?.some((p) => p.name === sauber) ? t.neu.vorhanden : e.symbolOhne}</span>
              )}
            </div>
          </div>
        </div>
        <div className="neuform-spalten">
          {liste.fehler ? (
            <div className="feld">
              <Fehlerkasten fehler={liste.fehler} />
              <Knopf onClick={liste.nochmal}>{t.allgemein.nochmal}</Knopf>
            </div>
          ) : liste.daten ? (
            <Versionswahl liste={liste.daten} wert={version} aendern={setGewaehlt} />
          ) : (
            <Laedt titel={t.neu.laedt} />
          )}
          <div>
            <fieldset disabled={ohnePaket !== null}>
              <Schalterzeile name={e.salami} erklaerung={ohnePaket ?? e.salamiText} an={salami && !ohnePaket} aendern={setSalami} />
            </fieldset>
            {!mehr && (
              <small className="feld-hilfe">
                {t.neu.loader}: {LADER[wirksam]}. {gesperrt.includes(lader) ? t.neu.loaderFehlt(LADER[lader], version) : wirksam === "vanilla" ? e.ohneLader : t.neu.loaderText}
              </small>
            )}
            <button type="button" className="textknopf neuform-mehr" aria-expanded={mehr} aria-controls="neuform-mehr" onClick={() => setMehr(!mehr)}>
              {e.mehr}
              <ChevronDown aria-hidden />
            </button>
          </div>
        </div>
        {mehr && (
          <div className="neuform-spalten neuform-unten" id="neuform-mehr">
            <div>
              <div className="feld">
                <span className="feld-name">{t.neu.loader}</span>
                <Umschalter name={t.neu.loader} wert={wirksam} aendern={setLader} liste={REIHE.map((l) => ({ wert: l, text: LADER[l], aus: gesperrt.includes(l) }))} />
                <small className="feld-hilfe">
                  {gesperrt.length ? t.neu.loaderFehlt(gesperrt.map((l) => LADER[l]).join(", "), version) : wirksam === "vanilla" ? e.ohneLader : t.neu.loaderText}
                </small>
              </div>
              {wirksam !== "vanilla" && (
                <div className="feld">
                  <span className="feld-name">{e.laderVersion}</span>
                  <Auswahl
                    breit
                    name={e.laderVersion}
                    text={feste ?? e.automatisch}
                    aus={!gibt.daten?.length}
                    punkte={[
                      { id: "auto", text: e.automatisch, gewaehlt: feste === null, tun: () => setLaderVersion(null) },
                      ...(gibt.daten ?? []).map((l, i) => ({ id: l.version, text: l.version, zusatz: l.stabil ? undefined : e.unfertig, abgesetzt: i === 0, gewaehlt: l.version === feste, tun: () => setLaderVersion(l.version) })),
                    ]}
                  />
                </div>
              )}
            </div>
            <div>
              <div className="feld">
                <span className="feld-name">{e.gruppe}</span>
                <Auswahl
                  breit
                  name={e.gruppe}
                  text={gruppe === NEU ? e.gruppeNeu : (gruppe ?? e.gruppeKeine)}
                  punkte={[
                    { id: "keine", text: e.gruppeKeine, gewaehlt: gruppe === null, tun: () => setGruppe(null) },
                    ...gruppen.map((g, i) => ({ id: `g-${g}`, text: g, abgesetzt: i === 0, gewaehlt: gruppe === g, tun: () => setGruppe(g) })),
                    { id: "neu", text: e.gruppeNeu, abgesetzt: true, gewaehlt: gruppe === NEU, tun: () => setGruppe(NEU) },
                  ]}
                />
              </div>
              {gruppe === NEU && <Feld name={e.gruppeNeu} wert={neueGruppe} aendern={setNeueGruppe} placeholder={e.gruppeBeispiel} maxLength={64} autoFocus fehler={versucht && !gruppenname ? e.gruppeFehlt : undefined} />}
              <fieldset disabled={!gruppenname}>
                <Schalterzeile name={e.ordner} erklaerung={gruppenname ? e.ordnerText(gruppenname) : e.ordnerOhne} an={gemeinsam && !!gruppenname} aendern={setGemeinsam} />
              </fieldset>
              <Schalterzeile name={e.speicher} erklaerung={e.speicherText(gb)} an={speicher !== null} aendern={(an) => setSpeicher(an ? vorgabe : null)} />
              {speicher && <Speicherregler wert={speicher} speichern={setSpeicher} />}
            </div>
          </div>
        )}
      </form>
      {fehler && <Fehlerkasten fehler={fehler} />}
    </Dialog>
  );
}
