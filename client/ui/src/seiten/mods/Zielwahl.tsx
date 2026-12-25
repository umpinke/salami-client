import { useVirtualizer } from "@tanstack/react-virtual";
import { ArrowLeft, Check, Copy, Plus } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Fehlerkasten } from "../../anmeldung/Anmeldestand";
import { Dialog } from "../../bausteine/Dialog";
import { Feld, Suche as Suchfeld } from "../../bausteine/Feld";
import { Knopf, Symbolknopf } from "../../bausteine/Knopf";
import { Auswahl } from "../../bausteine/Menue";
import { Umschalter } from "../../bausteine/Schalter";
import type { Fehler, Lader, Profil, Version } from "../../bruecke/typen";
import { useAnsicht } from "../../speicher/ansicht";
import { alsFehler, useDaten, zuletztZuerst } from "../../speicher/daten";
import { versionVergleichen } from "../../speicher/liste";
import { useT, wann } from "../../sprache";
import { REIHE, useGesperrteLader } from "../erstellen/Versionswahl";
import { LADER } from "../gemeinsam";
import { Profilbild } from "../profil/Profilbild";
import { useInstalliert, useUeberall } from "./bestand";
import { einbauen, einbauenInKopie, einbauenInNeues, frageSchliessen, versionenLaden, type Auftrag } from "./einbau";
import { passendeLader, passung, useMinecraftVersionen, type Passung, type Ware } from "./gemeinsam";

type Ziel = Pick<Profil, "game_version" | "loader">;

/** Wie das Programm prüft, solange die Versionen bekannt sind; sonst nach den Angaben aus der Suche. */
export function genauePassung(ware: Ware, versionen: Version[] | null, ziel: Ziel): Passung {
  if (!versionen) return passung(ware, ziel);
  if (ware.art === "mod" && ziel.loader === "vanilla") return "ohne_lader";
  const lader = passendeLader(ziel.loader);
  const mitLader = versionen.filter((v) => {
    if (ware.art === "mod") return v.lader.some((l) => lader.includes(l));
    return ware.art !== "datenpaket" || v.datenpaket || v.plattform === "curse_forge";
  });
  if (!mitLader.length) return ware.art === "mod" ? "lader" : "version";
  return mitLader.some((v) => v.minecraft.includes(ziel.game_version)) ? "passt" : "version";
}

/** Versionen des einen Projekts; bei der Merkliste oder ohne Netz bleibt es bei der Schätzung. */
function useVersionen(auftrag: Auftrag): Version[] | null {
  const [liste, setListe] = useState<Version[] | null>(auftrag.version ? [auftrag.version] : null);
  const ware = auftrag.waren.length === 1 && !auftrag.version ? auftrag.waren[0] : undefined;
  useEffect(() => {
    if (!ware) return;
    let da = true;
    versionenLaden(ware).then(
      (l) => da && setListe(l),
      () => {},
    );
    return () => {
      da = false;
    };
  }, [ware]);
  return liste;
}

interface ZeileProps {
  profil: Profil;
  auftrag: Auftrag;
  versionen: Version[] | null;
  kopie: () => void;
}

function Zielzeile({ profil: p, auftrag, versionen, kopie }: ZeileProps) {
  const t = useT().modsSeite;
  const sprache = useAnsicht((s) => s.sprache);
  const eine = auftrag.waren.length === 1 ? auftrag.waren[0] : undefined;
  const version = useInstalliert(p.id, eine ?? { plattform: "modrinth", projekt: "" });
  const da = version !== undefined && (!auftrag.version || version === auftrag.version.id);
  const passend = auftrag.waren.filter((w) => genauePassung(w, eine ? versionen : null, p) === "passt").length;
  const grund = eine ? genauePassung(eine, versionen, p) : passend ? "passt" : "version";
  // Eine fest gewählte Version darf man auch gegen den Rat nehmen; ohne Loader nützt eine Mod nie etwas.
  const geht = grund === "passt" || (!!auftrag.version && grund !== "ohne_lader");
  const einwand = grund === "passt" ? "" : da ? (grund === "ohne_lader" ? t.installiertRuht : "") : grund === "ohne_lader" ? t.passtNicht.ohne_lader : grund === "lader" ? t.passtNicht.lader(LADER[p.loader]) : t.passtNicht.version(p.game_version);
  return (
    <li className="zielzeile" data-aus={geht ? undefined : ""}>
      <Profilbild profil={p} />
      <div>
        <b title={p.name}>{p.name}</b>
        <small>
          <span>
            {p.game_version} {LADER[p.loader]}
          </span>
          {einwand ? (
            <span data-einwand>{einwand}</span>
          ) : !eine && passend < auftrag.waren.length ? (
            <span data-einwand>{t.passenVon(passend, auftrag.waren.length)}</span>
          ) : (
            p.last_played && <span>{wann(p.last_played, sprache)}</span>
          )}
        </small>
      </div>
      {geht && !da && (
        <Symbolknopf name={t.kopieName(p.name)} onClick={kopie}>
          <Copy />
        </Symbolknopf>
      )}
      {da ? (
        <span className="modda">
          <Check aria-hidden />
          {t.installiert}
        </span>
      ) : (
        geht && (
          <Knopf
            aria-label={t.inProfil(p.name)}
            onClick={() => {
              frageSchliessen();
              einbauen(auftrag, p.id);
            }}
          >
            {grund === "passt" ? t.installieren : t.trotzdem}
          </Knopf>
        )
      )}
    </li>
  );
}

