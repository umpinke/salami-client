import { Brush, Check, ChevronDown, FileDown, Flag, FolderOpen, FolderPlus, Pencil, Trash2, Type, X } from "lucide-react";
import { useState } from "react";
import { Knopf } from "../../bausteine/Knopf";
import { stelleVon, type Stelle } from "../../bausteine/ebene";
import { Menue } from "../../bausteine/Menue";
import { Umschalter } from "../../bausteine/Schalter";
import { Zustand } from "../../bausteine/Zustand";
import { befehle } from "../../bruecke/befehle";
import type { EigenesCape, Wartend } from "../../bruecke/dienste";
import { useDaten } from "../../speicher/daten";
import { melden } from "../../speicher/meldungen";
import { useAnsicht } from "../../speicher/ansicht";
import { texte, useT } from "../../sprache";
import { Schild } from "./Anprobe";
import type { Capewahl } from "./capeliste";
import type { Capedialog } from "./Capedialoge";
import { Capebild, Raster } from "./Karte";
import { Kauf } from "./Punkte";
import { anmelden, capeAusDatei, hin, neuLaden, tun, useAngemeldet, useShop, type Capereiter } from "./useShop";

type Oeffnen = (d: Capedialog) => void;

async function bildHolen() {
  await tun("cape-neu", async () => {
    const [d] = await befehle.datei_waehlen({ zweck: "cape" });
    if (d) await capeAusDatei(d.datei);
  });
}

async function vorlage() {
  await tun("vorlage", async () => {
    const name = await befehle.salamicape_vorlage_speichern();
    if (name) melden("gut", texte().shopSeite.capes.vorlageFertig(name));
  });
}

/** Karten des gewählten Reiters samt dem, was man dort tun kann */
export function Capes({ reiter, capes, gewaehlt, oeffnen }: { reiter: Capereiter; capes: Capewahl[]; gewaehlt: string | null; oeffnen: Oeffnen }) {
  const alles = useT().shopSeite;
  const t = alles.capes;
  const { arbeitet, werte, fehler } = useShop();
  const waehlen = (id: string) => hin({ wahl: id });
  const karten = capes.map((c) => ({
    id: c.id,
    name: c.name,
    bild: <Capebild cape={c} />,
    an: c.an === true,
    gesperrt: !!c.gesperrt,
    etikett: c.bewegt ? t.bewegt : undefined,
    notiz: c.eigen ? t.stand[c.eigen.pruefung.stand] : c.galerie ? (c.galerie.offiziell ? t.offiziell : t.traeger(c.galerie.traeger)) : undefined,
  }));
  const quelle = reiter === "eigene" ? "sammlung" : "galerie";
  const problem = fehler[quelle];
  const nochmal = <Knopf onClick={() => void neuLaden(quelle)}>{alles.nochmal}</Knopf>;

  if (reiter === "salami") {
    return (
      <>
        <Raster name={alles.bereich.capes} art="capes" karten={karten} gewaehlt={gewaehlt} waehlen={waehlen} />
        {problem && !werte.galerie && (
          <p className="shopsatz" role="status">
            {t.offline}{" "}
            <button type="button" className="textknopf" onClick={() => void neuLaden("galerie")}>
              {alles.nochmal}
            </button>
          </p>
        )}
        <div className="shopkasten" data-unten>
          <div>
            <h2>{t.selbst}</h2>
            <p>{t.selbstText}</p>
          </div>
          <Knopf symbol={<Brush aria-hidden />} onClick={() => oeffnen({ art: "editor", cape: null })}>
            {t.malen}
          </Knopf>
        </div>
      </>
    );
  }
  if (reiter === "pruefen") {
    return capes.length ? (
      <>
        <p className="shopsatz">{t.pruefen.text}</p>
        <Raster name={t.pruefen.reiter} art="capes" karten={karten} gewaehlt={gewaehlt} waehlen={waehlen} />
      </>
    ) : (
      <Zustand titel={t.pruefen.leer} text={t.pruefen.leerText} />
    );
  }
  if (!werte[quelle]) return problem ? <Zustand fehler titel={problem.titel} text={problem.text} knoepfe={nochmal} /> : <Zustand laedt titel={t.laedt} />;

  if (reiter === "galerie") {
    return capes.length ? (
      <>
        <p className="shopsatz">{t.galerieText}</p>
        <Raster name={t.galerie} art="capes" karten={karten} gewaehlt={gewaehlt} waehlen={waehlen} />
      </>
    ) : (
      <Zustand titel={t.galerieLeer} text={t.galerieLeerText} knoepfe={<Knopf onClick={() => oeffnen({ art: "editor", cape: null })}>{t.malen}</Knopf>} />
    );
  }

  const machen = (
    <>
      <Knopf symbol={<Brush aria-hidden />} onClick={() => oeffnen({ art: "editor", cape: null })}>
        {t.malen}
      </Knopf>
      <Knopf symbol={<FolderOpen aria-hidden />} laedt={arbeitet === "cape-neu"} onClick={() => void bildHolen()}>
        {t.holen}
      </Knopf>
      <Knopf stufe="still" symbol={<FileDown aria-hidden />} laedt={arbeitet === "vorlage"} onClick={() => void vorlage()}>
        {t.vorlage}
      </Knopf>
    </>
  );
  return (
    <>
      {capes.length ? (
        <>
          <div className="capeleiste">{machen}</div>
          <Raster name={t.eigene} art="capes" karten={karten} gewaehlt={gewaehlt} waehlen={waehlen} />
        </>
      ) : (
        <Zustand titel={t.leer} text={t.leerText} knoepfe={machen} />
      )}
      <p className="shopsatz capemasse">
        {t.masse}.{" "}
        <button type="button" className="textknopf" onClick={() => oeffnen({ art: "regeln" })}>
          {t.regeln}
        </button>
      </p>
    </>
  );
}

