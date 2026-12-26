import { useVirtualizer } from "@tanstack/react-virtual";
import { useMemo, useRef, useState } from "react";
import { Fehlerkasten } from "../../anmeldung/Anmeldestand";
import { useAbbruch } from "../../bausteine/Abbruch";
import { Dialog } from "../../bausteine/Dialog";
import { Suche } from "../../bausteine/Feld";
import { Knopf } from "../../bausteine/Knopf";
import { Balken } from "../../bausteine/Zustand";
import { befehle, neuerVorgang } from "../../bruecke/befehle";
import type { Fehler, Plan, Plattform, Profil, Version } from "../../bruecke/typen";
import { useAnsicht } from "../../speicher/ansicht";
import { alsFehler } from "../../speicher/daten";
import { melden } from "../../speicher/meldungen";
import { fragen } from "../../speicher/start";
import { useT, wann } from "../../sprache";
import { useLaden } from "./arbeit";
import type { Eintrag } from "./liste";
import { Laedt } from "./teile";

const HOEHE = 56;

interface ListeProps {
  name: string;
  versionen: Version[];
  /** Nummer der eingebauten Version */
  jetzt: string | null;
  wahl: string | null;
  waehlen: (v: Version) => void;
}

/** Versionen eines Projekts, neueste zuerst; auch für Modpacks */
export function Versionsliste({ name, versionen, jetzt, wahl, waehlen }: ListeProps) {
  const t = useT().profilSeite.versionen;
  const sprache = useAnsicht((s) => s.sprache);
  const [suche, setSuche] = useState("");
  const kasten = useRef<HTMLDivElement>(null);
  const treffer = useMemo(() => {
    const wort = suche.trim().toLowerCase();
    return versionen.filter((v) => `${v.nummer} ${v.name} ${v.minecraft.join(" ")}`.toLowerCase().includes(wort));
  }, [versionen, suche]);
  const zeilen = useVirtualizer({ count: treffer.length, getScrollElement: () => kasten.current, estimateSize: () => HOEHE, overscan: 6 });
  const wandern = (e: React.KeyboardEvent) => {
    const schritt = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!schritt) return;
    e.preventDefault();
    const stelle = Math.max(0, Math.min(treffer.length - 1, treffer.findIndex((v) => v.id === wahl) + schritt));
    const neu = treffer[stelle];
    if (!neu) return;
    waehlen(neu);
    zeilen.scrollToIndex(stelle);
  };
  return (
    <>
      {versionen.length > 6 && <Suche name={t.suchen} wert={suche} aendern={setSuche} />}
      <div
        ref={kasten}
        className="versionswahl versionsliste"
        role="listbox"
        tabIndex={0}
        aria-label={name}
        aria-activedescendant={treffer.some((v) => v.id === wahl) ? `pv-${wahl}` : undefined}
        onKeyDown={wandern}
      >
        {!treffer.length && <p>{t.keine}</p>}
        <div style={{ height: zeilen.getTotalSize(), position: "relative" }}>
          {zeilen.getVirtualItems().map((z) => {
            const v = treffer[z.index];
            if (!v) return null;
            return (
              <div key={v.id} id={`pv-${v.id}`} role="option" aria-selected={v.id === wahl} style={{ transform: `translateY(${z.start}px)` }} onClick={() => waehlen(v)}>
                <span>
                  <b>{v.nummer}</b>
                  <small>{v.minecraft.slice(-3).join(", ")}</small>
                </span>
                {v.reife !== "fertig" && <em>{v.reife === "beta" ? "Beta" : "Alpha"}</em>}
                {v.nummer === jetzt && <em data-jetzt>{t.jetzt}</em>}
                <small>{wann(Date.parse(v.veroeffentlicht), sprache)}</small>
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}

/** Bestimmte Version eines Inhalts einbauen; was dabei mitkommt oder fehlt, steht vorher da. */
export function Versionswahl({ profil, eintrag, zu }: { profil: Profil; eintrag: Eintrag; zu: () => void }) {
  const t = useT();
  const v = t.profilSeite.versionen;
  const plattform = eintrag.plattform as Plattform;
  const projekt = eintrag.projekt as string;
  const lader = eintrag.art === "mod" && profil.loader !== "vanilla" ? [profil.loader] : [];
  const { daten, fehler, nochmal } = useLaden(`${plattform}:${projekt}`, () => befehle.plattform_versionen({ plattform, projekt, minecraft: profil.game_version, lader }));
  const [wahl, setWahl] = useState<Version | null>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [vorgang, setVorgang] = useState<string | null>(null);
  const [panne, setPanne] = useState<Fehler | null>(null);

  const beenden = () => {
    if (vorgang) void befehle.vorgang_abbrechen({ vorgang }).catch(() => {});
    zu();
  };
  const [schliessen, abbruchfrage] = useAbbruch(vorgang !== null, beenden);
  const einbauen = async (fertigerPlan: Plan | null) => {
    if (!wahl || vorgang) return;
    const neu = neuerVorgang();
    setVorgang(neu);
    setPanne(null);
    try {
      const p = fertigerPlan ?? (await befehle.inhalte_planen({ profil: profil.id, wuensche: [{ plattform, projekt, version: wahl.id, art: eintrag.art }], vorgang: neu }));
      const heikel = p.posten.some((x) => x.fuer !== null || x.unpassend) || p.konflikte.length > 0 || p.fehlt.length > 0;
      if (heikel && !fertigerPlan) {
        setPlan(p);
        setVorgang(null);
        return;
      }
      const hand = await befehle.inhalte_installieren({ plan: p.plan, vorgang: neu });
      zu();
      if (hand) fragen({ art: "handladung", hand, danach: () => melden("gut", v.fertig(eintrag.name, wahl.nummer)) });
      else melden("gut", v.fertig(eintrag.name, wahl.nummer));
    } catch (f) {
      const e = alsFehler(f);
      setVorgang(null);
      setPlan(null);
      if (!e.abbruch) setPanne(e);
    }
  };

  const dazu = plan?.posten.filter((x) => x.fuer !== null) ?? [];
  return (
    <Dialog
      titel={eintrag.name}
      zu={schliessen}
      fuss={
        <>
          {plan && (
            <Knopf stufe="still" className="links" onClick={() => setPlan(null)}>
              {v.andere}
            </Knopf>
          )}
          <Knopf onClick={schliessen}>{t.allgemein.abbrechen}</Knopf>
          <Knopf stufe="haupt" laedt={vorgang !== null} disabled={!wahl || wahl.nummer === eintrag.version} onClick={() => void einbauen(plan)}>
            {plan ? v.trotzdem : v.nehmen}
          </Knopf>
        </>
      }
    >
      {plan ? (
        <div className="planliste">
          <p>{v.planText(eintrag.name, wahl?.nummer ?? "")}</p>
          <Punkte titel={v.kommtDazu} liste={dazu.map((x) => `${x.titel} ${x.version.nummer}`)} />
          <Punkte titel={v.fehlt} liste={plan.fehlt.map((x) => x.titel)} warnung />
          <Punkte titel={v.konflikte} liste={plan.konflikte.map((x) => v.konflikt(x.titel, x.mit))} warnung />
          {plan.posten.some((x) => x.unpassend) && <p className="warnzeile">{v.unpassend(profil.game_version)}</p>}
        </div>
      ) : fehler ? (
        <>
          <Fehlerkasten fehler={fehler} />
          <Knopf onClick={nochmal}>{t.allgemein.nochmal}</Knopf>
        </>
      ) : !daten ? (
        <Laedt titel={v.laedt} />
      ) : daten.length ? (
        <Versionsliste name={v.titel} versionen={daten} jetzt={eintrag.version} wahl={wahl?.id ?? null} waehlen={setWahl} />
      ) : (
        <p>{v.nichts(profil.game_version)}</p>
      )}
      {vorgang && <Balken name={v.laeuft} />}
      {abbruchfrage}
      {panne && <Fehlerkasten fehler={panne} />}
    </Dialog>
  );
}

/** Überschrift mit Aufzählung; leer erscheint nichts. Lange Listen klappen ein. */
export function Punkte({ titel, liste, warnung }: { titel: string; liste: string[]; warnung?: boolean }) {
  const t = useT().profilSeite.versionen;
  if (!liste.length) return null;
  const zeilen = (teil: string[]) => (
    <ul className="namensliste">
      {teil.map((x, i) => (
        <li key={i}>{x}</li>
      ))}
    </ul>
  );
  return (
    <section className="punkte" data-warnung={warnung || undefined}>
      <h3>
        {titel} <small>{liste.length}</small>
      </h3>
      {zeilen(liste.slice(0, 6))}
      {liste.length > 6 && (
        <details>
          <summary>{t.alleZeigen(liste.length - 6)}</summary>
          {zeilen(liste.slice(6))}
        </details>
      )}
    </section>
  );
}
