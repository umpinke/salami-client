import { ArrowDownWideNarrow, AppWindow, FolderOpen, HardDrive, Keyboard, Mic, Pause, Play, Save, Settings, Star } from "lucide-react";
import { useDeferredValue, useEffect, useMemo } from "react";
import { Suche } from "../../bausteine/Feld";
import { Knopf, Symbolknopf } from "../../bausteine/Knopf";
import { Auswahl } from "../../bausteine/Menue";
import { Balken, Zustand } from "../../bausteine/Zustand";
import { befehle } from "../../bruecke/befehle";
import { useAnsicht } from "../../speicher/ansicht";
import { fehlerMelden } from "../../speicher/daten";
import { oeffnen } from "../../speicher/fenster";
import { melden } from "../../speicher/meldungen";
import { dauer, texte, useT } from "../../sprache";
import { Einschalten } from "../Einschalten";
import { groesse, Kaputt, Laedt } from "../profil/teile";
import { Offener } from "./Ansehen";
import { Karte, ordnerOeffnen } from "./Karte";
import { anzeige, gefiltert, mikrofonAn, type Clipsortierung } from "./modell";
import { aufnahme, clipEinstellen, clipsLaden, useClips } from "./speicher";
import { GRENZEN, useTaste } from "./teile";

const einstellungenOeffnen = () => oeffnen({ einstellungen: "clips" });

function Aufnahmestand() {
  const t = useT().clips;
  const sprache = useAnsicht((s) => s.sprache);
  const taste = useTaste();
  const stand = useClips((s) => s.stand);
  const e = useClips((s) => s.einstellungen);
  if (!stand || !e) return null;
  const wie = anzeige(stand, e);
  const art = { aus: "aus", bereit: "an", sucht: "warnung", laeuft: "live", pausiert: "warnung", fehler: "fehler" }[wie];
  const im = stand.stand.art === "laeuft" ? stand.stand.sekunden : 0;
  const zusatz = () => {
    if (stand.speichert) return t.stand.speichert;
    if (wie === "laeuft" && im < e.pre_roll_seconds) return t.stand.imSpeicher(dauer(im, sprache));
    if ((wie === "laeuft" || wie === "bereit") && e.hotkey_save)
      return (
        <>
          <kbd>{taste(e.hotkey_save)}</kbd> {t.stand.speichernMit} {dauer(e.pre_roll_seconds, sprache)}
        </>
      );
    return wie === "bereit" ? t.stand.bereitText : null;
  };
  return (
    <div className="clipstand" data-art={art}>
      <div role="status">
        <b>
          {t.stand[wie]}
          {mikrofonAn(stand, e) && (
            <span className="clipmikro" role="img" aria-label={t.leiste.mikrofon} data-hinweis={t.leiste.mikrofon}>
              <Mic aria-hidden />
            </span>
          )}
        </b>
        <small>{zusatz()}</small>
      </div>
      {wie === "laeuft" && (
        <>
          <Symbolknopf name={t.jetzt} disabled={stand.speichert} onClick={() => aufnahme("speichern")}>
            <Save />
          </Symbolknopf>
          <Symbolknopf name={t.pause} onClick={() => aufnahme("pause")}>
            <Pause />
          </Symbolknopf>
        </>
      )}
      {wie === "pausiert" && (
        <Symbolknopf name={t.weiter} onClick={() => aufnahme("weiter")}>
          <Play />
        </Symbolknopf>
      )}
    </div>
  );
}

