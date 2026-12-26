import { Check, FolderSearch, LoaderCircle, RefreshCw, TriangleAlert, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Fehlerkasten } from "../../anmeldung/Anmeldestand";
import { useAbbruch } from "../../bausteine/Abbruch";
import { Dialog } from "../../bausteine/Dialog";
import { Feld, Suche } from "../../bausteine/Feld";
import { Knopf } from "../../bausteine/Knopf";
import { Auswahl } from "../../bausteine/Menue";
import { Balken, Zustand } from "../../bausteine/Zustand";
import { befehle, neuerVorgang } from "../../bruecke/befehle";
import type { Fehler, Id, Instanz, Lader, Marke, Profil, Umzugsbereich, Umzugsvorschau } from "../../bruecke/typen";
import { useAnsicht } from "../../speicher/ansicht";
import { alsFehler, fehlerMelden, profileLaden, waehlen } from "../../speicher/daten";
import { melden } from "../../speicher/meldungen";
import { gehen } from "../../speicher/seiten";
import { useT } from "../../sprache";
import { LADER } from "../gemeinsam";
import { anteilAus, useEinbau } from "../mods/einbau";
import { useMinecraftVersionen } from "../mods/gemeinsam";
import { useEreignis } from "../profil/arbeit";
import { groesse, Haken } from "../profil/teile";
import { besetzt, erstellen, umzugLaeuft } from "./einfuhr";
import { REIHE } from "./Versionswahl";

const BEREICHE: Umzugsbereich[] = ["mods", "config", "einstellungen", "welten", "pakete", "screenshots"];
const SUCHE_AB = 10;

interface Angaben {
  name: string;
  minecraft: string | null;
  lader: Lader | null;
}
/** Fehlt der Eintrag, wird noch gezählt. */
type Geprueft = { vorschau: Umzugsvorschau } | { fehler: Fehler };
type Ausgang = { profil: Profil; zugeordnet: number } | { fehler: Fehler | null };

const abbrechen = (vorgang: Id | null) => vorgang && void befehle.vorgang_abbrechen({ vorgang }).catch(() => {});
const mitVersion = (i: Instanz, v: Umzugsvorschau) => i.minecraft === null || v.warnungen.some((w) => w.art === "version_unbekannt");
const mitLader = (i: Instanz, v: Umzugsvorschau) => i.lader.art === "unbekannt" || v.warnungen.some((w) => w.art === "lader_unbekannt");
const gesperrt = (g: Geprueft | undefined) => !g || "fehler" in g || g.vorschau.warnungen.some((w) => w.art === "laeuft");

