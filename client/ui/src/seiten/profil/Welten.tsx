import { Archive, ArrowDown, ArrowUp, ClipboardCopy, Copy, Earth, Ellipsis, FileArchive, FolderOpen, FolderPlus, Pencil, Play, Plus, RefreshCw, Server as ServerSymbol, Skull, Trash2, TriangleAlert, Users, Wrench } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { create } from "zustand";
import { Fehlerkasten } from "../../anmeldung/Anmeldestand";
import { useAbbruch } from "../../bausteine/Abbruch";
import { Dialog, Rueckfrage } from "../../bausteine/Dialog";
import { useFokushalt } from "../../bausteine/fokus";
import { stelleVon, type Stelle } from "../../bausteine/ebene";
import { Feld, Suche } from "../../bausteine/Feld";
import { Knopf, Symbolknopf } from "../../bausteine/Knopf";
import { Auswahl, Menue, type Menuepunkt } from "../../bausteine/Menue";
import { Umschalter } from "../../bausteine/Schalter";
import { Balken, Zustand } from "../../bausteine/Zustand";
import { befehle } from "../../bruecke/befehle";
import type { Dateizweck, Fehler, Profil, Server, Serverliste, Serverstatus, Textstueck, Welt } from "../../bruecke/typen";
import { useAnsicht } from "../../speicher/ansicht";
import { alsFehler, fehlerMelden, useDaten, useLauf } from "../../speicher/daten";
import { melden } from "../../speicher/meldungen";
import { starten, useAblauf } from "../../speicher/start";
import { useT, wann } from "../../sprache";
import { arbeitAbbrechen, arbeiten, useArbeit, useEreignis, useLaden } from "./arbeit";
import { ohneFarbcodes, pingstufe } from "./liste";
import { Kaputt, Laedt, Laufzeile, useZeilenmenue, Werkzeug } from "./teile";

// ---------------------------------------------------------------- Serverstatus

interface Stand {
  /** fehlt beim ersten Fragen */
  status?: Serverstatus;
  fehler?: Fehler;
  fragt: boolean;
  zeit: number;
}
const useStatus = create<Record<string, Stand>>(() => ({}));
const FRISCH = 60_000;
const GLEICHZEITIG = 6;
const schlange: string[] = [];
let unterwegs = 0;

async function abfragen() {
  while (unterwegs < GLEICHZEITIG && schlange.length) {
    const adresse = schlange.shift() as string;
    unterwegs++;
    void befehle
      .server_status({ adresse })
      .then((status) => ({ status }))
      .catch((f) => ({ fehler: alsFehler(f) }))
      .then((raus) => {
        unterwegs--;
        useStatus.setState({ [adresse]: { ...raus, fragt: false, zeit: Date.now() } });
        void abfragen();
      });
  }
}

function pingen(adressen: string[], sofort = false) {
  const alt = useStatus.getState();
  const faellig = [...new Set(adressen)].filter((a) => !alt[a]?.fragt && (sofort || Date.now() - (alt[a]?.zeit ?? 0) > FRISCH));
  if (!faellig.length) return;
  useStatus.setState(Object.fromEntries(faellig.map((a) => [a, { ...alt[a], fehler: undefined, fragt: true, zeit: Date.now() }])));
  schlange.push(...faellig);
  void abfragen();
}

function Ping({ adresse }: { adresse: string }) {
  const t = useT().profilSeite.welten;
  const sprache = useAnsicht((s) => s.sprache);
  const s = useStatus((x) => x[adresse]);
  if (!s || (s.fragt && !s.status)) return <span className="ping" data-fragt />;
  if (!s.status) return <span className="ping-aus">{t.nichtErreichbar}</span>;
  const { ping_ms, spieler, plaetze } = s.status;
  const stufe = pingstufe(ping_ms);
  const zahl = new Intl.NumberFormat(sprache);
  return (
    <>
      {spieler !== null && (
        <span className="spielerzahl" aria-label={t.spieler(spieler)}>
          <Users aria-hidden />
          {zahl.format(spieler)}
          {plaetze !== null && <small> / {zahl.format(plaetze)}</small>}
        </span>
      )}
      <span className="ping" data-stufe={stufe} role="img" aria-label={`${ping_ms} ms, ${t.ping[stufe]}`} data-hinweis={`${ping_ms} ms, ${t.ping[stufe]}`}>
        {[1, 2, 3, 4].map((n) => (
          <i key={n} data-an={n <= stufe || undefined} />
        ))}
      </span>
    </>
  );
}