/** Aufnahme und Platz auf einen Blick */
function Pult() {
  const t = useT().clips;
  const sprache = useAnsicht((s) => s.sprache);
  const taste = useTaste();
  const { liste, einstellungen: e, stand } = useClips();
  const platz = liste && (liste.hoechstens === null ? groesse(liste.belegt, sprache) : t.belegtVon(groesse(liste.belegt, sprache), groesse(liste.hoechstens, sprache)));
  return (
    <aside className="clippult">
      {e?.enabled && e.hotkey_save && stand && <kbd aria-hidden>{taste(e.hotkey_save)}</kbd>}
      <Aufnahmestand />
      {liste && liste.clips.length > 0 && (
        <div className="clipplatz" data-voll={(liste.hoechstens !== null && liste.belegt > liste.hoechstens * 0.9) || undefined}>
          <span>{t.belegt}</span>
          <small>{platz}</small>
          {liste.hoechstens !== null && <Balken name={t.belegt} anteil={Math.min(1, liste.belegt / liste.hoechstens)} />}
        </div>
      )}
      <p className="clipbeta">
        <b>{t.beta}</b> {t.betaText}
      </p>
    </aside>
  );
}

function Warnungen() {
  const t = useT().clips;
  const stand = useClips((s) => s.stand);
  const an = useClips((s) => !!s.einstellungen?.enabled);
  if (!stand || !an) return null;
  const grund = stand.stand.art === "fehler" ? stand.stand.grund : null;
  if (!grund && !stand.hinweise.length) return null;
  return (
    <div className="clipwarnungen">
      {grund && (
        <div className="clipwarnung" role="alert" data-art="fehler">
          <p>{t.grund[grund]}</p>
          {grund === "kein_recht" && <Knopf onClick={() => void befehle.clips_rechte_oeffnen().catch(fehlerMelden)}>{t.rechte}</Knopf>}
          {grund !== "zu_alt" && <Knopf onClick={() => aufnahme("neu")}>{t.neuVersuchen}</Knopf>}
        </div>
      )}
      {stand.hinweise.map((h) => (
        <div className="clipwarnung" role="status" key={h}>
          <p>{t.hinweis[h]}</p>
          {/* Fehlt Windows 11, lässt sich in den Einstellungen nichts daran ändern. */}
          {h !== "kein_spielton" && <Knopf onClick={einstellungenOeffnen}>{t.einstellungen}</Knopf>}
        </div>
      ))}
    </div>
  );
}

async function mehrPlatz() {
  const { einstellungen: e, liste } = useClips.getState();
  const jetzt = e?.max_storage_gb ?? 0;
  const neu = GRENZEN.find((g) => g > jetzt) ?? 0;
  const f = await clipEinstellen({ max_storage_gb: neu });
  if (f) return fehlerMelden(f);
  if (liste) await clipsLaden();
  const { clips: t } = texte();
  melden("gut", neu ? t.jetztPlatz(t.einst.gb(neu)) : t.jetztOhneGrenze);
}

