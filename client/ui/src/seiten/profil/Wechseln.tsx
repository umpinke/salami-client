import { useState } from "react";
import { Fehlerkasten } from "../../anmeldung/Anmeldestand";
import { useAbbruch } from "../../bausteine/Abbruch";
import { Dialog } from "../../bausteine/Dialog";
import { Knopf } from "../../bausteine/Knopf";
import { Auswahl } from "../../bausteine/Menue";
import { Umschalter } from "../../bausteine/Schalter";
import { Balken } from "../../bausteine/Zustand";
import { befehle, neuerVorgang } from "../../bruecke/befehle";
import type { Fehler, Lader, Profil, Wechsel } from "../../bruecke/typen";
import { alsFehler, profileLaden } from "../../speicher/daten";
import { melden } from "../../speicher/meldungen";
import { fragen, reparieren } from "../../speicher/start";
import { useT } from "../../sprache";
import { REIHE, useGesperrteLader, Versionswahl } from "../erstellen/Versionswahl";
import { LADER } from "../gemeinsam";
import { useLaden } from "./arbeit";
import { Laedt } from "./teile";
import { Punkte } from "./Versionswahl";

/** Version und Loader wechseln: erst zeigen, was aus den Mods wird, dann umstellen. */
export default function Wechseln({ profil, zu }: { profil: Profil; zu: () => void }) {
  const t = useT();
  const w = t.profilSeite.wechseln;
  const liste = useLaden("versionen", () => befehle.minecraft_versionen());
  const [version, setVersion] = useState(profil.game_version);
  const [lader, setLader] = useState<Lader>(profil.loader);
  const [laderVersion, setLaderVersion] = useState<string | null>(profil.loader_version);
  const [ergebnis, setErgebnis] = useState<Wechsel | null>(null);
  const [vorgang, setVorgang] = useState<string | null>(null);
  const [fehler, setFehler] = useState<Fehler | null>(null);

  const gesperrt = useGesperrteLader(version);
  const wirksam = gesperrt.includes(lader) ? "vanilla" : lader;
  const gibt = useLaden(`${wirksam}/${version}`, async () => (wirksam === "vanilla" ? [] : befehle.lader_versionen({ lader: wirksam, minecraft: version })));
  const feste = gibt.daten?.some((l) => l.version === laderVersion) ? laderVersion : null;
  const gleich = version === profil.game_version && wirksam === profil.loader && feste === profil.loader_version;

  const beenden = () => {
    if (vorgang) void befehle.vorgang_abbrechen({ vorgang }).catch(() => {});
    zu();
  };
  const [schliessen, abbruchfrage] = useAbbruch(vorgang !== null && ergebnis !== null, beenden);
  const mit = async (tun: (vorgang: string) => Promise<void>) => {
    const neu = neuerVorgang();
    setVorgang(neu);
    setFehler(null);
    try {
      await tun(neu);
    } catch (f) {
      const e = alsFehler(f);
      if (!e.abbruch) setFehler(e);
      setErgebnis(null);
    }
    setVorgang(null);
  };
  const pruefen = () =>
    mit(async (v) => setErgebnis(await befehle.profil_wechsel_pruefen({ profil: profil.id, minecraft: version, lader: wirksam, laderVersion: feste, vorgang: v })));
  const umstellen = (e: Wechsel) =>
    mit(async (v) => {
      const hand = await befehle.profil_wechseln({ wechsel: e.wechsel, vorgang: v });
      await profileLaden();
      zu();
      melden("gut", w.fertig(profil.name, e.minecraft));
      if (hand) fragen({ art: "handladung", hand, danach: () => void reparieren(profil.id, profil.name) });
    });

  const nichts = ergebnis && !ergebnis.fehlt.length && !ergebnis.neu.length && !ergebnis.bleibt.length;
  return (
    <Dialog
      titel={ergebnis ? w.pruefTitel(ergebnis.minecraft, LADER[ergebnis.lader]) : w.titel}
      zu={schliessen}
      fuss={
        <>
          {ergebnis && (
            <Knopf stufe="still" className="links" disabled={vorgang !== null} onClick={() => setErgebnis(null)}>
              {w.zurueck}
            </Knopf>
          )}
          <Knopf onClick={schliessen}>{t.allgemein.abbrechen}</Knopf>
          {ergebnis ? (
            <Knopf stufe="haupt" laedt={vorgang !== null} onClick={() => void umstellen(ergebnis)} data-fokus>
              {w.umstellen}
            </Knopf>
          ) : (
            <Knopf stufe="haupt" laedt={vorgang !== null} disabled={gleich || !liste.daten} onClick={() => void pruefen()}>
              {w.weiter}
            </Knopf>
          )}
        </>
      }
    >
      {ergebnis ? (
        <div className="planliste">
          <p>{nichts ? w.ohneMods : ergebnis.fehlt.length ? w.fehltText(ergebnis.fehlt.length) : w.allesGut}</p>
          <Punkte titel={w.fehlt} liste={ergebnis.fehlt} warnung />
          <Punkte titel={w.neu} liste={ergebnis.neu.map((n) => `${n.version.name || n.version.projekt}`)} />
          <Punkte titel={w.bleibt} liste={ergebnis.bleibt} />
          {ergebnis.fehler.map((f, i) => (
            <Fehlerkasten key={i} fehler={f.fehler} />
          ))}
          <p className="leise">{w.weltenHinweis}</p>
        </div>
      ) : liste.fehler ? (
        <>
          <Fehlerkasten fehler={liste.fehler} />
          <Knopf onClick={liste.nochmal}>{t.allgemein.nochmal}</Knopf>
        </>
      ) : !liste.daten ? (
        <Laedt titel={t.neu.laedt} />
      ) : (
        <div className="formular">
          <Versionswahl liste={liste.daten} wert={version} aendern={setVersion} />
          <div className="feld">
            <span className="feld-name">{t.neu.loader}</span>
            <Umschalter name={t.neu.loader} wert={wirksam} aendern={setLader} liste={REIHE.map((l) => ({ wert: l, text: LADER[l], aus: gesperrt.includes(l) }))} />
            {gesperrt.length > 0 && <p className="leise">{t.neu.loaderFehlt(gesperrt.map((l) => LADER[l]).join(", "), version)}</p>}
          </div>
          {wirksam !== "vanilla" && (
            <div className="feld">
              <span className="feld-name">{w.laderVersion(LADER[wirksam])}</span>
              <Auswahl
                breit
                name={w.laderVersion(LADER[wirksam])}
                text={feste ?? w.automatisch}
                aus={!gibt.daten}
                punkte={[
                  { id: "auto", text: w.automatisch, gewaehlt: feste === null, tun: () => setLaderVersion(null) },
                  ...(gibt.daten ?? []).map((l, i) => ({ id: l.version, text: l.version, zusatz: l.stabil ? undefined : w.unfertig, abgesetzt: i === 0, gewaehlt: l.version === feste, tun: () => setLaderVersion(l.version) })),
                ]}
              />
            </div>
          )}
        </div>
      )}
      {vorgang && <Balken name={ergebnis ? w.stelltUm : w.prueft} />}
      {abbruchfrage}
      {fehler && <Fehlerkasten fehler={fehler} />}
    </Dialog>
  );
}
