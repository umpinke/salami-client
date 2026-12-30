import { useVirtualizer } from "@tanstack/react-virtual";
import { ArrowDownUp, Ellipsis, LayoutGrid, Layers, ListFilter, Pin, Play, Plus, Rows3, Rows4, Square, X } from "lucide-react";
import { memo, useDeferredValue, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent, type RefObject } from "react";
import { Absturzhinweis } from "../ablauf/Absturzhinweis";
import { stelleVon, type Stelle } from "../bausteine/ebene";
import { Suche } from "../bausteine/Feld";
import { Knopf, Symbolknopf } from "../bausteine/Knopf";
import { Auswahl } from "../bausteine/Menue";
import { Umschalter } from "../bausteine/Schalter";
import { Zustand } from "../bausteine/Zustand";
import type { Profil } from "../bruecke/typen";
import { Scheibe } from "../scheibe/Scheibe";
import { setzen, useAnsicht, type Darstellung, type Sortierung } from "../speicher/ansicht";
import { profileLaden, useDaten, useGewaehltes, useLauf, waehlen } from "../speicher/daten";
import { ordnen } from "../speicher/liste";
import { gehen } from "../speicher/seiten";
import { abbrechen, starten, stoppen, useAblauf } from "../speicher/start";
import { useT, wann } from "../sprache";
import { erstellen as neuesProfil } from "./erstellen/einfuhr";
import { LADER, namensstufe, versionstext } from "./gemeinsam";
import { anheften, Mehrknopf, useProfilmenue } from "./profil/menue";
import { Profilbild } from "./profil/Profilbild";
import { Startknopf } from "./Startknopf";

const SCHMAL = window.matchMedia?.("(max-width: 1140px)");
const useSchmal = () =>
  useSyncExternalStore(
    (neu) => {
      SCHMAL?.addEventListener("change", neu);
      return () => SCHMAL?.removeEventListener("change", neu);
    },
    () => SCHMAL?.matches ?? false,
  );

const HOEHE = { kacheln: 216, liste: 64, kompakt: 46, version: 48 };

function oeffnen(p: Profil) {
  waehlen(p.id);
  gehen({ seite: "profil", profil: p.id });
}

function Band({ profil, menue }: { profil: Profil; menue: ReturnType<typeof useProfilmenue> }) {
  const t = useT();
  const sprache = useAnsicht((s) => s.sprache);
  const mods = useDaten((s) => s.modzahlen[profil.id]);
  return (
    <section className="profilband auf-band">
      <Scheibe />
      <div className="profilband-text">
        <h1 className="riese" data-stufe={namensstufe(profil.name)} title={profil.name}>
          {profil.name}
        </h1>
        <p>
          <span>{versionstext(profil, t)}</span>
          {mods ? <span>{t.spielen.mods(mods)}</span> : null}
          <span>{profil.last_played ? wann(profil.last_played, sprache) : t.spielen.nieGespielt}</span>
        </p>
        <div className="profilband-knoepfe">
          <Startknopf profil={profil} text={t.profile.spielen} />
          <Symbolknopf name={profil.pinned ? t.profile.loesen : t.profile.anheften} gedrueckt={profil.pinned} onClick={() => anheften(profil)}>
            <Pin />
          </Symbolknopf>
          <Mehrknopf profil={profil} menue={menue} />
          <Absturzhinweis profil={profil.id} />
        </div>
      </div>
    </section>
  );
}

interface ZeileProps {
  profil: Profil;
  nr: number;
  anzahl: number;
  gewaehlt: boolean;
  offen: boolean;
  form: Darstellung;
  mehr: (p: Profil, an: Stelle) => void;
  umschalten: (p: Profil, an: Stelle) => void;
}