/** Dunkle Farben des Servers wären auf dunklem Grund unlesbar. */
const lesbar = (farbe: string | null) => {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(farbe ?? "");
  if (!m) return undefined;
  const [r = 0, g = 0, b = 0] = m.slice(1).map((x) => parseInt(x, 16));
  return 0.3 * r + 0.59 * g + 0.11 * b < 110 ? undefined : (farbe ?? undefined);
};

function Beschreibung({ stuecke }: { stuecke: Textstueck[] }) {
  return (
    <span className="motd">
      {stuecke.map((s, i) => (
        <span key={i} style={{ color: lesbar(s.farbe), fontWeight: s.fett ? 700 : undefined, fontStyle: s.kursiv ? "italic" : undefined }}>
          {s.text.replace(/\s*\n\s*/g, " ")}
        </span>
      ))}
    </span>
  );
}

// ---------------------------------------------------------------- Dialoge

function WeltKopieren({ profil, welt, zu, fertig }: { profil: Profil; welt: Welt; zu: () => void; fertig: () => void }) {
  const t = useT();
  const w = t.profilSeite.welten;
  const profile = useDaten((s) => s.profile) ?? [];
  const [name, setName] = useState(() => t.profile.kopieVorschlag(ohneFarbcodes(welt.name)).slice(0, 64));
  const [nach, setNach] = useState(profil.id);
  const schluessel = `${profil.id}/welt/${welt.ordner}`;
  const arbeit = useArbeit(schluessel);
  const ziel = profile.find((p) => p.id === nach) ?? profil;
  const los = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const gut = await arbeiten([schluessel], (vorgang) => befehle.welt_kopieren({ profil: profil.id, welt: welt.ordner, nach, name: name.trim(), vorgang }));
    if (!gut) return;
    melden("gut", w.kopiert(name.trim(), ziel.name));
    fertig();
    zu();
  };
  const [schliessen, abbruchfrage] = useAbbruch(arbeit !== undefined, () => (arbeit ? arbeitAbbrechen(arbeit) : zu()));
  return (
    <Dialog
      titel={w.kopierenTitel}
      zu={schliessen}
      schmal
      fuss={
        <>
          <Knopf onClick={schliessen}>{t.allgemein.abbrechen}</Knopf>
          <Knopf stufe="haupt" type="submit" form="welt-kopie" laedt={arbeit !== undefined} disabled={!name.trim()}>
            {w.kopieren}
          </Knopf>
        </>
      }
    >
      <form id="welt-kopie" className="formular" onSubmit={(e) => void los(e)}>
        <Feld name={w.name} wert={name} aendern={setName} maxLength={64} data-fokus onFocus={(e) => e.target.select()} />
        <div className="feld">
          <span className="feld-name">{w.wohin}</span>
          <Auswahl
            breit
            name={w.wohin}
            text={ziel.name}
            punkte={profile.map((p) => ({ id: p.id, text: p.name, zusatz: p.game_version, gewaehlt: p.id === nach, tun: () => setNach(p.id) }))}
          />
          {ziel.game_version !== profil.game_version && <small className="feld-hilfe">{w.andereVersion(ziel.game_version)}</small>}
        </div>
      </form>
      {arbeit && <Balken name={w.kopierenTitel} anteil={arbeit.anteil} />}
      {abbruchfrage}
    </Dialog>
  );
}

