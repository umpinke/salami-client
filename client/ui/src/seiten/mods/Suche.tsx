import { useVirtualizer } from "@tanstack/react-virtual";
import { ArrowDownUp, SlidersHorizontal, X } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, type KeyboardEvent } from "react";
import { useStore } from "zustand";
import { Suche as Suchfeld } from "../../bausteine/Feld";
import { Knopf } from "../../bausteine/Knopf";
import { Auswahl } from "../../bausteine/Menue";
import { Umschalter } from "../../bausteine/Schalter";
import { Zustand } from "../../bausteine/Zustand";
import type { Bereich, Fehler, Kategorie, Plattform } from "../../bruecke/typen";
import { useDaten } from "../../speicher/daten";
import { useT } from "../../sprache";
import { LADER } from "../gemeinsam";
import { andere } from "./einbau";
import { Einbaudialoge } from "./Einbaudialoge";
import { Einbauleiste } from "./Einbauleiste";
import { Filter, useKategorien } from "./Filter";
import { ARTEN, kategoriename, PLATTFORM, useOnline } from "./gemeinsam";
import { Merkliste } from "./Merkliste";
import { Textreiter } from "./Textreiter";
import { OHNE_FILTER, SORTIERUNGEN, sucherFuer, type Sucher, type Suchstand } from "./suchstand";
import { Treffer } from "./Treffer";

export interface SucheProps {
  /** Gesetzt: auf Version und Loader dieses Profils begrenzt, installiert direkt dorthin */
  profil?: string;
  art?: Bereich;
}

const HOEHE = 94;
/** So viele Zeilen vor dem Ende wird nachgeladen. */
const VORAUS = 12;

function Platzhalter() {
  const t = useT().modsSeite;
  return (
    <div className="modwarten" role="status" aria-label={t.sucht}>
      {Array.from({ length: 7 }, (_, i) => (
        <div key={i} className="modwarten-zeile" aria-hidden>
          <i />
          <span>
            <i style={{ width: `${22 + ((i * 7) % 16)}%` }} />
            <i style={{ width: `${54 + ((i * 11) % 30)}%` }} />
            <i style={{ width: `${30 + ((i * 5) % 14)}%` }} />
          </span>
        </div>
      ))}
    </div>
  );
}

function Liste({ stand, sucher, profil }: { stand: Suchstand; sucher: Sucher; profil?: string }) {
  const t = useT();
  const m = t.modsSeite;
  const roller = useRef<HTMLDivElement>(null);
  const treffer = stand.treffer ?? [];
  // eslint-disable-next-line react-hooks/incompatible-library -- der Rechner lebt nur in diesem Bauteil
  const liste = useVirtualizer({
    count: treffer.length,
    getScrollElement: () => roller.current,
    estimateSize: () => HOEHE,
    initialOffset: () => sucher.stand.getState().rolle,
    overscan: 5,
  });
  useLayoutEffect(() => {
    roller.current?.scrollTo({ top: sucher.stand.getState().rolle });
  }, [sucher]);

  const zeilen = liste.getVirtualItems();
  const letzte = zeilen.at(-1)?.index ?? 0;
  const nah = letzte >= treffer.length - VORAUS;
  useEffect(() => {
    if (nah && !stand.mehrFehler) sucher.mehr();
  }, [nah, stand.mehrFehler, treffer.length, sucher]);

  const taste = (e: KeyboardEvent) => {
    if (!(e.target as Element).matches("[data-name]") || e.altKey) return;
    const stelle = Number((e.target as Element).closest<HTMLElement>("[data-stelle]")?.dataset.stelle);
    const ziel = { ArrowDown: stelle + 1, ArrowUp: stelle - 1, Home: 0, End: treffer.length - 1 }[e.key];
    if (ziel === undefined || !treffer[ziel]) return;
    e.preventDefault();
    liste.scrollToIndex(ziel);
    const setzen = (versuch = 0) => {
      const name = roller.current?.querySelector<HTMLElement>(`[data-stelle="${ziel}"] [data-name]`);
      if (name) name.focus({ preventScroll: true });
      else if (versuch < 10) requestAnimationFrame(() => setzen(versuch + 1));
    };
    setzen();
  };

  return (
    <div className="modliste" ref={roller} onKeyDown={taste} onScroll={(e) => sucher.stand.setState({ rolle: e.currentTarget.scrollTop })}>
      <ul aria-label={m.liste} style={{ height: liste.getTotalSize() }}>
        {zeilen.map((v) => {
          const info = treffer[v.index];
          return (
            info && (
              <div key={v.key} role="presentation" data-stelle={v.index} data-erste={v.index === 0 || undefined} style={{ transform: `translateY(${v.start}px)` }}>
                <Treffer info={info} art={stand.art} profil={profil} nr={v.index + 1} gesamt={stand.gesamt} />
              </div>
            )
          );
        })}
      </ul>
      {stand.mehrFehler ? (
        <p className="modliste-ende" role="alert">
          {m.mehrFehler}
          <button type="button" className="textknopf" onClick={() => sucher.mehr()}>
            {t.allgemein.nochmal}
          </button>
        </p>
      ) : (
        !stand.ende && <p className="modliste-ende">{m.mehrLaden}</p>
      )}
    </div>
  );
}