export function Launcher() {
  const t = useT();
  const u = t.erstellenSeite.umzug;
  const [schritt, setSchritt] = useState<"wahl" | "vorschau" | "lauf">("wahl");
  const [instanzen, setInstanzen] = useState<Instanz[] | null>(null);
  const [fehler, setFehler] = useState<Fehler | null>(null);
  const [gewaehlt, setGewaehlt] = useState<ReadonlySet<Marke>>(new Set());
  const [geprueft, setGeprueft] = useState<Readonly<Record<Marke, Geprueft>>>({});
  const [ohne, setOhne] = useState<ReadonlySet<Umzugsbereich>>(new Set());
  const [angaben, setAngaben] = useState<Readonly<Record<Marke, Angaben>>>({});
  const [ausgang, setAusgang] = useState<Readonly<Record<Marke, Ausgang>>>({});
  const [reihe, setReihe] = useState<Instanz[]>([]);
  const [jetzt, setJetzt] = useState<{ marke: Marke; text: string; anteil?: number } | null>(null);
  /** Der eine laufende Vorgang: suchen, zählen oder kopieren */
  const vorgang = useRef<Id | null>(null);
  const halt = useRef(false);
  const da = useRef(true);

  const suchen = useCallback(async (ordner: Marke | null) => {
    abbrechen(vorgang.current);
    const meiner = neuerVorgang();
    vorgang.current = meiner;
    setInstanzen(null);
    setFehler(null);
    try {
      const gefunden = await befehle.umzug_suchen({ ordner, vorgang: meiner });
      if (vorgang.current !== meiner) return;
      setInstanzen(gefunden);
      // Wer einen Ordner zeigt, meint meistens genau das eine Profil darin.
      setGewaehlt(new Set(ordner && gefunden.length === 1 ? gefunden.map((i) => i.instanz) : []));
    } catch (f) {
      if (vorgang.current !== meiner) return;
      const e = alsFehler(f);
      setInstanzen([]);
      if (!e.abbruch && e.code !== "keine_instanz") setFehler(e);
    }
    if (vorgang.current === meiner) vorgang.current = null;
  }, []);
  useEffect(() => {
    da.current = true;
    const uhr = setTimeout(() => void suchen(null));
    return () => {
      clearTimeout(uhr);
      da.current = false;
      halt.current = true;
      abbrechen(vorgang.current);
      vorgang.current = null;
      umzugLaeuft(false);
    };
  }, [suchen]);

  useEreignis("vorgang", ({ vorgang: v, ereignis: e }) => {
    if (v !== vorgang.current || e.art === "hinweis") return;
    setJetzt((j) => j && { ...j, text: t.spielen.schritte[e.schritt], anteil: anteilAus(e) });
  });

  const ordnerWaehlen = async () => {
    try {
      const [d] = await befehle.datei_waehlen({ zweck: "launcherordner" });
      if (d) await suchen(d.datei);
    } catch (f) {
      fehlerMelden(f);
    }
  };

  const pruefen = async (liste: Instanz[]) => {
    setSchritt("vorschau");
    const meiner = neuerVorgang();
    abbrechen(vorgang.current);
    vorgang.current = meiner;
    setGeprueft((g) => Object.fromEntries(Object.entries(g).filter(([m]) => !liste.some((i) => i.instanz === m))));
    setAngaben((a) => ({
      ...Object.fromEntries(liste.map((i) => [i.instanz, { name: i.name.slice(0, 64), minecraft: i.minecraft, lader: i.lader.art === "bekannt" ? i.lader.lader : null }])),
      ...a,
    }));
    for (const i of liste) {
      let raus: Geprueft;
      try {
        raus = { vorschau: await befehle.umzug_vorschau({ instanz: i.instanz, vorgang: meiner }) };
      } catch (f) {
        raus = { fehler: alsFehler(f) };
      }
      if (vorgang.current !== meiner) return;
      setGeprueft((g) => ({ ...g, [i.instanz]: raus }));
      // Mit dieser Angabe kann das Programm nichts anfangen; der Spieler muss selbst wählen.
      const unklar = "vorschau" in raus ? raus.vorschau.warnungen.map((w) => w.art) : [];
      const leeren = { ...(unklar.includes("version_unbekannt") && { minecraft: null }), ...(unklar.includes("lader_unbekannt") && { lader: null }) };
      if (Object.keys(leeren).length) setAngaben((a) => ({ ...a, [i.instanz]: { name: i.name, minecraft: null, lader: null, ...a[i.instanz], ...leeren } }));
    }
    vorgang.current = null;
  };

  const uebernehmen = async (liste: Instanz[]) => {
    if (besetzt(useEinbau)) return melden("hinweis", t.erstellenSeite.packung.belegt);
    halt.current = false;
    umzugLaeuft(true);
    setReihe((r) => (r.length ? r : liste));
    setSchritt("lauf");
    setAusgang((a) => Object.fromEntries(Object.entries(a).filter(([m]) => !liste.some((i) => i.instanz === m))));
    const bereiche = BEREICHE.filter((b) => !ohne.has(b));
    const neu: Profil[] = [];
    let offen = 0;
    let unerreichbar = false;
    for (const i of liste) {
      const a = angaben[i.instanz];
      let raus: Ausgang = { fehler: null };
      if (!halt.current && a) {
        const meiner = neuerVorgang();
        vorgang.current = meiner;
        setJetzt({ marke: i.instanz, text: t.spielen.schritte.kopieren });
        try {
          const fertig = await befehle.umzug_importieren({ instanz: i.instanz, auswahl: { bereiche, name: a.name.trim() || null, minecraft: a.minecraft, lader: a.lader }, vorgang: meiner });
          raus = { profil: fertig.profil, zugeordnet: fertig.zugeordnet };
          neu.push(fertig.profil);
          unerreichbar ||= fertig.unerreichbar.length > 0;
        } catch (f) {
          const e = alsFehler(f);
          raus = { fehler: e.abbruch ? null : e };
          if (e.abbruch) halt.current = true;
        }
      }
      if ("fehler" in raus) offen++;
      setAusgang((alt) => ({ ...alt, [i.instanz]: raus }));
    }
    vorgang.current = null;
    setJetzt(null);
    umzugLaeuft(false);
    if (neu.length) await profileLaden();
    const erstes = neu[0];
    if (erstes) waehlen(erstes.id);
    if (offen || !erstes || !da.current) return;
    melden(unerreichbar ? "hinweis" : "gut", u.gut(neu.length, erstes.name), unerreichbar ? u.unerreichbar : undefined, {
      text: t.erstellenSeite.ablage.zuProfilen,
      tun: () => gehen("profile"),
    });
    erstellen(null);
  };

  const wahl = instanzen?.filter((i) => gewaehlt.has(i.instanz)) ?? [];
  const beenden = () => {
    if (!jetzt) return erstellen(null);
    halt.current = true;
    abbrechen(vorgang.current);
  };
  const [zu, abbruchfrage] = useAbbruch(jetzt !== null, beenden, u.abbruchText);

  if (schritt === "lauf") {
    const fehlt = reihe.filter((i) => {
      const a = ausgang[i.instanz];
      return !a || "fehler" in a;
    });
    const stelle = jetzt ? reihe.findIndex((i) => i.instanz === jetzt.marke) + 1 : reihe.length;
    return (
      <Dialog
        titel={jetzt ? u.laeuftTitel : u.ergebnis}
        zu={zu}
        fuss={
          jetzt ? (
            <Knopf onClick={zu}>{t.allgemein.abbrechen}</Knopf>
          ) : (
            <>
              {fehlt.length > 0 && <Knopf onClick={() => void uebernehmen(fehlt)}>{u.nochmal}</Knopf>}
              <Knopf stufe="haupt" data-fokus onClick={zu}>
                {t.allgemein.schliessen}
              </Knopf>
            </>
          )
        }
      >
        <div className="umzug">
          {abbruchfrage}
          {jetzt ? (
            <div className="packstand" role="status">
              <span>
                {jetzt.text}
                <small>{u.stand(stelle, reihe.length)}</small>
              </span>
              <Balken name={u.laeuftTitel} anteil={jetzt.anteil} />
            </div>
          ) : (
            <p role="status">{u.ergebnisText(reihe.length - fehlt.length, reihe.length)}</p>
          )}
          <ul className="umzugsreihe">
            {reihe.map((i) => {
              const a = ausgang[i.instanz];
              const aktiv = jetzt?.marke === i.instanz;
              return (
                <li key={i.instanz} data-aktiv={aktiv || undefined}>
                  {aktiv ? <LoaderCircle className="dreht" aria-hidden /> : a ? "profil" in a ? <Check className="gut" aria-hidden /> : <X aria-hidden /> : <i />}
                  <b>{angaben[i.instanz]?.name || i.name}</b>
                  <small>{aktiv ? "" : !a ? u.wartet : "profil" in a ? (a.zugeordnet ? u.erkannt(a.zugeordnet) : u.fertig) : u.abgebrochen}</small>
                  {a && "fehler" in a && a.fehler && <p>{`${a.fehler.titel} ${a.fehler.text}`.trim()}</p>}
                </li>
              );
            })}
          </ul>
        </div>
      </Dialog>
    );
  }

  if (schritt === "vorschau") {
    const fertig = wahl.filter((i) => geprueft[i.instanz]).length;
    const nehmbar = wahl.filter((i) => !gesperrt(geprueft[i.instanz]));
    const unfertig = nehmbar.find((i) => {
      const a = angaben[i.instanz];
      return !a?.name.trim() || !a.minecraft || !a.lader;
    });
    return (
      <Dialog
        titel={u.vorschau}
        zu={zu}
        fuss={
          <>
            <Knopf stufe="still" className="links" onClick={() => setSchritt("wahl")}>
              {t.erstellenSeite.zurueck}
            </Knopf>
            <Knopf onClick={zu}>{t.allgemein.abbrechen}</Knopf>
            <Knopf stufe="haupt" laedt={fertig < wahl.length} disabled={!nehmbar.length || unfertig !== undefined || ohne.size === BEREICHE.length} onClick={() => void uebernehmen(nehmbar)}>
              {u.los(nehmbar.length || wahl.length)}
            </Knopf>
          </>
        }
      >
        <div className="umzug">
          <p>{u.original}</p>
          <Bereichswahl wahl={wahl} geprueft={geprueft} ohne={ohne} aendern={setOhne} />
          {(fertig < wahl.length || unfertig) && (
            <p className="leise" role="status">
              {fertig < wahl.length ? u.prueft(fertig + 1, wahl.length) : unfertig && u.fehltNoch(unfertig.name)}
            </p>
          )}
          <ul className="umzugskarten">
            {wahl.map((i) => (
              <Karte
                key={i.instanz}
                instanz={i}
                geprueft={geprueft[i.instanz]}
                angaben={angaben[i.instanz]}
                aendern={(teil) => setAngaben((a) => ({ ...a, [i.instanz]: { ...(a[i.instanz] ?? { name: i.name, minecraft: null, lader: null }), ...teil } }))}
                // Was noch nicht gezählt ist, muss mit in die neue Runde.
                nochmal={() => void pruefen(wahl.filter((x) => x === i || !geprueft[x.instanz]))}
              />
            ))}
          </ul>
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog
      titel={u.titel}
      zu={zu}
      fuss={
        <>
          <Knopf stufe="still" className="links" onClick={() => erstellen("wege")}>
            {t.erstellenSeite.zurueck}
          </Knopf>
          {fehler && <Knopf onClick={() => void suchen(null)}>{t.allgemein.nochmal}</Knopf>}
          <Knopf stufe={instanzen?.length === 0 ? "haupt" : "feld"} symbol={<FolderSearch aria-hidden />} onClick={() => void ordnerWaehlen()}>
            {u.ordner}
          </Knopf>
          {instanzen?.length !== 0 && (
            <Knopf stufe="haupt" disabled={!wahl.length} onClick={() => void pruefen(wahl)}>
              {u.weiter(wahl.length)}
            </Knopf>
          )}
        </>
      }
    >
      <div className="umzug">
        {fehler ? (
          <Fehlerkasten fehler={fehler} />
        ) : !instanzen ? (
          <Zustand laedt titel={u.sucht} />
        ) : !instanzen.length ? (
          <Zustand titel={u.leerTitel} text={u.leerText} />
        ) : (
          <Instanzwahl liste={instanzen} gewaehlt={gewaehlt} aendern={setGewaehlt} />
        )}
      </div>
    </Dialog>
  );
}

function Instanzwahl({ liste, gewaehlt, aendern }: { liste: Instanz[]; gewaehlt: ReadonlySet<Marke>; aendern: (neu: ReadonlySet<Marke>) => void }) {
  const u = useT().erstellenSeite.umzug;
  const [suche, setSuche] = useState("");
  const wort = suche.trim().toLowerCase();
  const treffer = liste.filter((i) => i.name.toLowerCase().includes(wort));
  const launcher = [...new Set(treffer.map((i) => i.launcher))];
  const um = (marken: Marke[], an: boolean) => aendern(new Set(an ? [...gewaehlt, ...marken] : [...gewaehlt].filter((m) => !marken.includes(m))));
  return (
    <>
      <p>{u.original}</p>
      {liste.length >= SUCHE_AB && <Suche name={u.suchen} wert={suche} aendern={setSuche} />}
      {!treffer.length && <p className="leise">{u.keine}</p>}
      {launcher.map((l) => {
        const hier = treffer.filter((i) => i.launcher === l);
        const an = hier.filter((i) => gewaehlt.has(i.instanz)).length;
        const alle = an === hier.length;
        return (
          <section key={l} className="umzugswahl" aria-label={u.launcher[l]}>
            <h3>
              {hier.length > 1 && <Haken name={u.alle(u.launcher[l])} an={alle ? true : an ? "teils" : false} aendern={() => um(hier.map((i) => i.instanz), !alle)} />}
              {u.launcher[l]}
              <small>{hier.length}</small>
            </h3>
            <ul>
              {hier.map((i) => {
                const drin = gewaehlt.has(i.instanz);
                return (
                  <li key={i.instanz} data-gewaehlt={drin || undefined} title={i.ordner} onClick={() => um([i.instanz], !drin)}>
                    <Haken name={i.name} an={drin} aendern={() => um([i.instanz], !drin)} />
                    <b>{i.name}</b>
                    <small>{fassung(i, u.ohneVersion)}</small>
                    {i.kaputt && <em>{u.beschaedigt}</em>}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </>
  );
}

const fassung = (i: Instanz, ohne: string) => [i.minecraft ?? ohne, i.lader.art === "bekannt" ? LADER[i.lader.lader] : i.lader.name].filter(Boolean).join(" ");

interface BereichswahlProps {
  wahl: Instanz[];
  geprueft: Readonly<Record<Marke, Geprueft>>;
  ohne: ReadonlySet<Umzugsbereich>;
  aendern: (neu: ReadonlySet<Umzugsbereich>) => void;
}

/** Gilt für alle gewählten Profile zusammen */
function Bereichswahl({ wahl, geprueft, ohne, aendern }: BereichswahlProps) {
  const u = useT().erstellenSeite.umzug;
  const sprache = useAnsicht((s) => s.sprache);
  const alle = wahl.flatMap((i) => {
    const g = geprueft[i.instanz];
    return g && "vorschau" in g ? g.vorschau.bereiche : [];
  });
  return (
    <fieldset className="umzugsbereiche">
      <legend className="feld-name">{u.was}</legend>
      <ul>
        {BEREICHE.map((b) => {
          const hier = alle.filter((x) => x.bereich === b);
          const dateien = hier.reduce((s, x) => s + x.dateien, 0);
          const an = !ohne.has(b);
          const um = () => aendern(new Set(an ? [...ohne, b] : [...ohne].filter((x) => x !== b)));
          return (
            <li key={b} onClick={um}>
              <Haken name={u.bereiche[b]} an={an} aendern={um} />
              <b>{u.bereiche[b]}</b>
              <small>{!alle.length ? "" : dateien ? `${u.dateien(dateien)}, ${groesse(hier.reduce((s, x) => s + x.bytes, 0), sprache)}` : u.nichtDa}</small>
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}

interface KarteProps {
  instanz: Instanz;
  geprueft?: Geprueft;
  angaben?: Angaben;
  aendern: (teil: Partial<Angaben>) => void;
  nochmal: () => void;
}

function Karte({ instanz: i, geprueft, angaben, aendern, nochmal }: KarteProps) {
  const t = useT();
  const u = t.erstellenSeite.umzug;
  const versionen = useMinecraftVersionen();
  if (!angaben) return null;
  const v = geprueft && "vorschau" in geprueft ? geprueft.vorschau : null;
  const zu = geprueft !== undefined && gesperrt(geprueft);
  return (
    <li data-gesperrt={zu || undefined}>
      <Feld name={u.name} wert={angaben.name} aendern={(name) => aendern({ name })} maxLength={64} fehler={angaben.name.trim() ? undefined : t.profile.nameFehlt} />
      <small className="umzugsherkunft">
        {u.launcher[i.launcher]} · {fassung(i, u.ohneVersion)}
      </small>
      {v && !zu && (mitVersion(i, v) || mitLader(i, v)) && (
        <div className="umzugsangaben">
          {mitVersion(i, v) && (
            <div className="feld">
              <span className="feld-name">{u.version}</span>
              <Auswahl breit name={u.version} text={angaben.minecraft ?? u.versionWaehlen} punkte={versionen.map((x) => ({ id: x, text: x, gewaehlt: x === angaben.minecraft, tun: () => aendern({ minecraft: x }) }))} />
            </div>
          )}
          {mitLader(i, v) && (
            <div className="feld">
              <span className="feld-name">{u.lader}</span>
              <Auswahl breit name={u.lader} text={angaben.lader ? LADER[angaben.lader] : u.laderWaehlen} punkte={REIHE.map((l) => ({ id: l, text: LADER[l], gewaehlt: l === angaben.lader, tun: () => aendern({ lader: l }) }))} />
            </div>
          )}
        </div>
      )}
      {v?.warnungen.map((w) => (
        <p key={w.art + w.text} className="umzugswarnung">
          <TriangleAlert aria-hidden />
          {w.text}
        </p>
      ))}
      {geprueft && "fehler" in geprueft && <Fehlerkasten fehler={geprueft.fehler} />}
      {zu && (
        <Knopf symbol={<RefreshCw aria-hidden />} onClick={nochmal}>
          {u.nochmalPruefen}
        </Knopf>
      )}
      {v && v.ausgelassen.length > 0 && (
        <details>
          <summary>{u.ausgelassen(v.ausgelassen.length)}</summary>
          <ul>
            {v.ausgelassen.slice(0, 100).map((x) => (
              <li key={x.pfad}>
                {x.pfad} <small>{u.grund[x.grund]}</small>
              </li>
            ))}
          </ul>
        </details>
      )}
    </li>
  );
}
