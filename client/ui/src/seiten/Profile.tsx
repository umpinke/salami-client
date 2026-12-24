import { useVirtualizer } from "@tanstack/react-virtual";
import { ArrowDownUp, Copy, Ellipsis, FolderOpen, Layers, ListFilter, Pin, PinOff, Play, Plus, Rows3, Rows4, Square, Trash2, UserRound, Wrench, X } from "lucide-react";
import { memo, useCallback, useDeferredValue, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import { stelleVon, type Stelle } from "../bausteine/ebene";
import { Suche } from "../bausteine/Feld";
import { Knopf, Symbolknopf } from "../bausteine/Knopf";
import { Auswahl, Menue, type Menuepunkt } from "../bausteine/Menue";
import { Umschalter } from "../bausteine/Schalter";
import { Zustand } from "../bausteine/Zustand";
import { befehle } from "../bruecke/befehle";
import type { Profil } from "../bruecke/typen";
import { MiniScheibe } from "../scheibe/MiniScheibe";
import { Scheibe } from "../scheibe/Scheibe";
import { setzen, useAnsicht, type Darstellung, type Sortierung } from "../speicher/ansicht";
import { fehlerMelden, profileLaden, useDaten, useGewaehltes, useLauf, waehlen } from "../speicher/daten";
import { ordnen } from "../speicher/liste";
import { abbrechen, reparieren, starten, stoppen, useAblauf } from "../speicher/start";
import { useT, wann } from "../sprache";
import { Erstellen } from "./Erstellen";
import { LADER, namensstufe, versionstext } from "./gemeinsam";
import { Duplizieren, Loeschen } from "./Profildialoge";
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

const HOEHE = { liste: 64, kompakt: 46, version: 48 };

const anheften = (p: Profil) => void befehle.profil_aendern({ profil: p.id, aenderung: { pinned: !p.pinned } }).then(profileLaden).catch(fehlerMelden);

function Band({ profil, offen, mehr }: { profil: Profil; offen: boolean; mehr: (p: Profil, an: Stelle) => void }) {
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
          <Symbolknopf name={t.profile.mehrName(profil.name)} aria-haspopup="menu" aria-expanded={offen} onClick={(e) => mehr(profil, stelleVon(e.currentTarget))}>
            <Ellipsis />
          </Symbolknopf>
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
      ? { name: t.profile.stoppenName(p.name), symbol: <Square />, tun: () => void stoppen(lauf.id) }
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
      onClick={() => waehlen(p.id)}
      onContextMenu={(e) => {
        e.preventDefault();
        mehr(p, { links: e.clientX, rechts: e.clientX, oben: e.clientY, unten: e.clientY });
      }}
    >
      <MiniScheibe saat={p.id} />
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

type Offen = { art: "erstellen" } | { art: "loeschen" | "duplizieren"; profil: Profil } | null;

export default function Profile() {
  const t = useT();
  const { profile, profilfehler, kaputt, konten } = useDaten();
  const { sprache, sortierung, versionen, gruppe, darstellung } = useAnsicht();
  const gewaehlt = useGewaehltes();
  const schmal = useSchmal();
  const [suche, setSuche] = useState("");
  const gesucht = useDeferredValue(suche);
  const [menue, setMenue] = useState<{ profil: Profil; an: Stelle } | null>(null);
  const [offen, setOffen] = useState<Offen>(null);
  const roller = useRef<HTMLDivElement>(null);

  const ansicht = useMemo(
    () => ordnen(profile ?? [], { suche: gesucht, sortierung, versionen, gruppe }, sprache),
    [profile, gesucht, sortierung, versionen, gruppe, sprache],
  );
  const { zeilen } = ansicht;
  // eslint-disable-next-line react-hooks/incompatible-library -- der Rechner lebt nur in diesem Bauteil
  const liste = useVirtualizer({
    count: zeilen.length,
    getScrollElement: () => roller.current,
    estimateSize: (i) => (zeilen[i]?.art === "version" ? HOEHE.version : HOEHE[darstellung]),
    getItemKey: (i) => {
      const z = zeilen[i];
      return z?.art === "profil" ? z.profil.id : (z?.name ?? i);
    },
    overscan: 8,
  });
  // Höhen gelten je Ansicht und Gliederung neu; gefiltert beginnt die Liste oben.
  useLayoutEffect(() => liste.measure(), [liste, darstellung, zeilen]);
  useLayoutEffect(() => {
    roller.current?.scrollTo({ top: 0 });
  }, [gesucht, sortierung, versionen, gruppe]);

  const mehr = useCallback((profil: Profil, an: Stelle) => setMenue({ profil, an }), []);
  const umschalten = useCallback((profil: Profil, an: Stelle) => setMenue((m) => (m?.profil.id === profil.id ? null : { profil, an })), []);

  /** Pfeile wandern von Name zu Name, auch über den sichtbaren Teil hinaus. */
  const taste = (e: KeyboardEvent) => {
    if (!(e.target as Element).matches("[data-name]")) return;
    const zeile = (e.target as Element).closest<HTMLElement>("[data-stelle]");
    const stelle = Number(zeile?.dataset.stelle);
    const wege: Record<string, [number, 1 | -1]> = { ArrowDown: [stelle + 1, 1], ArrowUp: [stelle - 1, -1], Home: [0, 1], End: [zeilen.length - 1, -1] };
    const weg = wege[e.key];
    if (!weg || e.altKey) return;
    e.preventDefault();
    let [ziel] = weg;
    while (zeilen[ziel]?.art === "version") ziel += weg[1];
    if (!zeilen[ziel]) return;
    liste.scrollToIndex(ziel);
    const setzenSobaldDa = (versuch = 0) => {
      const name = roller.current?.querySelector<HTMLElement>(`[data-stelle="${ziel}"] [data-name]`);
      if (name) name.focus({ preventScroll: true });
      else if (versuch < 10) requestAnimationFrame(() => setzenSobaldDa(versuch + 1));
    };
    setzenSobaldDa();
  };

  const punkte = (p: Profil): Menuepunkt[] => {
    const beschaeftigt = p.id in useAblauf.getState().vorgaenge || useDaten.getState().laeufe.some((l) => l.laeuft && l.profil === p.id);
    const andere = (konten ?? []).filter((k) => !k.aktiv);
    return [
      { id: "spielen", text: t.profile.spielen, symbol: <Play />, aus: beschaeftigt, tun: () => void starten({ profil: p.id }) },
      ...andere.map((k) => ({
        id: k.id,
        text: t.start.mitKonto(k.name),
        symbol: <UserRound />,
        aus: beschaeftigt,
        tun: () => void starten({ profil: p.id, konto: k.id }),
      })),
      { id: "anheften", text: p.pinned ? t.profile.loesen : t.profile.anheften, symbol: p.pinned ? <PinOff /> : <Pin />, abgesetzt: true, tun: () => anheften(p) },
      { id: "duplizieren", text: t.profile.duplizieren, symbol: <Copy />, tun: () => setOffen({ art: "duplizieren", profil: p }) },
      {
        id: "ordner",
        text: t.profile.ordner,
        symbol: <FolderOpen />,
        tun: () => void befehle.profil_ordner_oeffnen({ profil: p.id, ordner: "spiel" }).catch(fehlerMelden),
      },
      { id: "reparieren", text: t.profile.reparieren, symbol: <Wrench />, aus: beschaeftigt, tun: () => void reparieren(p.id, p.name) },
      {
        id: "loeschen",
        text: t.profile.loeschen,
        symbol: <Trash2 />,
        abgesetzt: true,
        gefahr: !p.is_standard_version,
        aus: p.is_standard_version || beschaeftigt,
        zusatz: p.is_standard_version ? t.profile.standardBleibt : undefined,
        tun: () => setOffen({ art: "loeschen", profil: p }),
      },
    ];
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
      <Knopf stufe="haupt" onClick={() => setOffen({ art: "erstellen" })}>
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
        {offen?.art === "erstellen" && <Erstellen zu={() => setOffen(null)} />}
      </div>
    );
  }

  return (
    <div className="profile">
      {gewaehlt && <Band profil={gewaehlt} offen={menue?.profil.id === gewaehlt.id} mehr={umschalten} />}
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
              { wert: "liste", text: t.profile.ansichtListe, symbol: <Rows3 aria-hidden />, nurSymbol: true },
              { wert: "kompakt", text: t.profile.ansichtKompakt, symbol: <Rows4 aria-hidden />, nurSymbol: true },
            ]}
          />
          <Knopf symbol={<Plus aria-hidden />} onClick={() => setOffen({ art: "erstellen" })}>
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
              const z = zeilen[v.index];
              if (!z) return null;
              return (
                <div key={v.key} role="presentation" data-stelle={v.index} data-erste={v.index === 0 || zeilen[v.index - 1]?.art === "version" || undefined} style={{ transform: `translateY(${v.start}px)` }}>
                  {z.art === "version" ? (
                    <h2>{z.name}</h2>
                  ) : (
                    <Profilzeile
                      profil={z.profil}
                      nr={z.nr}
                      anzahl={ansicht.treffer}
                      gewaehlt={z.profil.id === gewaehlt?.id}
                      offen={menue?.profil.id === z.profil.id}
                      form={darstellung}
                      mehr={mehr}
                      umschalten={umschalten}
                    />
                  )}
                </div>
              );
            })}
          </ul>
        ) : (
          <Zustand titel={t.profile.keineTitel} text={t.profile.keineText} knoepfe={<Knopf onClick={zuruecksetzen}>{t.profile.zuruecksetzen}</Knopf>} />
        )}
        {kaputt > 0 && zeilen.length > 0 && <p className="profilliste-kaputt">{t.profile.kaputt(kaputt)}</p>}
      </div>
      {menue && <Menue name={t.profile.mehrName(menue.profil.name)} an={menue.an} punkte={punkte(menue.profil)} zu={() => setMenue(null)} />}
      {offen?.art === "erstellen" && <Erstellen zu={() => setOffen(null)} />}
      {offen?.art === "loeschen" && <Loeschen profil={offen.profil} zu={() => setOffen(null)} />}
      {offen?.art === "duplizieren" && <Duplizieren profil={offen.profil} zu={() => setOffen(null)} />}
    </div>
  );
}