const Profilzeile = memo(function Profilzeile({ profil: p, nr, anzahl, gewaehlt, offen, form, mehr, umschalten }: ZeileProps) {
  const t = useT();
  const sprache = useAnsicht((s) => s.sprache);
  const mods = useDaten((s) => s.modzahlen[p.id]);
  const vorgang = useAblauf((s) => s.vorgaenge[p.id]);
  const lauf = useLauf(p.id);
  const start = vorgang
    ? { name: t.profile.abbrechenName(p.name), symbol: <X />, tun: () => void abbrechen(p.id) }
    : lauf
      ? { name: t.profile.stoppenName(p.name), symbol: <Square />, tun: () => stoppen([lauf.id]) }
      : { name: t.profile.spielenName(p.name), symbol: <Play />, tun: () => void starten({ profil: p.id }) };
  const zeit = vorgang ? t.spielen.startet : lauf ? t.profile.laeuft : p.last_played ? wann(p.last_played, sprache) : t.zeit.nie;

  return (
    <li
      className="profilzeile"
      data-form={form}
      data-gewaehlt={gewaehlt || undefined}
      data-offen={offen || undefined}
      aria-setsize={anzahl}
      aria-posinset={nr}
      onClick={() => oeffnen(p)}
      onContextMenu={(e) => {
        e.preventDefault();
        mehr(p, { links: e.clientX, rechts: e.clientX, oben: e.clientY, unten: e.clientY });
      }}
    >
      <Profilbild profil={p} />
      <span className="profilzeile-name">
        <button type="button" data-name aria-current={gewaehlt || undefined} title={p.name}>
          {p.name}
        </button>
        {p.pinned && <Pin aria-label={t.profile.angeheftet} />}
      </span>
      <span className="profilzeile-version">
        {p.game_version} <i>{LADER[p.loader]}</i>
      </span>
      <span className="profilzeile-mods">{mods ? t.spielen.mods(mods) : ""}</span>
      <span className="profilzeile-zeit" data-laeuft={lauf ? "" : undefined}>
        {zeit}
      </span>
      <span className="profilzeile-knoepfe" onClick={(e) => e.stopPropagation()}>
        <Symbolknopf
          name={t.profile.mehrName(p.name)}
          aria-haspopup="menu"
          aria-expanded={offen}
          onClick={(e) => umschalten(p, stelleVon(e.currentTarget))}
        >
          <Ellipsis />
        </Symbolknopf>
        <Symbolknopf name={start.name} className="profilzeile-start" data-aktiv={vorgang || lauf ? "" : undefined} onClick={start.tun}>
          {start.symbol}
        </Symbolknopf>
      </span>
    </li>
  );
});

/** Breite einer Kachel samt Abstand; wie viele nebeneinander passen, bestimmt das Fenster. */
const KACHEL = 232;
function useSpalten(roller: RefObject<HTMLDivElement | null>, kacheln: boolean): number {
  const [spalten, setSpalten] = useState(1);
  useLayoutEffect(() => {
    const kasten = roller.current;
    if (!kacheln || !kasten) return;
    const messen = () => {
      const { paddingLeft, paddingRight } = getComputedStyle(kasten);
      const breite = kasten.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight) - 24;
      setSpalten(Math.max(1, Math.floor((breite + 16) / KACHEL)));
    };
    messen();
    const waechter = new ResizeObserver(messen);
    waechter.observe(kasten);
    return () => waechter.disconnect();
  }, [roller, kacheln]);
  return kacheln ? spalten : 1;
}