function Liste({ auftrag, versionen, neu, kopie }: { auftrag: Auftrag; versionen: Version[] | null; neu: () => void; kopie: (p: Profil) => void }) {
  const t = useT().modsSeite;
  const sprache = useAnsicht((s) => s.sprache);
  const profile = useDaten((s) => s.profile);
  const [suche, setSuche] = useState("");
  const kasten = useRef<HTMLDivElement>(null);
  const liste = useMemo(() => {
    const wort = suche.trim().toLocaleLowerCase(sprache);
    const eine = auftrag.waren.length === 1;
    const passt = (p: Profil) => auftrag.waren.some((w) => genauePassung(w, eine ? versionen : null, p) === "passt");
    return (profile ?? [])
      .filter((p) => p.name.toLocaleLowerCase(sprache).includes(wort))
      .map((p) => ({ p, gut: passt(p) }))
      .sort((a, b) => Number(b.gut) - Number(a.gut) || zuletztZuerst(a.p, b.p))
      .map((x) => x.p);
  }, [profile, suche, sprache, auftrag, versionen]);
  const eine = auftrag.waren.length === 1 ? auftrag.waren[0] : undefined;
  const ueberall = useUeberall(eine, liste.filter((p) => eine && genauePassung(eine, versionen, p) === "passt"));
  const zeilen = useVirtualizer({ count: liste.length, getScrollElement: () => kasten.current, estimateSize: () => 64, getItemKey: (i) => liste[i]?.id ?? i, overscan: 4 });
  // Bei mehr als sechs schaut die nächste Zeile halb hervor.
  const zahl = profile?.length ?? 0;
  const hoehe = 64 * (zahl > 6 ? 5.6 : Math.max(2, zahl));
  return (
    <>
      <div className="zielkopf">
        <Suchfeld name={t.zielSuchen} wert={suche} aendern={setSuche} />
        <Knopf symbol={<Plus aria-hidden />} onClick={neu}>
          {t.neuesProfil}
        </Knopf>
      </div>
      {ueberall && !auftrag.version && !suche && (
        <p className="leise" role="status">
          {t.zielUeberall}
        </p>
      )}
      <div className="zielliste" ref={kasten} style={{ height: hoehe }}>
        {liste.length ? (
          <ul aria-label={t.zielListe} style={{ height: zeilen.getTotalSize() }}>
            {zeilen.getVirtualItems().map((v) => {
              const p = liste[v.index];
              return (
                p && (
                  <div key={v.key} role="presentation" data-erste={v.index === 0 || undefined} style={{ transform: `translateY(${v.start}px)` }}>
                    <Zielzeile profil={p} auftrag={auftrag} versionen={versionen} kopie={() => kopie(p)} />
                  </div>
                )
              );
            })}
          </ul>
        ) : (
          <p className="leise">{profile?.length ? t.zielKeine : t.zielLeer}</p>
        )}
      </div>
    </>
  );
}

