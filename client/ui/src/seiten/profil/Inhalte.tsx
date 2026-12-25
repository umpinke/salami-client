import { useVirtualizer } from "@tanstack/react-virtual";
import { ArrowDownUp, ArrowUp, Box, Boxes, ChevronDown, CirclePause, CirclePlay, Ellipsis, ExternalLink, FileBox, FolderOpen, Globe, Image, ListFilter, LoaderCircle, Plus, Power, PowerOff, RefreshCw, Sparkles, Trash2, X } from "lucide-react";
import { memo, useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { Rueckfrage } from "../../bausteine/Dialog";
import { Suche } from "../../bausteine/Feld";
import { Knopf, Symbolknopf } from "../../bausteine/Knopf";
import { Auswahl, Menue, type Menuepunkt } from "../../bausteine/Menue";
import { Zustand } from "../../bausteine/Zustand";
import { useFokushalt } from "../../bausteine/fokus";
import { stelleVon, type Stelle } from "../../bausteine/ebene";
import { befehle } from "../../bruecke/befehle";
import type { InhaltArt, Profil, Profilordner } from "../../bruecke/typen";
import { useAnsicht } from "../../speicher/ansicht";
import { fehlerMelden } from "../../speicher/daten";
import { melden } from "../../speicher/meldungen";
import { gehen } from "../../speicher/seiten";
import { useT } from "../../sprache";
import { arbeiten, useArbeit, useArbeiten, useEreignis, useLaden } from "./arbeit";
import { aktualisieren, eintragschluessel, updatesSuchen, type Profilbestand } from "./bestand";
import { auswaehlen, bereich, type Eintrag, type Filter, type Reihe } from "./liste";
import { Haken, Kaputt, Kippschalter, Laedt, useZeilenmenue, Werkzeug } from "./teile";
import { Versionswahl } from "./Versionswahl";

const HOEHE = 64;
const FILTER: Filter[] = ["alle", "an", "aus", "neu", "pack", "eigene"];
const SYMBOL: Record<InhaltArt, typeof Box> = { mod: Box, ressourcenpaket: Image, shader: Sparkles, datenpaket: Boxes };
const ORDNER: Record<InhaltArt, Profilordner> = { mod: "mods", ressourcenpaket: "resourcepacks", shader: "shaderpacks", datenpaket: "spiel" };
const PLATTFORM = { modrinth: "Modrinth", curse_forge: "CurseForge" };

/** Schaltet, getrennt nach verwalteten Inhalten und selbst hineingelegten Dateien */
async function mitBeiden(p: Profil, liste: Eintrag[], inhalte: (ids: string[]) => Promise<unknown>, eigene: (kennungen: string[]) => Promise<unknown>) {
  return arbeiten(
    liste.map((e) => eintragschluessel(p.id, e.id)),
    async () => {
      const ids = liste.filter((e) => !e.eigen).map((e) => e.id);
      const kennungen = liste.filter((e) => e.eigen).map((e) => e.id);
      if (ids.length) await inhalte(ids);
      if (kennungen.length) await eigene(kennungen);
    },
  );
}
const schalten = (p: Profil, liste: Eintrag[], an: boolean) =>
  mitBeiden(p, liste, (inhalte) => befehle.inhalte_schalten({ profil: p.id, inhalte, an }), (kennungen) => befehle.eigene_schalten({ profil: p.id, kennungen, an }));
const getrennt = (liste: Eintrag[]) => ({ inhalte: liste.filter((e) => !e.eigen).map((e) => e.id), kennungen: liste.filter((e) => e.eigen).map((e) => e.id) });

/** Eingeschaltete Mods, denen ohne diese etwas fehlt. Lässt es sich nicht feststellen, wird nicht gefragt. */
const gebrauchtVon = async (p: Profil, liste: Eintrag[]): Promise<string[]> => {
  const mods = liste.filter((e) => e.an && e.art === "mod");
  return mods.length ? befehle.mods_gebraucht({ profil: p.id, ...getrennt(mods), paket: [] }).catch(() => []) : [];
};

interface ZeileProps {
  profil: Profil;
  eintrag: Eintrag;
  neu: string | null;
  gewaehlt: boolean;
  offen: boolean;
  nr: number;
  anzahl: number;
  waehlen: (e: Eintrag, maus: MouseEvent) => void;
  menue: (e: Eintrag, maus: MouseEvent, anDerMaus: boolean) => void;
  versionen: (e: Eintrag) => void;
  aktualisieren: (e: Eintrag) => void;
  schalten: (e: Eintrag, an: boolean) => void;
  /** läuft anstelle derselben Mod aus dem Salami-Paket */
  stattPaket: boolean;
}

function Bild({ eintrag: e }: { eintrag: Eintrag }) {
  const Symbol = e.eigen ? FileBox : SYMBOL[e.art];
  const [kaputt, setKaputt] = useState(false);
  return <span className="kachel">{e.bild && !kaputt ? <img src={e.bild} alt="" loading="lazy" draggable={false} onError={() => setKaputt(true)} /> : <Symbol aria-hidden />}</span>;
}

const Zeile = memo(function Zeile({ profil, eintrag: e, neu, gewaehlt, offen, nr, anzahl, waehlen, menue, versionen, aktualisieren, schalten, stattPaket }: ZeileProps) {
  const t = useT().profilSeite.inhalte;
  const arbeit = useArbeit(eintragschluessel(profil.id, e.id));
  const { plattform } = e;
  return (
    <li
      className="izeile"
      data-aus={!e.an || undefined}
      data-gewaehlt={gewaehlt || undefined}
      data-offen={offen || undefined}
      aria-busy={arbeit !== undefined}
      aria-setsize={anzahl}
      aria-posinset={nr}
      onContextMenu={(m) => menue(e, m, true)}
    >
      <Haken name={t.auswaehlen(e.name)} an={gewaehlt} aendern={(m) => waehlen(e, m)} />
      <Bild key={e.bild} eintrag={e} />
      <div className="izeile-name">
        {plattform && e.projekt ? (
          <button type="button" data-name title={e.name} onClick={() => gehen({ seite: "mods", projekt: { quelle: plattform, id: e.projekt ?? "" }, zielprofil: profil.id })}>
            {e.name}
          </button>
        ) : (
          <b title={e.name}>{e.name}</b>
        )}
        <small>
          {plattform ? PLATTFORM[plattform] : e.eigen ? t.eigeneDatei : t.andereQuelle}
          {e.ausPack && <span>{t.ausPack}</span>}
          {stattPaket && <span>{t.stattPaket}</span>}
          {e.pausiert && (
            <span className="izeile-pause">
              <CirclePause aria-hidden />
              {t.pausiert}
            </span>
          )}
        </small>
      </div>
      <div className="izeile-version">
        {plattform ? (
          <button type="button" className="versionsknopf" aria-label={t.versionWaehlenName(e.name)} disabled={arbeit !== undefined} onClick={() => versionen(e)}>
            <span>{e.version ?? t.versionUnbekannt}</span>
            {neu && neu !== e.version && <em>{neu}</em>}
            <ChevronDown aria-hidden />
          </button>
        ) : (
          <span>{e.version ?? ""}</span>
        )}
        <small title={e.datei}>{e.datei}</small>
      </div>
      <div className="izeile-knoepfe">
        {neu && (
          <Symbolknopf name={t.aktualisierenName(e.name, neu)} className="izeile-neu" disabled={arbeit !== undefined} onClick={() => aktualisieren(e)}>
            <ArrowUp />
          </Symbolknopf>
        )}
        <span className="izeile-schalter">
          <Kippschalter name={t.schaltenName(e.name)} an={e.an} arbeitet={arbeit !== undefined} aendern={(an) => schalten(e, an)} />
          {arbeit && <LoaderCircle className="dreht" aria-hidden />}
        </span>
        <Symbolknopf name={t.mehrName(e.name)} aria-haspopup="menu" aria-expanded={offen} disabled={arbeit !== undefined} onClick={(m) => menue(e, m, false)}>
          <Ellipsis />
        </Symbolknopf>
      </div>
    </li>
  );
});

function Hinzufuegen({ profil, art, haupt }: { profil: Profil; art: InhaltArt; haupt?: boolean }) {
  const t = useT().profilSeite.inhalte;
  const [an, setAn] = useState<Stelle | null>(null);
  const dateien = async () => {
    try {
      const gewaehlt = await befehle.datei_waehlen({ zweck: "inhalt" });
      if (gewaehlt.length) await uebernehmen(profil, gewaehlt.map((d) => d.datei), t.hinzugefuegt);
    } catch (f) {
      fehlerMelden(f);
    }
  };
  const punkte: Menuepunkt[] = [
    { id: "netz", text: t.ausDemNetz, symbol: <Globe />, tun: () => gehen({ seite: "profil", profil: profil.id, reiter: "durchsuchen", art }) },
    { id: "datei", text: t.vomRechner, symbol: <FolderOpen />, tun: () => void dateien() },
  ];
  return (
    <>
      <Knopf stufe={haupt ? "haupt" : "feld"} symbol={<Plus aria-hidden />} aria-haspopup="menu" aria-expanded={an !== null} onClick={(e) => setAn(an ? null : stelleVon(e.currentTarget))}>
        {t.hinzufuegen}
      </Knopf>
      {an && <Menue name={t.hinzufuegen} an={an} seite={haupt ? "links" : "rechts"} punkte={punkte} zu={() => setAn(null)} />}
    </>
  );
}

async function uebernehmen(p: Profil, dateien: string[], text: (n: number) => string) {
  await arbeiten([`${p.id}/ablage`], async (vorgang) => {
    const raus = await befehle.dateien_uebernehmen({ profil: p.id, dateien, vorgang });
    for (const d of raus) if (d.fehler) fehlerMelden(d.fehler);
    const gut = raus.filter((d) => !d.fehler).length;
    if (gut) melden("gut", text(gut));
  });
}

export function Inhalte({ profil, art, bestand }: { profil: Profil; art: InhaltArt; bestand: Profilbestand }) {
  const t = useT();
  const i = t.profilSeite.inhalte;
  const sprache = useAnsicht((s) => s.sprache);
  const { liste: alle, fehler, updates, sucht, gesucht, nochmal, kaputt } = bestand;
  const [suche, setSuche] = useState("");
  const gesuchtText = useDeferredValue(suche);
  const [filter, setFilter] = useState<Filter>("alle");
  const [reihe, setReihe] = useState<Reihe>("name");
  const [gewaehlt, setGewaehlt] = useState<ReadonlySet<string>>(new Set());
  const [version, setVersion] = useState<Eintrag | null>(null);
  const [weg, setWeg] = useState<Eintrag[] | null>(null);
  const letzter = useRef<string | null>(null);
  const roller = useRef<HTMLDivElement>(null);
  const menue = useZeilenmenue<Eintrag>();
  const [frage, setFrage] = useState<{ liste: Eintrag[]; namen: string[] } | null>(null);
  const ersetzt = useLaden(`${profil.id}/${art}/${profil.client_pack}/${profil.disabled_pack_mods.length}`, async () => (art === "mod" ? befehle.paket_ersetzt({ profil: profil.id }) : []));
  useEreignis("inhalte_geaendert", (e) => {
    if (e.profil === profil.id) void ersetzt.neu();
  });
  const stattPaket = useMemo(() => new Set(ersetzt.daten?.map(({ eintrag: m }) => (m.ort === "eigene" ? m.kennung : m.id))), [ersetzt.daten]);
  useFokushalt(roller);
  const alleLaeuft = useArbeiten((s) => Object.keys(s).some((k) => k.startsWith(`${profil.id}/inhalt/`)));

  const hier = useMemo(() => alle?.filter((e) => e.art === art), [alle, art]);
  const zeilen = useMemo(() => auswaehlen(hier ?? [], { suche: gesuchtText, filter, reihe }, updates, sprache), [hier, gesuchtText, filter, reihe, updates, sprache]);
  // Gemerkt, denn beim Rollen zeichnet sich diese Liste dauernd neu.
  const filterzahlen = useMemo(() => FILTER.map((f) => ({ f, n: auswaehlen(hier ?? [], { suche: "", filter: f, reihe: "name" }, updates, sprache).length })), [hier, updates, sprache]);
  const mitUpdate = useMemo(() => (hier ?? []).filter((e) => e.id in updates && !e.pausiert), [hier, updates]);
  // Gelöschtes oder Weggefiltertes ist nicht mehr gewählt.
  const auswahl = useMemo(() => zeilen.filter((e) => gewaehlt.has(e.id)), [zeilen, gewaehlt]);

  const hatWas = (hier?.length ?? 0) > 0;
  useEffect(() => {
    if (hatWas && !gesucht) void updatesSuchen(profil, true);
  }, [hatWas, gesucht, profil]);

  const rechner = useVirtualizer({
    count: zeilen.length,
    getScrollElement: () => roller.current,
    estimateSize: () => HOEHE,
    getItemKey: (n) => zeilen[n]?.id ?? n,
    overscan: 8,
  });
  useLayoutEffect(() => {
    roller.current?.scrollTo({ top: 0 });
  }, [gesuchtText, filter, reihe]);

  const reihenfolge = useRef<string[]>([]);
  useEffect(() => {
    reihenfolge.current = zeilen.map((e) => e.id);
  }, [zeilen]);
  const waehlen = useCallback((e: Eintrag, maus: MouseEvent) => {
    const ids = maus.shiftKey ? bereich(reihenfolge.current, letzter.current, e.id) : [e.id];
    letzter.current = e.id;
    setGewaehlt((alt) => {
      const neu = new Set(alt);
      const an = maus.shiftKey || !alt.has(e.id);
      for (const id of ids) {
        if (an) neu.add(id);
        else neu.delete(id);
      }
      return neu;
    });
  }, []);
  const menueRef = useRef(menue);
  useEffect(() => {
    menueRef.current = menue;
  });
  const zeigen = useCallback((e: Eintrag, maus: MouseEvent, anDerMaus: boolean) => (anDerMaus ? menueRef.current.anDerMaus(e, maus) : menueRef.current.amKnopf(e, maus)), []);
  const einesAktualisieren = useCallback((e: Eintrag) => void aktualisieren(profil, [e.id], () => melden("gut", i.aktualisiertEins(e.name))), [profil, i]);

  const ausschalten = useCallback(
    async (liste: Eintrag[]) => {
      const namen = await gebrauchtVon(profil, liste);
      if (namen.length) setFrage({ liste, namen });
      else void schalten(profil, liste, false);
    },
    [profil],
  );
  const einesSchalten = useCallback((e: Eintrag, an: boolean) => void (an ? schalten(profil, [e], true) : ausschalten([e])), [profil, ausschalten]);

  const taste = (e: KeyboardEvent) => {
    if (e.key === "Escape" && auswahl.length) {
      e.preventDefault();
      setGewaehlt(new Set());
    }
    if (e.key === "a" && (e.ctrlKey || e.metaKey) && !(e.target instanceof HTMLInputElement)) {
      e.preventDefault();
      setGewaehlt(new Set(zeilen.map((z) => z.id)));
    }
  };

  const punkte = (e: Eintrag): Menuepunkt[] => {
    const neu = updates[e.id];
    const { plattform, projekt } = e;
    return [
      ...(neu ? [{ id: "neu", text: i.aktualisieren, zusatz: neu.version.nummer.slice(0, 16), symbol: <ArrowUp />, tun: () => einesAktualisieren(e) }] : []),
      ...(plattform && projekt
        ? [
            { id: "version", text: i.versionWaehlen, symbol: <ListFilter />, tun: () => setVersion(e) },
            {
              id: "pause",
              text: e.pausiert ? i.weiter : i.pausieren,
              symbol: e.pausiert ? <CirclePlay /> : <CirclePause />,
              tun: () =>
                void arbeiten([eintragschluessel(profil.id, e.id)], () => befehle.inhalte_aktualisieren_erlauben({ profil: profil.id, inhalte: [e.id], erlaubt: e.pausiert })),
            },
            { id: "seite", text: i.ansehen, symbol: <ExternalLink />, abgesetzt: true, tun: () => gehen({ seite: "mods", projekt: { quelle: plattform, id: projekt }, zielprofil: profil.id }) },
          ]
        : []),
      { id: "ordner", text: t.profile.ordner, symbol: <FolderOpen />, tun: () => void befehle.profil_ordner_oeffnen({ profil: profil.id, ordner: ORDNER[e.art] }).catch(fehlerMelden) },
      { id: "loeschen", text: t.profile.loeschen, symbol: <Trash2 />, abgesetzt: true, gefahr: true, tun: () => setWeg([e]) },
    ];
  };

  if (fehler) return <Kaputt titel={i.fehlerTitel} fehler={fehler} nochmal={nochmal} />;
  if (!hier) return <Laedt titel={i.laedt} />;
  if (!hatWas) {
    return (
      <>
        <Zustand titel={i.leerTitel[art]} text={art === "mod" && profil.loader === "vanilla" ? i.leerVanilla : i.leerText[art]} knoepfe={<Hinzufuegen profil={profil} art={art} haupt />} />
      </>
    );
  }

  const reihen: Record<Reihe, string> = { name: i.reiheName, neu: i.reiheNeu, an: i.reiheAn };
  const filterliste = filterzahlen.filter(({ f, n }) => n > 0 || f === "alle" || f === filter);
  const anzahl = auswahl.length;
  const wahlUpdates = auswahl.filter((e) => e.id in updates);

  return (
    <div className="pliste" onKeyDown={taste}>
      {anzahl > 0 ? (
        <div className="werkzeug pwerkzeug wahlleiste" role="toolbar" aria-label={i.auswahl}>
          <Haken name={i.alleWaehlen} an={anzahl === zeilen.length ? true : "teils"} aendern={() => setGewaehlt(anzahl === zeilen.length ? new Set() : new Set(zeilen.map((e) => e.id)))} />
          <b role="status">{i.gewaehlt(anzahl)}</b>
          <div className="wahlleiste-knoepfe">
            <Knopf symbol={<Power aria-hidden />} disabled={alleLaeuft || auswahl.every((e) => e.an)} onClick={() => void schalten(profil, auswahl.filter((e) => !e.an), true)}>
              {i.einschalten}
            </Knopf>
            <Knopf symbol={<PowerOff aria-hidden />} disabled={alleLaeuft || auswahl.every((e) => !e.an)} onClick={() => void ausschalten(auswahl.filter((e) => e.an))}>
              {i.ausschalten}
            </Knopf>
            <Knopf
              symbol={<ArrowUp aria-hidden />}
              disabled={alleLaeuft || !wahlUpdates.length}
              onClick={() =>
                void aktualisieren(
                  profil,
                  wahlUpdates.map((e) => e.id),
                  (neu) => melden("gut", i.aktualisiert(neu.length)),
                )
              }
            >
              {i.aktualisieren}
            </Knopf>
            <Knopf stufe="gefahr" symbol={<Trash2 aria-hidden />} disabled={alleLaeuft} onClick={() => setWeg(auswahl)}>
              {t.profile.loeschen}
            </Knopf>
          </div>
          <Symbolknopf name={i.auswahlWeg} onClick={() => setGewaehlt(new Set())}>
            <X />
          </Symbolknopf>
        </div>
      ) : (
        <Werkzeug>
          <Suche name={i.suchen[art]} wert={suche} aendern={setSuche} />
          <Auswahl
            name={t.profile.sortieren}
            text={reihen[reihe]}
            symbol={<ArrowDownUp aria-hidden />}
            punkte={(Object.keys(reihen) as Reihe[]).map((r) => ({ id: r, text: reihen[r], gewaehlt: r === reihe, tun: () => setReihe(r) }))}
          />
          <Auswahl
            name={i.filter}
            text={i.filterliste[filter]}
            symbol={<ListFilter aria-hidden />}
            punkte={filterliste.map(({ f, n }) => ({ id: f, text: i.filterliste[f], zusatz: String(n), gewaehlt: f === filter, tun: () => setFilter(f) }))}
          />
          <div className="werkzeug-ende">
            {mitUpdate.length > 0 && !sucht ? (
              <Knopf
                className="alle-neu"
                symbol={<ArrowUp aria-hidden />}
                laedt={alleLaeuft}
                onClick={() =>
                  void aktualisieren(
                    profil,
                    mitUpdate.map((e) => e.id),
                      (neu) => melden("gut", i.aktualisiert(neu.length)),
                  )
                }
              >
                {i.alleAktualisieren}
                <small>{mitUpdate.length}</small>
              </Knopf>
            ) : (
              <Symbolknopf name={sucht ? i.sucht : i.nachUpdates} disabled={sucht} onClick={() => void updatesSuchen(profil)}>
                <RefreshCw className={sucht ? "dreht" : ""} />
              </Symbolknopf>
            )}
            <Hinzufuegen profil={profil} art={art} />
          </div>
        </Werkzeug>
      )}
      <p className="nur-vorlesen" role="status">
        {i.treffer(zeilen.length)}
      </p>
      <div className="profilliste" ref={roller}>
        {zeilen.length ? (
          <ul aria-label={t.profilSeite.teile[art]} style={{ height: rechner.getTotalSize() }}>
            {rechner.getVirtualItems().map((v) => {
              const e = zeilen[v.index];
              return (
                e && (
                  <div key={v.key} role="presentation" data-erste={v.index === 0 || undefined} style={{ transform: `translateY(${v.start}px)` }}>
                    <Zeile
                      profil={profil}
                      eintrag={e}
                      neu={updates[e.id]?.version.nummer ?? null}
                      gewaehlt={gewaehlt.has(e.id)}
                      offen={menue.offen?.eintrag.id === e.id}
                      nr={v.index + 1}
                      anzahl={zeilen.length}
                      waehlen={waehlen}
                      menue={zeigen}
                      versionen={setVersion}
                      aktualisieren={einesAktualisieren}
                      schalten={einesSchalten}
                      stattPaket={stattPaket.has(e.id)}
                    />
                  </div>
                )
              );
            })}
          </ul>
        ) : (
          <Zustand
            titel={t.profile.keineTitel}
            text={i.keineText}
            knoepfe={
              <Knopf
                onClick={() => {
                  setSuche("");
                  setFilter("alle");
                }}
              >
                {t.profile.zuruecksetzen}
              </Knopf>
            }
          />
        )}
        {kaputt > 0 && zeilen.length > 0 && <p className="profilliste-kaputt">{i.kaputt(kaputt)}</p>}
      </div>
      {menue.offen && <Menue name={i.mehrName(menue.offen.eintrag.name)} an={menue.offen.an} punkte={punkte(menue.offen.eintrag)} zu={menue.zu} />}
      {version && <Versionswahl key={version.id} profil={profil} eintrag={version} zu={() => setVersion(null)} />}
      {frage && (
        <Rueckfrage
          titel={i.brauchtTitel}
          ja={i.trotzdemAus}
          bestaetigen={() => {
            setFrage(null);
            void schalten(profil, frage.liste, false);
          }}
          zu={() => setFrage(null)}
        >
          <p>{i.brauchtText(frage.liste.length, frage.liste[0]?.name ?? "")}</p>
          <Namen liste={frage.namen} />
        </Rueckfrage>
      )}
      {weg && <Entfernen profil={profil} liste={weg} zu={() => setWeg(null)} />}
    </div>
  );
}

function Namen({ liste }: { liste: string[] }) {
  const i = useT().profilSeite.inhalte;
  const kurz = liste.slice(0, 5);
  return (
    <ul className="namensliste">
      {kurz.map((n, stelle) => (
        <li key={stelle}>{n}</li>
      ))}
      {liste.length > kurz.length && <li>{i.undMehr(liste.length - kurz.length)}</li>}
    </ul>
  );
}

function Entfernen({ profil, liste, zu }: { profil: Profil; liste: Eintrag[]; zu: () => void }) {
  const t = useT();
  const i = t.profilSeite.inhalte;
  const [eins] = liste;
  const name = eins?.name ?? "";
  // Heruntergeladene Mods liegen im gemeinsamen Zwischenspeicher, alles andere kommt in den Papierkorb.
  const korb = liste.every((e) => e.eigen || e.art !== "mod");
  const [gebraucht, setGebraucht] = useState<string[]>([]);
  useEffect(() => {
    let da = true;
    void gebrauchtVon(profil, liste).then((n) => da && setGebraucht(n));
    return () => {
      da = false;
    };
  }, [profil, liste]);

  const loeschen = async () => {
    zu();
    const schluessel = liste.map((e) => eintragschluessel(profil.id, e.id));
    let zurueck = "";
    const gut = await arbeiten(schluessel, async () => (zurueck = await befehle.inhalte_loeschen({ profil: profil.id, ...getrennt(liste) })));
    if (!gut) return;
    const holen = async () => {
      if (await arbeiten(schluessel, () => befehle.inhalte_zurueckholen({ zurueck }))) melden("gut", i.wiederDa(liste.length, name));
    };
    melden("gut", i.geloescht(liste.length, name), undefined, { text: t.profile.rueckgaengig, tun: () => void holen() });
  };
  return (
    <Rueckfrage
      titel={liste.length === 1 ? i.loeschenTitel[eins?.art ?? "mod"] : i.loeschenTitelViele(liste.length, t.profilSeite.teile[eins?.art ?? "mod"])}
      ja={gebraucht.length ? i.trotzdemWeg : t.profile.loeschen}
      gefahr
      bestaetigen={() => void loeschen()}
      zu={zu}
    >
      <p>{liste.length === 1 ? (korb ? i.loeschenKorb(name) : i.loeschenEins(name)) : korb ? i.loeschenVieleKorb : i.loeschenViele}</p>
      {liste.length > 1 && <Namen liste={liste.map((e) => e.name)} />}
      {gebraucht.length > 0 && (
        <>
          <p>{i.brauchtText(liste.length, name)}</p>
          <Namen liste={gebraucht} />
        </>
      )}
    </Rueckfrage>
  );
}