function Suchfehler({ fehler, quelle, sucher }: { fehler: Fehler; quelle: Plattform; sucher: Sucher }) {
  const t = useT();
  const m = t.modsSeite;
  const online = useOnline();
  // Kommt das Netz zurück, geht es von allein weiter.
  useEffect(() => {
    window.addEventListener("online", sucher.suchen);
    return () => window.removeEventListener("online", sucher.suchen);
  }, [sucher]);
  const zweite = andere(quelle);
  return (
    <Zustand
      fehler
      titel={online ? m.dienstFehler(PLATTFORM[quelle]) : m.offlineTitel}
      text={online ? `${fehler.titel} ${fehler.text}`.trim() : m.offlineText}
      knoepfe={
        <>
          <Knopf stufe="haupt" onClick={sucher.suchen}>
            {t.allgemein.nochmal}
          </Knopf>
          {online && <Knopf onClick={() => sucher.aendern({ quelle: zweite })}>{m.andereQuelle(PLATTFORM[zweite])}</Knopf>}
        </>
      }
    />
  );
}

/** Gewählte Filter unter dem Suchfeld, einzeln abwählbar */
function Gewaehlt({ stand, sucher, kategorien, imProfil }: { stand: Suchstand; sucher: Sucher; kategorien: Kategorie[] | "fehler" | null; imProfil: boolean }) {
  const t = useT();
  const m = t.modsSeite;
  const name = (id: string) => kategoriename((Array.isArray(kategorien) ? kategorien.find((k) => k.id === id)?.name : undefined) ?? id, t);
  const liste = [
    ...(imProfil ? [] : stand.minecraft.map((v) => ({ id: `v${v}`, text: v, weg: { minecraft: stand.minecraft.filter((x) => x !== v) } }))),
    ...(imProfil || (stand.art !== "mod" && stand.art !== "modpack") ? [] : stand.lader.map((l) => ({ id: l, text: LADER[l], weg: { lader: stand.lader.filter((x) => x !== l) } }))),
    ...stand.kategorien.map((k) => ({ id: `k${k}`, text: name(k), weg: { kategorien: stand.kategorien.filter((x) => x !== k) } })),
    ...(stand.seite && stand.quelle === "modrinth" ? [{ id: "seite", text: m[stand.seite], weg: { seite: null } }] : []),
  ];
  if (!liste.length) return null;
  return (
    <div className="modgewaehlt">
      {liste.map((f) => (
        <button key={f.id} type="button" className="modgewaehlt-punkt" aria-label={m.filterWeg(f.text)} onClick={() => sucher.aendern(f.weg)}>
          {f.text}
          <X aria-hidden />
        </button>
      ))}
      <button type="button" className="textknopf" onClick={() => sucher.aendern(OHNE_FILTER)}>
        {m.filterAlleWeg}
      </button>
    </div>
  );
}