export default function Profile() {
  const t = useT();
  const { profile, profilfehler, kaputt } = useDaten();
  const { sprache, sortierung, versionen, gruppe, darstellung } = useAnsicht();
  const gewaehlt = useGewaehltes();
  const schmal = useSchmal();
  const [suche, setSuche] = useState("");
  const gesucht = useDeferredValue(suche);
  const menue = useProfilmenue();
  const roller = useRef<HTMLDivElement>(null);

  const ansicht = useMemo(
    () => ordnen(profile ?? [], { suche: gesucht, sortierung, versionen, gruppe }, sprache),
    [profile, gesucht, sortierung, versionen, gruppe, sprache],
  );
  const { zeilen } = ansicht;
  const kacheln = darstellung === "kacheln";
  const spalten = useSpalten(roller, kacheln);
  /** Stellen in `zeilen`, die nebeneinander stehen; eine Version steht allein. */
  const reihen = useMemo(() => {
    const raus: number[][] = [];
    zeilen.forEach((z, i) => {
      const letzte = raus.at(-1);
      if (z.art === "profil" && letzte && letzte.length < spalten && zeilen[letzte[0] ?? 0]?.art === "profil") letzte.push(i);
      else raus.push([i]);
    });
    return raus;
  }, [zeilen, spalten]);
  const liste = useVirtualizer({
    count: reihen.length,
    getScrollElement: () => roller.current,
    estimateSize: (i) => (zeilen[reihen[i]?.[0] ?? -1]?.art === "version" ? HOEHE.version : HOEHE[darstellung]),
    getItemKey: (i) => {
      const z = zeilen[reihen[i]?.[0] ?? -1];
      return z?.art === "profil" ? z.profil.id : (z?.name ?? i);
    },
    overscan: kacheln ? 2 : 8,
  });
  // Höhen gelten je Ansicht und Gliederung neu; gefiltert beginnt die Liste oben.
  useLayoutEffect(() => liste.measure(), [liste, darstellung, reihen]);
  useLayoutEffect(() => {
    roller.current?.scrollTo({ top: 0 });
  }, [gesucht, sortierung, versionen, gruppe]);

  // Beim Öffnen und nach dem Anlegen ist das gewählte Profil zu sehen, auch wenn es weit unten steht.
  const gewaehltId = gewaehlt?.id;
  const zeigen = useRef("");
  useLayoutEffect(() => {
    if (!gewaehltId || zeigen.current === gewaehltId) return;
    const stelle = zeilen.findIndex((z) => z.art === "profil" && z.profil.id === gewaehltId);
    if (stelle < 0) return;
    zeigen.current = gewaehltId;
    liste.scrollToIndex(reihen.findIndex((r) => r.includes(stelle)), { align: "auto" });
  }, [gewaehltId, zeilen, reihen, liste]);

  /** Pfeile wandern von Name zu Name, auch über den sichtbaren Teil hinaus. */
  const taste = (e: KeyboardEvent) => {
    if (!(e.target as Element).matches("[data-name]")) return;
    const zeile = (e.target as Element).closest<HTMLElement>("[data-stelle]");
    const stelle = Number(zeile?.dataset.stelle);
    const reihe = reihen.findIndex((r) => r.includes(stelle));
    const platz = reihen[reihe]?.indexOf(stelle) ?? 0;
    /** Dieselbe Spalte in der nächsten Reihe mit Profilen */
    const hochRunter = (schritt: 1 | -1) => {
      let r = reihe + schritt;
      while (zeilen[reihen[r]?.[0] ?? -1]?.art === "version") r += schritt;
      const da = reihen[r];
      return da?.[Math.min(platz, da.length - 1)] ?? -1;
    };
    const wege: Record<string, [number, 1 | -1]> = {
      ArrowDown: [hochRunter(1), 1],
      ArrowUp: [hochRunter(-1), -1],
      ...(kacheln && { ArrowRight: [stelle + 1, 1], ArrowLeft: [stelle - 1, -1] }),
      Home: [0, 1],
      End: [zeilen.length - 1, -1],
    };
    const weg = wege[e.key];
    if (!weg || e.altKey) return;
    e.preventDefault();
    let [ziel] = weg;
    while (zeilen[ziel]?.art === "version") ziel += weg[1];
    if (!zeilen[ziel]) return;
    liste.scrollToIndex(reihen.findIndex((r) => r.includes(ziel)));
    const setzenSobaldDa = (versuch = 0) => {
      const name = roller.current?.querySelector<HTMLElement>(`[data-stelle="${ziel}"] [data-name]`);
      if (name) name.focus({ preventScroll: true });
      else if (versuch < 10) requestAnimationFrame(() => setzenSobaldDa(versuch + 1));
    };
    setzenSobaldDa();
  };

  const sortiert: Record<Sortierung, string> = {
    zuletzt: t.profile.sortZuletzt,
    name: t.profile.sortName,
    erstellt: t.profile.sortErstellt,
    neueste: t.profile.sortNeueste,
    aelteste: t.profile.sortAelteste,
  };
  const { aktiveVersionen, aktiveGruppe } = ansicht;
  const gruppenliste = [
    { wert: "", text: t.profile.alleGruppen, anzahl: profile?.length ?? 0 },
    ...ansicht.gruppen.map(([wert, anzahl]) => ({ wert, text: wert, anzahl })),
  ];
  // Wenige kurze Gruppen stehen offen da; sonst reicht die Zeile nicht und sie werden ein Menü.
  const alsMenue = schmal || ansicht.gruppen.length > 3 || ansicht.gruppen.reduce((n, [g]) => n + g.length, 0) > 24;
  const versionstitel =
    aktiveVersionen.length === 0 ? t.profile.alleVersionen : aktiveVersionen.length === 1 ? (aktiveVersionen[0] ?? "") : t.profile.versionenGewaehlt(aktiveVersionen.length);
  const zuruecksetzen = () => {
    setSuche("");
    setzen({ versionen: [], gruppe: null });
  };

  if (!profile || !profile.length) {
    const erstellen = (
      <Knopf stufe="haupt" onClick={() => neuesProfil()}>
        {t.spielen.leerKnopf}
      </Knopf>
    );
    const nochmal = (
      <Knopf stufe="haupt" onClick={() => void profileLaden()}>
        {t.allgemein.nochmal}
      </Knopf>
    );
    return (
      <div className="profile">
        <section className="flachband auf-band">
          <h1>{t.profile.titel}</h1>
        </section>
        {profilfehler ? (
          <Zustand fehler titel={t.profile.fehlerTitel} text={`${profilfehler.titel} ${profilfehler.text}`} knoepfe={nochmal} />
        ) : profile ? (
          <Zustand titel={t.profile.leerTitel} text={t.profile.leerText} knoepfe={erstellen} />
        ) : (
          <Zustand laedt titel={t.profile.laedt} />
        )}
      </div>
    );
  }

  const zeile = (p: Profil, nr: number) => (
    <Profilzeile
      key={p.id}
      profil={p}
      nr={nr}
      anzahl={ansicht.treffer}
      gewaehlt={p.id === gewaehlt?.id}
      offen={menue.offen === p.id}
      form={darstellung}
      mehr={menue.zeigen}
      umschalten={menue.umschalten}
    />
  );

  return (
    <div className="profile">
      {gewaehlt && <Band profil={gewaehlt} menue={menue} />}
      <div className="werkzeug">
        <Suche name={t.profile.suchen} wert={suche} aendern={setSuche} />
        <Auswahl
          name={t.profile.sortieren}
          text={sortiert[sortierung]}
          symbol={<ArrowDownUp aria-hidden />}
          punkte={(Object.keys(sortiert) as Sortierung[]).map((s) => ({ id: s, text: sortiert[s], gewaehlt: s === sortierung, tun: () => setzen({ sortierung: s }) }))}
        />
        <Auswahl
          name={t.profile.versionen}
          text={versionstitel}
          symbol={<ListFilter aria-hidden />}
          punkte={[
            { id: "", text: t.profile.alleVersionen, gewaehlt: !aktiveVersionen.length, tun: () => setzen({ versionen: [] }) },
            ...ansicht.versionen.map(([v, n], i) => ({
              id: v,
              text: v,
              zusatz: String(n),
              abgesetzt: i === 0,
              mehrfach: true,
              gewaehlt: aktiveVersionen.includes(v),
              tun: () => setzen({ versionen: aktiveVersionen.includes(v) ? aktiveVersionen.filter((x) => x !== v) : [...aktiveVersionen, v] }),
            })),
          ]}
        />
        {ansicht.gruppen.length > 0 &&
          (alsMenue ? (
            <Auswahl
              name={t.profile.gruppen}
              text={aktiveGruppe ?? t.profile.gruppenAlle}
              symbol={<Layers aria-hidden />}
              punkte={gruppenliste.map(({ wert, text, anzahl }) => ({
                id: wert,
                text,
                zusatz: String(anzahl),
                gewaehlt: wert === (aktiveGruppe ?? ""),
                tun: () => setzen({ gruppe: wert || null }),
              }))}
            />
          ) : (
            <Umschalter name={t.profile.gruppen} wert={aktiveGruppe ?? ""} aendern={(g) => setzen({ gruppe: g || null })} liste={gruppenliste} />
          ))}
        <div className="werkzeug-ende">
          <Umschalter<Darstellung>
            name={t.profile.ansicht}
            wert={darstellung}
            aendern={(d) => setzen({ darstellung: d })}
            liste={[
              { wert: "kacheln", text: t.profile.ansichtKacheln, symbol: <LayoutGrid aria-hidden />, nurSymbol: true },
              { wert: "liste", text: t.profile.ansichtListe, symbol: <Rows3 aria-hidden />, nurSymbol: true },
              { wert: "kompakt", text: t.profile.ansichtKompakt, symbol: <Rows4 aria-hidden />, nurSymbol: true },
            ]}
          />
          <Knopf symbol={<Plus aria-hidden />} onClick={() => neuesProfil()}>
            {t.profile.erstellen}
          </Knopf>
        </div>
      </div>
      <p className="nur-vorlesen" role="status">
        {t.profile.trefferZahl(ansicht.treffer)}
      </p>
      <div className="profilliste" ref={roller} onKeyDown={taste}>
        {zeilen.length ? (
          <ul aria-label={t.profile.liste} style={{ height: liste.getTotalSize() }}>
            {liste.getVirtualItems().map((v) => {
              const reihe = reihen[v.index] ?? [];
              const erste = reihe[0] ?? -1;
              const z = zeilen[erste];
              if (!z) return null;
              const ort = { transform: `translateY(${v.start}px)` };
              if (z.art === "version")
                return (
                  <div key={v.key} role="presentation" data-stelle={erste} style={ort}>
                    <h2>{z.name}</h2>
                  </div>
                );
              if (!kacheln)
                return (
                  <div key={v.key} role="presentation" data-stelle={erste} data-erste={erste === 0 || zeilen[erste - 1]?.art === "version" || undefined} style={ort}>
                    {zeile(z.profil, z.nr)}
                  </div>
                );
              return (
                <div key={v.key} className="kachelreihe" role="presentation" style={{ ...ort, gridTemplateColumns: `repeat(${spalten}, minmax(0, 1fr))` }}>
                  {reihe.map((stelle) => {
                    const k = zeilen[stelle];
                    return (
                      k?.art === "profil" && (
                        <div key={k.profil.id} role="presentation" data-stelle={stelle}>
                          {zeile(k.profil, k.nr)}
                        </div>
                      )
                    );
                  })}
                </div>
              );
            })}
          </ul>
        ) : (
          <Zustand titel={t.profile.keineTitel} text={t.profile.keineText} knoepfe={<Knopf onClick={zuruecksetzen}>{t.profile.zuruecksetzen}</Knopf>} />
        )}
        {kaputt > 0 && zeilen.length > 0 && <p className="profilliste-kaputt">{t.profile.kaputt(kaputt)}</p>}
      </div>
      {menue.knoten}
    </div>
  );
}
