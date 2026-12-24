import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Dialog } from "../bausteine/Dialog";
import { Feld, Suche } from "../bausteine/Feld";
import { Knopf } from "../bausteine/Knopf";
import { Schalterzeile, Umschalter } from "../bausteine/Schalter";
import { befehle } from "../bruecke/befehle";
import type { Fehler, Lader, Versionsliste } from "../bruecke/typen";
import { Fehlerkasten } from "../anmeldung/Anmeldestand";
import { alsFehler, profileLaden, useDaten, waehlen } from "../speicher/daten";
import { melden } from "../speicher/meldungen";
import { useT } from "../sprache";
import { LADER } from "./gemeinsam";

const REIHE: Lader[] = ["fabric", "vanilla", "neoforge", "forge", "quilt"];

function Versionswahl({ liste, wert, aendern }: { liste: Versionsliste; wert: string; aendern: (v: string) => void }) {
  const t = useT().neu;
  const [suche, setSuche] = useState("");
  const [vorab, setVorab] = useState(false);
  const kasten = useRef<HTMLDivElement>(null);
  const treffer = useMemo(
    () => liste.versions.filter((v) => (vorab || v.type === "release") && v.id.toLowerCase().includes(suche.trim().toLowerCase())),
    [liste, suche, vorab],
  );
  // eslint-disable-next-line react-hooks/incompatible-library -- der Rechner lebt nur in diesem Bauteil
  const zeilen = useVirtualizer({ count: treffer.length, getScrollElement: () => kasten.current, estimateSize: () => 36, overscan: 6 });
  const wandern = (e: React.KeyboardEvent) => {
    const schritt = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!schritt) return;
    e.preventDefault();
    const stelle = Math.max(0, Math.min(treffer.length - 1, treffer.findIndex((v) => v.id === wert) + schritt));
    const neu = treffer[stelle];
    if (!neu) return;
    aendern(neu.id);
    zeilen.scrollToIndex(stelle);
  };
  return (
    <div className="feld">
      <span className="feld-name" id="versionswahl">
        {t.version}
      </span>
      <Suche name={t.versionSuchen} wert={suche} aendern={setSuche} />
      <div
        ref={kasten}
        className="versionswahl"
        role="listbox"
        tabIndex={0}
        aria-labelledby="versionswahl"
        aria-activedescendant={treffer.some((v) => v.id === wert) ? `v-${wert}` : undefined}
        onKeyDown={wandern}
      >
        {!treffer.length && <p>{t.keine}</p>}
        <div style={{ height: zeilen.getTotalSize(), position: "relative" }}>
          {zeilen.getVirtualItems().map((z) => {
            const v = treffer[z.index];
            if (!v) return null;
            return (
              <div key={v.id} id={`v-${v.id}`} role="option" aria-selected={v.id === wert} style={{ transform: `translateY(${z.start}px)` }} onClick={() => aendern(v.id)}>
                {v.id}
                {v.id === liste.latest.release && <small>{t.neueste}</small>}
              </div>
            );
          })}
        </div>
      </div>
      <Schalterzeile name={t.snapshots} an={vorab} aendern={setVorab} />
    </div>
  );
}

/** Eigenes Profil in einem Schritt. Import und die übrigen Wege folgen in Runde 2. */
export function Erstellen({ zu }: { zu: () => void }) {
  const t = useT();
  const profile = useDaten((s) => s.profile);
  const [name, setName] = useState("");
  const [liste, setListe] = useState<Versionsliste | null>(null);
  const [version, setVersion] = useState("");
  const [lader, setLader] = useState<Lader>("fabric");
  const [fehler, setFehler] = useState<Fehler | null>(null);
  const [namensfehler, setNamensfehler] = useState("");
  const [laedt, setLaedt] = useState(false);
  /** Lader, die es für die gewählte Version nicht gibt; je Version einmal gefragt */
  const [fehlt, setFehlt] = useState<Record<string, Lader[]>>({});

  useEffect(() => {
    let da = true;
    befehle
      .minecraft_versionen()
      .then((l) => {
        if (!da) return;
        setListe(l);
        setVersion(l.latest.release);
      })
      .catch((f) => da && setFehler(alsFehler(f)));
    return () => {
      da = false;
    };
  }, []);

  useEffect(() => {
    if (!version || fehlt[version]) return;
    let da = true;
    const uhr = setTimeout(async () => {
      const pruefen = REIHE.filter((l) => l !== "vanilla").map(async (l) => {
        try {
          const gibt = await befehle.lader_versionen({ lader: l, minecraft: version });
          return gibt.length ? null : l;
        } catch (f) {
          // Nur ein klares Nein sperrt; ohne Netz bleibt alles wählbar.
          return alsFehler(f).code === "lader_fehlt" ? l : null;
        }
      });
      const weg = (await Promise.all(pruefen)).filter((l) => l !== null);
      if (da) setFehlt((s) => ({ ...s, [version]: weg }));
    }, 200);
    return () => {
      da = false;
      clearTimeout(uhr);
    };
  }, [version, fehlt]);

  const gesperrt = fehlt[version] ?? [];
  const wirksam = gesperrt.includes(lader) ? "vanilla" : lader;
  const sauber = name.trim();

  const anlegen = async (e: FormEvent) => {
    e.preventDefault();
    if (!sauber) return setNamensfehler(t.profile.nameFehlt);
    setLaedt(true);
    setFehler(null);
    try {
      const p = await befehle.profil_anlegen({ angaben: { name: sauber, minecraft: version, lader: wirksam, salami_pack: wirksam === "fabric" } });
      await profileLaden();
      waehlen(p.id);
      melden("gut", t.neu.fertig(p.name));
      zu();
    } catch (f) {
      setFehler(alsFehler(f));
      setLaedt(false);
    }
  };

  return (
    <Dialog
      titel={t.neu.titel}
      zu={zu}
      fuss={
        <>
          <Knopf onClick={zu}>{t.allgemein.abbrechen}</Knopf>
          <Knopf stufe="haupt" type="submit" form="neues-profil" laedt={laedt} disabled={!version}>
            {t.neu.erstellen}
          </Knopf>
        </>
      }
    >
      <form id="neues-profil" className="formular" onSubmit={(e) => void anlegen(e)}>
        <Feld
          name={t.neu.name}
          wert={name}
          aendern={(n) => {
            setName(n);
            setNamensfehler("");
          }}
          placeholder={t.neu.nameBeispiel}
          maxLength={64}
          fehler={namensfehler}
          data-fokus
        />
        {profile?.some((p) => p.name === sauber) && <p className="leise">{t.neu.vorhanden}</p>}
        {liste ? <Versionswahl liste={liste} wert={version} aendern={setVersion} /> : !fehler && <p className="leise">{t.neu.laedt}</p>}
        <div className="feld">
          <span className="feld-name">{t.neu.loader}</span>
          <Umschalter name={t.neu.loader} wert={wirksam} aendern={setLader} liste={REIHE.map((l) => ({ wert: l, text: LADER[l], aus: gesperrt.includes(l) }))} />
          <p className="leise">{gesperrt.length ? t.neu.loaderFehlt(gesperrt.map((l) => LADER[l]).join(", "), version) : t.neu.loaderText}</p>
        </div>
      </form>
      {fehler && <Fehlerkasten fehler={fehler} />}
    </Dialog>
  );
}