export async function anziehen(c: Capewahl) {
  await tun("cape", async () => {
    const t = texte().shopSeite;
    if (c.galerie) await befehle.galerie_uebernehmen({ bild: c.galerie.bild, waehlen: true });
    else await befehle.salamicape_waehlen({ cape: c.eigen ? c.eigen.id : c.id || null });
    await neuLaden("sammlung");
    melden("gut", c.id ? t.capes.angezogen(c.name) : t.capes.ausgezogen, useDaten.getState().laeufe.length ? t.imSpiel : undefined);
  });
}

async function uebernehmen(c: Capewahl) {
  await tun("uebernehmen", async () => {
    if (!c.galerie) return;
    await befehle.galerie_uebernehmen({ bild: c.galerie.bild, waehlen: false });
    await neuLaden("sammlung");
    melden("gut", texte().shopSeite.capes.uebernommen);
  });
}

export function Capeschild({ cape: c, oeffnen }: { cape: Capewahl; oeffnen: Oeffnen }) {
  const t = useT().shopSeite;
  const { ruecken, arbeitet } = useShop();
  const angemeldet = useAngemeldet();
  const { eigen, galerie: g } = c;
  const kaufbar = useShop((s) => s.werte.katalog?.shop.find((x) => x.type === "cape" && x.reward === c.gesperrt));
  const kaputt = !!eigen && !eigen.bild;
  if (c.wartend) return <Pruefschild cape={c} wartend={c.wartend} oeffnen={oeffnen} />;
  const einzureichen = eigen && !kaputt && ["nicht_eingereicht", "abgelehnt"].includes(eigen.pruefung.stand);
  return (
    <Schild titel={c.name}>
      {c.umhang && (
        <Umschalter
          name={t.capes.ansicht}
          wert={ruecken}
          liste={[
            { wert: "umhang", text: t.capes.umhang },
            { wert: "elytra", text: t.capes.elytra },
          ]}
          aendern={(r) => useShop.setState({ ruecken: r })}
        />
      )}
      {kaputt ? (
        <p>{t.capes.kaputt}</p>
      ) : eigen ? (
        <Pruefung cape={eigen} />
      ) : c.gesperrt ? (
        kaufbar ? (
          <Kauf teil={kaufbar} />
        ) : (
          <p>{t.capes.gesperrt}</p>
        )
      ) : (
        <p>{c.id === "" ? t.capes.keinsText : g && !g.offiziell ? t.capes.traeger(g.traeger) : t.capes.alleSehen}</p>
      )}
      <div className="schild-knoepfe">
        {!kaputt &&
          !c.gesperrt &&
          (!angemeldet ? (
            <Knopf stufe="haupt" className="schild-knopf" onClick={anmelden}>
              {t.anmelden}
            </Knopf>
          ) : c.an ? (
            c.id !== "" && (
              <Knopf className="schild-knopf" laedt={arbeitet === "cape"} onClick={() => void anziehen({ ...c, id: "", eigen: undefined, galerie: undefined })}>
                {t.capes.ausziehen}
              </Knopf>
            )
          ) : (
            <Knopf stufe="haupt" className="schild-knopf" laedt={arbeitet === "cape"} onClick={() => void anziehen(c)}>
              {c.id === "" ? t.capes.ausziehen : t.capes.anziehen}
            </Knopf>
          ))}
        {eigen && (
          <>
            {einzureichen && (
              <Knopf className="schild-knopf" onClick={() => (angemeldet ? oeffnen({ art: "einreichen", cape: eigen }) : anmelden())}>
                {t.capes.einreichen}
              </Knopf>
            )}
            <Mehr cape={eigen} oeffnen={oeffnen} />
          </>
        )}
        {g && !g.offiziell && (
          <>
            <Knopf symbol={<FolderPlus aria-hidden />} disabled={!!g.eigenes} laedt={arbeitet === "uebernehmen"} onClick={() => void uebernehmen(c)}>
              {g.eigenes ? t.capes.schonDa : t.capes.uebernehmen}
            </Knopf>
            <Knopf stufe="still" symbol={<Flag aria-hidden />} onClick={() => (angemeldet ? oeffnen({ art: "melden", cape: c }) : anmelden())}>
              {t.capes.melden}
            </Knopf>
          </>
        )}
      </div>
    </Schild>
  );
}