function NeuesProfil({ auftrag, versionen }: { auftrag: Auftrag; versionen: Version[] | null }) {
  const t = useT();
  const m = t.modsSeite;
  const alle = useMinecraftVersionen();
  const eine = auftrag.waren.length === 1 ? auftrag.waren[0] : undefined;
  const nurMods = auftrag.waren.every((w) => w.art === "mod");
  const [name, setName] = useState((eine?.titel ?? "").slice(0, 64));
  const [namensfehler, setNamensfehler] = useState("");
  const [wahl, setWahl] = useState<{ minecraft?: string; lader?: Lader }>({});
  const [fehler, setFehler] = useState<Fehler | null>(null);
  const [laedt, setLaedt] = useState(false);

  /** Wie viele passen? Shader und Pakete brauchen selbst keinen Loader. */
  const zahl = (minecraft: string, loader: Lader) => auftrag.waren.filter((w) => genauePassung(w, eine ? versionen : null, { game_version: minecraft, loader }) === "passt").length;
  const erlaubt = REIHE.filter((l) => !nurMods || l !== "vanilla");
  const bester = (v: string) => Math.max(...erlaubt.map((l) => zahl(v, l)));
  const moeglich = [...new Set([...alle, ...(versionen?.flatMap((v) => v.minecraft) ?? auftrag.waren.flatMap((w) => w.minecraft))])]
    .filter((v) => /^\d+(\.\d+)+$/.test(v) && bester(v) > 0)
    .sort((a, b) => versionVergleichen(b, a));
  const minecraft = wahl.minecraft ?? moeglich.reduce<string | undefined>((a, b) => (a === undefined || bester(b) > bester(a) ? b : a), undefined) ?? "";
  const gesperrt = useGesperrteLader(minecraft);
  const lader = erlaubt.map((l) => ({ wert: l, text: LADER[l], aus: gesperrt.includes(l) || zahl(minecraft, l) === 0 }));
  const gewaehlt = lader.find((l) => l.wert === wahl.lader && !l.aus) ?? [...lader].filter((l) => !l.aus).sort((a, b) => zahl(minecraft, b.wert) - zahl(minecraft, a.wert))[0];

  const anlegen = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setNamensfehler(t.profile.nameFehlt);
    if (!gewaehlt) return;
    setLaedt(true);
    setFehler(null);
    try {
      await einbauenInNeues(auftrag, { name: name.trim(), minecraft, lader: gewaehlt.wert });
    } catch (f) {
      setFehler(alsFehler(f));
      setLaedt(false);
    }
  };
  return (
    <form id="zielform" className="formular" data-laedt={laedt || undefined} onSubmit={(e) => void anlegen(e)}>
      <p className="leise">{eine ? m.neuText(eine.titel) : m.neuTextMehrere}</p>
      <Feld
        name={m.neuName}
        wert={name}
        aendern={(n) => {
          setName(n);
          setNamensfehler("");
        }}
        maxLength={64}
        fehler={namensfehler}
        autoFocus
        onFocus={(e) => e.target.select()}
      />
      <div className="feld">
        <span className="feld-name">{m.neuVersion}</span>
        <Auswahl
          breit
          name={m.neuVersion}
          text={minecraft}
          aus={!minecraft}
          punkte={moeglich.map((v) => ({
            id: v,
            text: v,
            zusatz: eine ? undefined : m.passenVon(bester(v), auftrag.waren.length),
            gewaehlt: v === minecraft,
            tun: () => setWahl((w) => ({ ...w, minecraft: v })),
          }))}
        />
      </div>
      <div className="feld">
        <span className="feld-name">{m.loader}</span>
        <Umschalter name={m.loader} wert={gewaehlt?.wert ?? "vanilla"} aendern={(l) => setWahl((w) => ({ ...w, lader: l }))} liste={lader} />
      </div>
      {fehler && <Fehlerkasten fehler={fehler} />}
    </form>
  );
}

function Kopie({ auftrag, vorlage }: { auftrag: Auftrag; vorlage: Profil }) {
  const t = useT();
  const m = t.modsSeite;
  const [name, setName] = useState(() => t.profile.kopieVorschlag(vorlage.name).slice(0, 64));
  return (
    <form
      id="zielform"
      className="formular"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) void einbauenInKopie(auftrag, vorlage, name.trim());
      }}
    >
      <Feld name={m.neuName} wert={name} aendern={setName} maxLength={64} fehler={name.trim() ? undefined : t.profile.nameFehlt} autoFocus onFocus={(e) => e.target.select()} />
      <p className="leise">{m.kopieText}</p>
    </form>
  );
}

export function Zielwahl({ auftrag }: { auftrag: Auftrag }) {
  const t = useT();
  const m = t.modsSeite;
  const [schritt, setSchritt] = useState<"liste" | "neu" | Profil>("liste");
  const versionen = useVersionen(auftrag);
  const eine = auftrag.waren.length === 1 ? auftrag.waren[0] : undefined;
  const nummer = auftrag.version ? ` ${auftrag.version.nummer}` : "";
  const titel = schritt === "neu" ? m.neuTitel : schritt !== "liste" ? m.kopieTitel(schritt.name) : eine ? m.zielTitel(eine.titel + nummer) : m.zielMerkliste;
  return (
    <Dialog
      titel={titel}
      zu={frageSchliessen}
      fuss={
        schritt === "liste" ? (
          <Knopf onClick={frageSchliessen}>{t.allgemein.abbrechen}</Knopf>
        ) : (
          <>
            <Knopf stufe="still" className="links" symbol={<ArrowLeft aria-hidden />} onClick={() => setSchritt("liste")}>
              {m.zurueck}
            </Knopf>
            <Knopf stufe="haupt" type="submit" form="zielform">
              {schritt === "neu" ? m.neuAnlegen : m.kopieAnlegen}
            </Knopf>
          </>
        )
      }
    >
      {schritt === "liste" ? (
        <Liste auftrag={auftrag} versionen={versionen} neu={() => setSchritt("neu")} kopie={setSchritt} />
      ) : schritt === "neu" ? (
        <NeuesProfil auftrag={auftrag} versionen={versionen} />
      ) : (
        <Kopie auftrag={auftrag} vorlage={schritt} />
      )}
    </Dialog>
  );
}