function Galerie() {
  const t = useT().clips;
  const taste = useTaste();
  const { liste, fehler, sortierung, nurFavoriten, suche: roh, einstellungen: e } = useClips();
  const suche = useDeferredValue(roh.trim());
  const zeigen = useMemo(() => gefiltert(liste?.clips ?? [], suche, sortierung, nurFavoriten), [liste, suche, sortierung, nurFavoriten]);
  if (fehler && !liste)
    return (
      <div className="clipblatt">
        <Pult />
        <Kaputt titel={t.ladefehler} fehler={fehler} nochmal={() => void clipsLaden()} />
      </div>
    );
  if (!liste) return <Laedt titel={t.laedt} />;
  const alle = () => useClips.setState({ suche: "", nurFavoriten: false });
  const voll = liste.hoechstens !== null && liste.belegt > liste.hoechstens * 0.9;
  // Der neueste Clip steht groß vorn, solange niemand etwas Bestimmtes sucht.
  const kino = sortierung === "neu" && !suche && !nurFavoriten ? zeigen[0] : undefined;
  const rest = kino ? zeigen.slice(1) : zeigen;
  const leer = () => {
    if (!liste.clips.length) return <Zustand titel={t.leer} text={e?.hotkey_save ? t.leerText(taste(e.hotkey_save)) : t.leerOhneTaste} />;
    if (nurFavoriten && !suche) return <Zustand titel={t.keineFavoriten} text={t.keineFavoritenText} knoepfe={<Knopf onClick={alle}>{t.alleZeigen}</Knopf>} />;
    return <Zustand titel={t.keineTreffer} text={suche ? t.keineTrefferText(suche) : undefined} knoepfe={<Knopf onClick={alle}>{t.alleZeigen}</Knopf>} />;
  };
  return (
    <div className="clipblatt">
      <Warnungen />
      <div className="clipbuehne" data-kino={kino ? "" : undefined}>
        {kino && (
          <ul aria-label={t.sortierung.neu}>
            <Karte key={kino.id} clip={kino} />
          </ul>
        )}
        <Pult />
      </div>
      {voll && liste.hoechstens !== null && (
        <div className="clipwarnung clipvoll" role="status">
          <p>{t.fastVoll}</p>
          <Knopf onClick={() => useClips.setState({ sortierung: "gross", nurFavoriten: false, suche: "" })}>{t.aufraeumen}</Knopf>
          <Knopf onClick={() => void mehrPlatz()}>{t.mehrPlatz}</Knopf>
        </div>
      )}
      {zeigen.length > 0 && <h2 className="clipzahl">{t.anzahl(zeigen.length)}</h2>}
      {zeigen.length ? (
        <ul className="clips" aria-label={t.liste}>
          {rest.map((c) => (
            <Karte key={c.id} clip={c} />
          ))}
        </ul>
      ) : (
        leer()
      )}
    </div>
  );
}

export default function Clips() {
  const t = useT().clips;
  const taste = useTaste();
  const { sortierung, nurFavoriten, suche, einstellungen: e, liste, fehler } = useClips();
  useEffect(() => void clipsLaden(), []);
  // Wer schon Clips hat, kommt auch bei ausgeschalteter Aufnahme an sie heran.
  const ohne = e?.enabled === false && !liste?.clips.length && !fehler;
  if (ohne && !liste) return null;
  return (
    <div className="gemeinseite clipseite">
      <header className="flachband auf-band">
        <h1>{t.titel}</h1>
        {!ohne && (
          <>
            <Suche name={t.suchen} wert={suche} aendern={(w) => useClips.setState({ suche: w })} />
            <Auswahl
              name={t.sortieren}
              text={t.sortierung[sortierung]}
              symbol={<ArrowDownWideNarrow aria-hidden />}
              punkte={(["neu", "alt", "gross"] satisfies Clipsortierung[]).map((s) => ({ id: s, text: t.sortierung[s], gewaehlt: s === sortierung, tun: () => useClips.setState({ sortierung: s }) }))}
            />
            <div className="clipknoepfe">
              <Symbolknopf name={t.favoriten} gedrueckt={nurFavoriten} onClick={() => useClips.setState({ nurFavoriten: !nurFavoriten })}>
                <Star />
              </Symbolknopf>
              <Symbolknopf name={t.ordner} onClick={ordnerOeffnen}>
                <FolderOpen />
              </Symbolknopf>
              <Symbolknopf name={t.einstellungen} onClick={einstellungenOeffnen}>
                <Settings />
              </Symbolknopf>
            </div>
          </>
        )}
      </header>
      {ohne ? (
        <Einschalten
          titel={t.einTitel}
          text={t.einText}
          punkte={[
            { symbol: Keyboard, titel: t.einTaste(taste(e.hotkey_save ?? "F8")), text: t.einTasteText },
            { symbol: AppWindow, titel: t.einNur, text: t.einNurText, wichtig: true },
            { symbol: HardDrive, titel: t.einPlatz, text: t.einPlatzText },
          ]}
          knopf={t.einschalten}
          danach={t.einSpaeter}
          schalten={() => clipEinstellen({ enabled: true })}
        />
      ) : (
        <Galerie />
      )}
      <Offener />
    </div>
  );
}