async function annehmen(bild: string) {
  await tun("annehmen", async () => {
    try {
      await befehle.cape_annehmen({ bild });
      melden("gut", texte().shopSeite.capes.pruefen.angenommen);
    } finally {
      // Auch nach einem Fehler: Vielleicht hat schon jemand anders entschieden.
      await neuLaden("pruefliste");
    }
  });
}

/** Was ein Prüfer über ein eingereichtes Cape entscheidet */
function Pruefschild({ cape, wartend, oeffnen }: { cape: Capewahl; wartend: Wartend; oeffnen: Oeffnen }) {
  const t = useT().shopSeite.capes;
  const { ruecken, arbeitet } = useShop();
  const sprache = useAnsicht((a) => a.sprache);
  const wann = new Intl.DateTimeFormat(sprache, { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }).format(wartend.seit);
  return (
    <Schild titel={cape.name}>
      <Umschalter
        name={t.ansicht}
        wert={ruecken}
        liste={[
          { wert: "umhang", text: t.umhang },
          { wert: "elytra", text: t.elytra },
        ]}
        aendern={(r) => useShop.setState({ ruecken: r })}
      />
      <p>
        {t.pruefen.seit(wann)}{" "}
        <button type="button" className="textknopf" onClick={() => oeffnen({ art: "regeln" })}>
          {t.regeln}
        </button>
      </p>
      <div className="schild-knoepfe">
        <Knopf stufe="haupt" className="schild-knopf" symbol={<Check aria-hidden />} laedt={arbeitet === "annehmen"} onClick={() => void annehmen(wartend.bild)}>
          {t.pruefen.annehmen}
        </Knopf>
        <Knopf className="schild-knopf" symbol={<X aria-hidden />} onClick={() => oeffnen({ art: "ablehnen", cape: wartend })}>
          {t.pruefen.ablehnen}
        </Knopf>
      </div>
    </Schild>
  );
}

function Pruefung({ cape }: { cape: EigenesCape }) {
  const t = useT().shopSeite.capes;
  const { stand, grund } = cape.pruefung;
  return (
    <div className="pruefstand" data-stand={stand}>
      <b>{t.stand[stand]}</b>
      {grund && <p>{t.grund(grund)}</p>}
      <p>{t.standText[stand]}</p>
    </div>
  );
}

function Mehr({ cape, oeffnen }: { cape: EigenesCape; oeffnen: Oeffnen }) {
  const t = useT().shopSeite.capes;
  const [an, setAn] = useState<Stelle | null>(null);
  return (
    <>
      <Knopf aria-haspopup="menu" aria-expanded={an !== null} onClick={(e) => setAn(an ? null : stelleVon(e.currentTarget))}>
        {t.mehr}
        <ChevronDown aria-hidden />
      </Knopf>
      {an && (
        <Menue
          name={t.mehr}
          an={an}
          zu={() => setAn(null)}
          punkte={[
            // Bewegte Capes lassen sich nicht malen, der Editor kennt nur ein Bild.
            ...(cape.bild && !cape.bewegung ? [{ id: "editor", text: t.bearbeiten, symbol: <Pencil aria-hidden />, tun: () => oeffnen({ art: "editor", cape }) }] : []),
            { id: "name", text: t.umbenennen, symbol: <Type aria-hidden />, tun: () => oeffnen({ art: "umbenennen", cape }) },
            { id: "loeschen", text: t.loeschen, symbol: <Trash2 aria-hidden />, gefahr: true, abgesetzt: true, tun: () => oeffnen({ art: "loeschen", cape }) },
          ]}
        />
      )}
    </>
  );
}