/** Suche auf Modrinth und CurseForge. Füllt die Höhe ihres Behälters und rollt selbst. */
export function Suche({ profil: profilId, art }: SucheProps) {
  const t = useT();
  const m = t.modsSeite;
  const sucher = sucherFuer(profilId);
  const stand = useStore(sucher.stand);
  const profil = useDaten((s) => (profilId ? s.profile?.find((p) => p.id === profilId) : undefined));
  const mitCurseforge = useDaten((s) => s.programm?.curseforge ?? true);
  const ohneSchluessel = stand.quelle === "curse_forge" && !mitCurseforge;
  const kategorien = useKategorien(stand.quelle, stand.art, ohneSchluessel);

  useEffect(() => sucher.zeigen(art), [sucher, art, profil?.game_version, profil?.loader]);

  const arten = profilId ? ARTEN.filter((a) => a !== "modpack") : ARTEN;
  const mitLader = stand.art === "mod" || stand.art === "modpack";
  const aktiv = (profilId ? 0 : stand.minecraft.length + (mitLader ? stand.lader.length : 0)) + stand.kategorien.length + (stand.seite && stand.quelle === "modrinth" ? 1 : 0);
  const ohneLader = profil?.loader === "vanilla" && stand.art === "mod";
  const quelleWaehlen = useCallback((quelle: Plattform) => sucher.aendern({ quelle }), [sucher]);

  const inhalt = () => {
    if (ohneLader) {
      return (
        <Zustand titel={m.ohneLaderTitel} text={m.ohneLaderText} knoepfe={<Knopf onClick={() => sucher.aendern({ art: "ressourcenpaket" })}>{m.arten.ressourcenpaket}</Knopf>} />
      );
    }
    if (ohneSchluessel) {
      return <Zustand titel={m.ohneSchluesselTitel} text={m.ohneSchluesselText} knoepfe={<Knopf stufe="haupt" onClick={() => quelleWaehlen("modrinth")}>{m.andereQuelle(PLATTFORM.modrinth)}</Knopf>} />;
    }
    if (stand.fehler) return <Suchfehler fehler={stand.fehler} quelle={stand.quelle} sucher={sucher} />;
    if (!stand.treffer) return <Platzhalter />;
    if (!stand.treffer.length) {
      return (
        <Zustand
          titel={m.keineTitel}
          text={profil && !aktiv ? (mitLader ? m.keineProfilText(profil.game_version, LADER[profil.loader]) : m.keineText) : m.keineText}
          knoepfe={
            <>
              {aktiv > 0 && <Knopf onClick={() => sucher.aendern(OHNE_FILTER)}>{m.zuruecksetzen}</Knopf>}
              {stand.text && <Knopf onClick={() => sucher.aendern({ text: "", ...(aktiv === 0 && OHNE_FILTER) })}>{m.sucheLeeren}</Knopf>}
              {aktiv === 0 && mitCurseforge && <Knopf onClick={() => quelleWaehlen(andere(stand.quelle))}>{m.andereQuelle(PLATTFORM[andere(stand.quelle)])}</Knopf>}
            </>
          }
        />
      );
    }
    // Eine neue Suche beginnt oben, deshalb eine neue Liste.
    return <Liste key={`${stand.quelle}/${stand.art}`} stand={stand} sucher={sucher} profil={profilId} />;
  };

  return (
    <div className="modsuche" data-im-profil={profilId ? "" : undefined}>
      <div className={profilId ? "modkopf" : "modkopf flachband auf-band"}>
        {!profilId && <h1>{m.titel}</h1>}
        <form
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            sucher.suchen();
          }}
        >
          <Suchfeld name={m.suchen[stand.art]} wert={stand.text} aendern={(text) => sucher.aendern({ text })} />
        </form>
        <Auswahl
          name={m.sortieren}
          text={m.sortierungen[stand.sortierung]}
          symbol={<ArrowDownUp aria-hidden />}
          punkte={SORTIERUNGEN.map((s) => ({ id: s, text: m.sortierungen[s], gewaehlt: s === stand.sortierung, tun: () => sucher.aendern({ sortierung: s }) }))}
        />
        <Knopf
          className="modfilterknopf"
          symbol={<SlidersHorizontal aria-hidden />}
          aria-pressed={stand.filterOffen}
          aria-label={m.filterAnzahl(aktiv)}
          onClick={() => sucher.stand.setState({ filterOffen: !stand.filterOffen })}
        >
          <span>{m.filter}</span>
          {aktiv > 0 && <small>{aktiv}</small>}
        </Knopf>
        <Merkliste profil={profilId} />
      </div>
      <div className="modarten">
        <Textreiter name={m.artenName} wert={stand.art} liste={arten.map((wert) => ({ wert, text: m.arten[wert] }))} aendern={(neu) => sucher.aendern({ art: neu })} />
        <Umschalter name={m.quelle} wert={stand.quelle} liste={(["modrinth", "curse_forge"] as const).map((wert) => ({ wert, text: PLATTFORM[wert] }))} aendern={quelleWaehlen} />
      </div>
      <p className="nur-vorlesen" role="status">
        {stand.treffer && m.treffer(stand.gesamt)}
      </p>
      <div className="modspalten">
        <div className="modspalten-haupt">
          {/* Nur über der Liste: Der Filter daneben darf beim Anklicken nicht wegrutschen. */}
          <Gewaehlt stand={stand} sucher={sucher} kategorien={kategorien} imProfil={!!profilId} />
          <div>{inhalt()}</div>
        </div>
        {stand.filterOffen && !ohneSchluessel && !ohneLader && <Filter stand={stand} sucher={sucher} profil={profil} kategorien={kategorien} />}
      </div>
      <Einbauleiste />
      <Einbaudialoge />
    </div>
  );
}