type Pakete = "fragen" | "ja" | "nein";
function ServerDialog({ profil, liste, stelle, zu, neu }: { profil: Profil; liste: Serverliste; stelle: number | null; zu: () => void; neu: (l: Serverliste) => void }) {
  const t = useT();
  const w = t.profilSeite.welten;
  const alt = stelle === null ? undefined : liste.server[stelle];
  const [name, setName] = useState(alt?.name ?? "");
  const [adresse, setAdresse] = useState(alt?.adresse ?? "");
  const [pakete, setPakete] = useState<Pakete>(alt?.pakete === true ? "ja" : alt?.pakete === false ? "nein" : "fragen");
  const [laedt, setLaedt] = useState(false);
  const [fehler, setFehler] = useState<Fehler | null>(null);
  const speichern = async (e: FormEvent) => {
    e.preventDefault();
    if (!adresse.trim()) return;
    setLaedt(true);
    setFehler(null);
    try {
      const angaben = { name: name.trim() || adresse.trim(), adresse: adresse.trim(), pakete: pakete === "fragen" ? null : pakete === "ja" };
      neu(await befehle.server_speichern({ profil: profil.id, stand: liste.stand, stelle, angaben }));
      zu();
    } catch (f) {
      setFehler(alsFehler(f));
      setLaedt(false);
    }
  };
  return (
    <Dialog
      titel={alt ? w.serverAendern : w.serverNeu}
      zu={zu}
      schmal
      fuss={
        <>
          <Knopf onClick={zu}>{t.allgemein.abbrechen}</Knopf>
          <Knopf stufe="haupt" type="submit" form="server" laedt={laedt} disabled={!adresse.trim()}>
            {alt ? w.speichern : w.hinzufuegen}
          </Knopf>
        </>
      }
    >
      <form id="server" className="formular" onSubmit={(e) => void speichern(e)}>
        <Feld name={w.adresse} wert={adresse} aendern={setAdresse} placeholder="spielen.beispiel.de" maxLength={255} data-fokus />
        <Feld name={w.name} wert={name} aendern={setName} placeholder={w.nameBeispiel} maxLength={64} />
        <div className="feld">
          <span className="feld-name">{w.pakete}</span>
          <Umschalter
            name={w.pakete}
            wert={pakete}
            aendern={setPakete}
            liste={[
              { wert: "fragen", text: w.paketeFragen },
              { wert: "ja", text: w.paketeJa },
              { wert: "nein", text: w.paketeNein },
            ]}
          />
        </div>
      </form>
      {fehler && <Fehlerkasten fehler={fehler} />}
    </Dialog>
  );
}

// ---------------------------------------------------------------- Zeilen

function Kachel({ bild, symbol }: { bild: string | null; symbol: ReactNode }) {
  return <span className="kachel kachel-pixel">{bild ? <img src={bild} alt="" draggable={false} /> : symbol}</span>;
}

/** Was eine Zeile dieses Reiters trägt */
type Eintrag = { id: string; art: "welt"; welt: Welt } | { id: string; art: "server"; server: Server; stelle: number };

export default function Welten({ profil }: { profil: Profil }) {
  const t = useT();
  const w = t.profilSeite.welten;
  const sprache = useAnsicht((s) => s.sprache);
  const lauf = useLauf(profil.id);
  const startet = useAblauf((s) => profil.id in s.vorgaenge);
  const schluessel = `${profil.id}/${lauf?.id}`;
  const welten = useLaden(schluessel, () => befehle.welten_liste({ profil: profil.id }));
  const server = useLaden(schluessel, () => befehle.server_liste({ profil: profil.id }));
  const [suche, setSuche] = useState("");
  const [neuAn, setNeuAn] = useState<Stelle | null>(null);
  const [dialog, setDialog] = useState<{ art: "kopieren" | "loeschen" | "retten"; eintrag: Eintrag } | { art: "server"; stelle: number | null } | null>(null);
  const menue = useZeilenmenue<Eintrag>();
  const importiert = useArbeit(`${profil.id}/weltimport`);
  const sichert = useArbeit(`${profil.id}/weltsicherung`);
  const roller = useRef<HTMLDivElement>(null);
  useFokushalt(roller);
  useEreignis("laeufe_geaendert", () => {
    void welten.neu();
    void server.neu();
  });
  // Abgelegte Welten kommen über die Ablage herein.
  useEreignis("inhalte_geaendert", (e) => {
    if (e.profil === profil.id) void welten.neu();
  });

  const adressen = server.daten?.server.filter((s) => !s.versteckt).map((s) => s.adresse);
  const adressliste = adressen?.join("\n");
  useEffect(() => {
    if (adressliste) pingen(adressliste.split("\n"));
  }, [adressliste]);

  if (welten.fehler && server.fehler) {
    return (
      <Kaputt
        titel={w.fehlerTitel}
        fehler={welten.fehler}
        nochmal={() => {
          welten.nochmal();
          server.nochmal();
        }}
      />
    );
  }
  if ((!welten.daten && !welten.fehler) || (!server.daten && !server.fehler)) return <Laedt titel={w.laedt} />;

  const wort = suche.trim().toLocaleLowerCase(sprache);
  const passt = (...texte: string[]) => texte.some((x) => ohneFarbcodes(x).toLocaleLowerCase(sprache).includes(wort));
  const alleWelten = (welten.daten ?? []).toSorted((a, b) => (b.zuletzt_gespielt ?? 0) - (a.zuletzt_gespielt ?? 0));
  const alleServer = (server.daten?.server ?? []).map((s, stelle) => ({ id: `s-${stelle}`, art: "server" as const, server: s, stelle })).filter((s) => !s.server.versteckt);
  const zeigtWelten = alleWelten.filter((x) => passt(x.name, x.ordner));
  const zeigtServer = alleServer.filter((x) => passt(x.server.name, x.server.adresse));
  const gesperrt = startet || lauf !== undefined;

  const importieren = async (dateien: string[]) => {
    for (const datei of dateien) {
      let name = "";
      const gut = await arbeiten([`${profil.id}/weltimport`], async (vorgang) => {
        name = (await befehle.welt_importieren({ profil: profil.id, datei, vorgang })).ordner;
      });
      if (gut) melden("gut", w.importiert(name));
      await welten.neu();
    }
  };
  const waehlen = async (zweck: Dateizweck) => {
    try {
      const dateien = await befehle.datei_waehlen({ zweck });
      if (dateien.length) await importieren(dateien.map((d) => d.datei));
    } catch (f) {
      fehlerMelden(f);
    }
  };
  const neuPunkte: Menuepunkt[] = [
    { id: "server", text: w.serverNeu, symbol: <ServerSymbol />, aus: !server.daten, tun: () => setDialog({ art: "server", stelle: null }) },
    { id: "zip", text: w.ausZip, symbol: <FileArchive />, abgesetzt: true, tun: () => void waehlen("welt") },
    { id: "ordner", text: w.ausOrdner, symbol: <FolderPlus />, tun: () => void waehlen("weltordner") },
  ];

  /** Serverliste ändern. Hat das Spiel sie inzwischen angefasst, zeigen wir den neuen Stand. */
  const serverTun = async (tun: (stand: string) => Promise<Serverliste>) => {
    if (!server.daten) return;
    try {
      server.setzen(await tun(server.daten.stand));
    } catch (f) {
      fehlerMelden(f);
      if (alsFehler(f).code === "liste_veraendert") void server.neu();
    }
  };
  const tauschen = (a: number, b: number) => {
    const reihenfolge = (server.daten?.server ?? []).map((_, i) => (i === a ? b : i === b ? a : i));
    void serverTun((stand) => befehle.server_sortieren({ profil: profil.id, stand, reihenfolge }));
  };

  const punkte = (e: Eintrag): Menuepunkt[] => {
    if (e.art === "welt") {
      const { welt } = e;
      return [
        { id: "kopieren", text: w.kopieren, symbol: <Copy />, aus: welt.offen || welt.beschaedigt, zusatz: welt.offen ? w.offen : undefined, tun: () => setDialog({ art: "kopieren", eintrag: e }) },
        { id: "sichern", text: w.sichern, symbol: <Archive />, aus: welt.offen || sichert !== undefined, zusatz: welt.offen ? w.offen : undefined, tun: () => void sichern(welt) },
        { id: "ordner", text: t.profile.ordner, symbol: <FolderOpen />, tun: () => void befehle.welt_ordner_oeffnen({ profil: profil.id, welt: welt.ordner }).catch(fehlerMelden) },
        { id: "loeschen", text: t.profile.loeschen, symbol: <Trash2 />, abgesetzt: true, gefahr: true, aus: welt.offen, tun: () => setDialog({ art: "loeschen", eintrag: e }) },
      ];
    }
    const { stelle, server: s } = e;
    const platz = alleServer.findIndex((x) => x.stelle === stelle);
    const [davor, danach] = [alleServer[platz - 1], alleServer[platz + 1]];
    return [
      { id: "aendern", text: w.bearbeiten, symbol: <Pencil />, tun: () => setDialog({ art: "server", stelle }) },
      {
        id: "adresse",
        text: w.adresseKopieren,
        symbol: <ClipboardCopy />,
        tun: () =>
          void befehle
            .text_kopieren({ text: s.adresse })
            .then(() => melden("gut", t.allgemein.kopiert))
            .catch(fehlerMelden),
      },
      { id: "hoch", text: w.hoch, symbol: <ArrowUp />, abgesetzt: true, aus: !davor, tun: () => davor && tauschen(stelle, davor.stelle) },
      { id: "runter", text: w.runter, symbol: <ArrowDown />, aus: !danach, tun: () => danach && tauschen(stelle, danach.stelle) },
      { id: "loeschen", text: t.profile.loeschen, symbol: <Trash2 />, abgesetzt: true, gefahr: true, tun: () => setDialog({ art: "loeschen", eintrag: e }) },
    ];
  };
  const mehr = (e: Eintrag, name: string) => (
    <Symbolknopf name={t.profile.mehrName(name)} aria-haspopup="menu" aria-expanded={menue.offen?.eintrag.id === e.id} onClick={(m) => menue.amKnopf(e, m)}>
      <Ellipsis />
    </Symbolknopf>
  );

  const loeschen = async (e: Eintrag) => {
    setDialog(null);
    if (e.art === "server") return serverTun((stand) => befehle.server_loeschen({ profil: profil.id, stand, stelle: e.stelle }));
    const { ordner: welt, name } = e.welt;
    let abgelegt = "";
    const gut = await arbeiten([`${profil.id}/welt/${welt}`], async () => (abgelegt = await befehle.welt_loeschen({ profil: profil.id, welt })));
    const zurueck = () => void arbeiten([`${profil.id}/welt/${welt}`], () => befehle.welt_zurueckholen({ profil: profil.id, welt, abgelegt })).then(() => welten.neu());
    if (gut) melden("gut", t.profile.geloescht(ohneFarbcodes(name)), undefined, { text: t.profile.rueckgaengig, tun: zurueck });
    await welten.neu();
  };

  const sichern = async ({ ordner: welt, name }: Welt) => {
    let raus: Awaited<ReturnType<typeof befehle.welt_sichern>> = null;
    await arbeiten([`${profil.id}/weltsicherung`, `${profil.id}/welt/${welt}`], async (vorgang) => (raus = await befehle.welt_sichern({ profil: profil.id, welt, vorgang })));
    // TypeScript sieht die Zuweisung im Rückruf nicht.
    const fertig = raus as { name: string; ausgelassen: string[] } | null;
    if (!fertig) return;
    const weg = fertig.ausgelassen.length;
    melden(weg ? "hinweis" : "gut", w.gesichert(ohneFarbcodes(name), fertig.name), weg ? w.gesichertTeil(weg) : undefined);
  };
  const retten = async ({ ordner: welt, name }: Welt) => {
    setDialog(null);
    if (await arbeiten([`${profil.id}/welt/${welt}`], () => befehle.welt_retten({ profil: profil.id, welt }))) melden("gut", w.gerettet(ohneFarbcodes(name)));
    await welten.neu();
  };

  const neuKnopf = (haupt: boolean) => (
    <Knopf stufe={haupt ? "haupt" : "feld"} symbol={<Plus aria-hidden />} aria-haspopup="menu" aria-expanded={neuAn !== null} onClick={(e) => setNeuAn(neuAn ? null : stelleVon(e.currentTarget))}>
      {w.hinzufuegen}
    </Knopf>
  );
  const leer = !alleWelten.length && !alleServer.length && !welten.fehler && !server.fehler;
  return (
    <div className="pliste">
      {!leer && (
        <Werkzeug>
          <Suche name={w.suchen} wert={suche} aendern={setSuche} />
          <div className="werkzeug-ende">
            <Symbolknopf
              name={w.neuLaden}
              onClick={() => {
                void welten.neu();
                void server.neu();
                pingen(adressen ?? [], true);
              }}
            >
              <RefreshCw />
            </Symbolknopf>
            {neuKnopf(false)}
          </div>
        </Werkzeug>
      )}
      {importiert && <Laufzeile text={w.wirdImportiert} arbeit={importiert} />}
      {sichert?.anteil !== undefined && <Laufzeile text={w.wirdGesichert} arbeit={sichert} />}
      {leer ? (
        <Zustand titel={w.leerTitel} text={w.leerText} knoepfe={neuKnopf(true)} />
      ) : !zeigtWelten.length && !zeigtServer.length && wort ? (
        <Zustand titel={t.profile.keineTitel} text={w.keineText} knoepfe={<Knopf onClick={() => setSuche("")}>{w.sucheWeg}</Knopf>} />
      ) : (
        <div className="profilliste" ref={roller}>
          {(zeigtWelten.length > 0 || !wort) && (
            <section aria-label={w.welten}>
              <h2>
                {w.welten} {!welten.fehler && <small>{alleWelten.length}</small>}
              </h2>
              {welten.fehler && <Teilfehler fehler={welten.fehler} nochmal={welten.nochmal} />}
              {!alleWelten.length && !welten.fehler && <p className="abschnitt-leer">{w.keineWelten}</p>}
              <ul>
                {zeigtWelten.map((welt) => (
                  <Weltzeile
                    key={welt.ordner}
                    profil={profil}
                    welt={welt}
                    gesperrt={gesperrt}
                    retten={() => setDialog({ art: "retten", eintrag: { id: `w-${welt.ordner}`, art: "welt", welt } })}
                    offen={menue.offen?.eintrag.id === `w-${welt.ordner}`}
                    maus={(m) => menue.anDerMaus({ id: `w-${welt.ordner}`, art: "welt", welt }, m)}
                    mehr={mehr({ id: `w-${welt.ordner}`, art: "welt", welt }, ohneFarbcodes(welt.name))}
                  />
                ))}
              </ul>
            </section>
          )}
          {(zeigtServer.length > 0 || !wort) && (
            <section aria-label={w.server}>
              <h2>
                {w.server} {!server.fehler && <small>{alleServer.length}</small>}
              </h2>
              {server.fehler && <Teilfehler fehler={server.fehler} nochmal={server.nochmal} />}
              {!alleServer.length && !server.fehler && <p className="abschnitt-leer">{w.keineServer}</p>}
              <ul>
                {zeigtServer.map((e) => (
                  <Serverzeile key={e.id} profil={profil} server={e.server} gesperrt={gesperrt} offen={menue.offen?.eintrag.id === e.id} maus={(m) => menue.anDerMaus(e, m)} mehr={mehr(e, ohneFarbcodes(e.server.name))} />
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
      {neuAn && <Menue name={w.hinzufuegen} an={neuAn} seite={leer ? "links" : "rechts"} punkte={neuPunkte} zu={() => setNeuAn(null)} />}
      {menue.offen && <Menue name={t.profile.mehrName("")} an={menue.offen.an} punkte={punkte(menue.offen.eintrag)} zu={menue.zu} />}
      {dialog?.art === "kopieren" && dialog.eintrag.art === "welt" && <WeltKopieren profil={profil} welt={dialog.eintrag.welt} zu={() => setDialog(null)} fertig={() => void welten.neu()} />}
      {dialog?.art === "server" && server.daten && <ServerDialog profil={profil} liste={server.daten} stelle={dialog.stelle} zu={() => setDialog(null)} neu={server.setzen} />}
      {dialog?.art === "retten" && dialog.eintrag.art === "welt" && (
        <Weltretten welt={dialog.eintrag.welt} retten={retten} zu={() => setDialog(null)} />
      )}
      {dialog?.art === "loeschen" && (
        <Rueckfrage titel={dialog.eintrag.art === "welt" ? w.weltWeg : w.serverWeg} ja={t.profile.loeschen} gefahr bestaetigen={() => void loeschen(dialog.eintrag)} zu={() => setDialog(null)}>
          <p>{dialog.eintrag.art === "welt" ? w.weltWegText(ohneFarbcodes(dialog.eintrag.welt.name)) : w.serverWegText(ohneFarbcodes(dialog.eintrag.server.name))}</p>
        </Rueckfrage>
      )}
    </div>
  );
}

function Teilfehler({ fehler, nochmal }: { fehler: Fehler; nochmal: () => void }) {
  const t = useT();
  return (
    <div className="teilfehler">
      <Fehlerkasten fehler={fehler} />
      <Knopf onClick={nochmal}>{t.allgemein.nochmal}</Knopf>
    </div>
  );
}

interface ZeileProps {
  profil: Profil;
  gesperrt: boolean;
  offen: boolean;
  maus: (e: React.MouseEvent) => void;
  mehr: ReactNode;
}

function Weltretten({ welt, retten, zu }: { welt: Welt; retten: (w: Welt) => Promise<void>; zu: () => void }) {
  const w = useT().profilSeite.welten;
  return (
    <Rueckfrage titel={w.rettenTitel} ja={w.retten} bestaetigen={() => void retten(welt)} zu={zu}>
      <p>{w.rettenText(ohneFarbcodes(welt.name))}</p>
      <p className="leise">{w.rettenKopie}</p>
    </Rueckfrage>
  );
}

function Weltzeile({ profil, welt, gesperrt, retten, offen, maus, mehr }: ZeileProps & { welt: Welt; retten: () => void }) {
  const t = useT();
  const w = t.profilSeite.welten;
  const sprache = useAnsicht((s) => s.sprache);
  const arbeit = useArbeit(`${profil.id}/welt/${welt.ordner}`);
  const name = ohneFarbcodes(welt.name);
  return (
    <li className="wzeile" data-offen={offen || undefined} aria-busy={arbeit !== undefined} onContextMenu={maus}>
      <Kachel bild={welt.bild} symbol={<Earth aria-hidden />} />
      <div className="izeile-name">
        <b title={welt.ordner}>{name}</b>
        <small>
          {welt.beschaedigt ? (
            <span className="warnwort">
              <TriangleAlert aria-hidden />
              {w.beschaedigt}
            </span>
          ) : (
            <>
              {welt.modus && <em>{w.modus[welt.modus]}</em>}
              {welt.hardcore && (
                <span className="warnwort">
                  <Skull aria-hidden />
                  Hardcore
                </span>
              )}
            </>
          )}
        </small>
        {welt.beschaedigt && <small className="wzeile-rat">{welt.rettbar ? w.rettbar : w.beschaedigtTun}</small>}
      </div>
      <div className="wzeile-mitte">
        <span>{welt.offen ? <em className="offen">{w.offen}</em> : (welt.zuletzt_gespielt || !welt.beschaedigt) && wann(welt.zuletzt_gespielt, sprache)}</span>
        {welt.version && <small>{welt.version}</small>}
      </div>
      <div className="izeile-knoepfe">
        {welt.beschaedigt ? (
          welt.rettbar ? (
            <Knopf symbol={<Wrench aria-hidden />} disabled={welt.offen || arbeit !== undefined} aria-label={w.rettenName(name)} onClick={retten}>
              {w.retten}
            </Knopf>
          ) : (
            <Knopf symbol={<FolderOpen aria-hidden />} onClick={() => void befehle.welt_ordner_oeffnen({ profil: profil.id, welt: welt.ordner }).catch(fehlerMelden)}>
              {t.profile.ordner}
            </Knopf>
          )
        ) : (
          <Knopf
            className="zeilenstart"
            symbol={<Play aria-hidden />}
            disabled={gesperrt || welt.offen || arbeit !== undefined}
            aria-label={t.profile.spielenName(name)}
            onClick={() => void starten({ profil: profil.id, direkt: { art: "welt", ordner: welt.ordner } })}
          >
            {t.profile.spielen}
          </Knopf>
        )}
        {mehr}
      </div>
    </li>
  );
}

function Serverzeile({ profil, server, gesperrt, offen, maus, mehr }: ZeileProps & { server: Server }) {
  const w = useT().profilSeite.welten;
  const stand = useStatus((s) => s[server.adresse]);
  const name = ohneFarbcodes(server.name);
  return (
    <li className="wzeile" data-offen={offen || undefined} onContextMenu={maus}>
      <Kachel bild={stand?.status?.bild ?? server.bild} symbol={<ServerSymbol aria-hidden />} />
      <div className="izeile-name">
        <b title={server.adresse}>{name}</b>
        <small>{stand?.status?.beschreibung.length ? <Beschreibung stuecke={stand.status.beschreibung} /> : server.adresse}</small>
      </div>
      <div className="wzeile-mitte wzeile-ping">
        <Ping adresse={server.adresse} />
      </div>
      <div className="izeile-knoepfe">
        <Knopf className="zeilenstart" symbol={<Play aria-hidden />} disabled={gesperrt} aria-label={w.beitretenName(name)} onClick={() => void starten({ profil: profil.id, direkt: { art: "server", adresse: server.adresse } })}>
          {w.beitreten}
        </Knopf>
        {mehr}
      </div>
    </li>
  );
}
