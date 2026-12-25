import { Ban, Check, CircleAlert, CirclePlus, FolderPlus, Pencil, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Suche } from "../../bausteine/Feld";
import { Knopf, Symbolknopf } from "../../bausteine/Knopf";
import { Umschalter } from "../../bausteine/Schalter";
import { Zustand } from "../../bausteine/Zustand";
import { befehle } from "../../bruecke/befehle";
import { hoere } from "../../bruecke/ereignisse";
import type { Arme, Aussehen, Cape, Datei, Fehler, Skin } from "../../bruecke/typen";
import { Scheibe } from "../../scheibe/Scheibe";
import { METZGER, skinMalen } from "../../skin3d/beispiel";
import { Skinfigur } from "../../skin3d/Skinfigur";
import { capebild, vorschaubild } from "../../skin3d/vorschau";
import { setzen, useAnsicht } from "../../speicher/ansicht";
import { alsFehler } from "../../speicher/daten";
import { melden } from "../../speicher/meldungen";
import { fragen } from "../../speicher/start";
import { useT } from "../../sprache";
import { namensstufe } from "../gemeinsam";
import { Bearbeiten, Hinzufuegen, Loeschen } from "./Skindialoge";
import { FREMD, useSkins } from "./useSkins";

/** Kennung für „kein Cape“ */
const OHNE = "";
type Offen = { art: "neu"; datei?: Datei } | { art: "aendern" | "loeschen"; skin: Skin };

export default function Skins() {
  const t = useT().dialogSeiten.skins;
  const s = useSkins();
  const gemerkt = useAnsicht((a) => a.skin);
  const [reiter, setReiter] = useState<"skins" | "capes">("skins");
  const [suche, setSuche] = useState("");
  const [capeWahl, setCapeWahl] = useState<string | null>(null);
  const [offen, setOffen] = useState<Offen | null>(null);
  const [laedt, setLaedt] = useState(false);
  const [fehler, setFehler] = useState<Fehler | null>(null);
  const [standard] = useState(() => skinMalen(METZGER));

  const { aussehen, getragen } = s;
  const alle = useMemo<Skin[]>(() => {
    const liste = s.skins ?? [];
    if (!s.skins || getragen !== FREMD || !aussehen) return liste;
    return [{ id: FREMD, name: s.konto?.name ?? "", arme: aussehen.arme, bild: aussehen.skin }, ...liste];
  }, [s.skins, s.konto, getragen, aussehen]);
  const text = suche.trim().toLowerCase();
  const treffer = text ? alle.filter((k) => k.name.toLowerCase().includes(text)) : alle;
  const skin = alle.find((k) => k.id === gemerkt) ?? alle.find((k) => k.id === getragen) ?? alle[0] ?? null;

  const capes = aussehen?.capes ?? [];
  const angelegt = capes.find((c) => c.aktiv)?.id ?? OHNE;
  const capeId = capeWahl !== null && (capeWahl === OHNE || capes.some((c) => c.id === capeWahl)) ? capeWahl : angelegt;
  const cape = capes.find((c) => c.id === capeId) ?? null;

  useEffect(() => {
    const ab = hoere("ablage", (a) => {
      const d = a.dateien.find((x) => x.art === "skin");
      if (a.art === "abgelegt" && d && !document.querySelector("dialog[open]")) setOffen({ art: "neu", datei: d });
    });
    return () => void ab.then((abmelden) => abmelden());
  }, []);

  const waehlen = (id: string) => {
    setzen({ skin: id });
    setFehler(null);
  };
  const aendern = async (auftrag: () => Promise<Aussehen>, danach: string) => {
    setLaedt(true);
    setFehler(null);
    try {
      s.aussehenSetzen(await auftrag());
      setCapeWahl(null);
      melden("gut", danach);
    } catch (e) {
      const f = alsFehler(e);
      if (f.code === "neuanmeldung_noetig" || f.code === "kein_konto") anmelden();
      else if (!f.abbruch) setFehler(f);
    }
    setLaedt(false);
  };
  const tragen = (k: Skin) => {
    if (k.id === getragen || k.id === FREMD || laedt) return;
    if (!s.angemeldet) return anmelden();
    void aendern(() => befehle.skin_tragen({ skin: k.id }), t.getragenFertig(k.name));
  };
  const anmelden = () => fragen(s.konto ? { art: "anmelden", grund: "abgelaufen", name: s.konto.name } : { art: "anmelden", grund: "wunsch" });
  const aufheben = async () => {
    if (!s.konto) return;
    setLaedt(true);
    try {
      const neu = await befehle.skin_hinzufuegen({ quelle: { art: "spieler", spieler: s.konto.id }, name: null, arme: null });
      await s.sammlungLaden();
      waehlen(neu.id);
      melden("gut", t.aufgehoben);
    } catch (e) {
      setFehler(alsFehler(e));
    }
    setLaedt(false);
  };

  const bild = skin?.bild ?? standard;
  const arme: Arme = skin?.arme ?? "classic";
  const beiCapes = reiter === "capes";

  return (
    <div className="skinseite">
      <header className="flachband auf-band">
        <h1>{t.titel}</h1>
        {!beiCapes && (s.skins?.length ?? 0) > 0 && <Suche name={t.suchen} wert={suche} aendern={setSuche} />}
      </header>
      <div className="skinbuehne auf-band">
        <Scheibe />
        <Skinfigur name={t.figur(skin?.name ?? t.standard)} bild={bild} arme={arme} cape={cape?.bild} hinten={beiCapes} />
        <p className="skinhinweis">{t.drehen}</p>
      </div>
      <section className="skinblatt">
        <div className="skinkopf">
          {beiCapes ? (
            <>
              <h2 className="riese" data-stufe={namensstufe(cape?.name ?? t.keinCape)}>
                {cape?.name ?? t.keinCape}
              </h2>
              <p>
                {t.capeVon}. {t.capeSpiel}
              </p>
              {aussehen && (
                <div className="skinknoepfe">
                  {capeId === angelegt ? (
                    <Getragen text={cape ? t.traegst : t.traegstKeins} />
                  ) : (
                    <Knopf
                      stufe="haupt"
                      gross
                      laedt={laedt}
                      onClick={() => void aendern(() => befehle.cape_waehlen({ cape: capeId || null }), cape ? t.capeFertig(cape.name) : t.capeAbFertig)}
                    >
                      {cape ? t.capeAnlegen : t.capeAblegen}
                    </Knopf>
                  )}
                </div>
              )}
            </>
          ) : (
            <>
              <h2 className="riese" data-stufe={namensstufe(skin?.name ?? t.standard)}>
                {skin?.name ?? (s.skins ? t.standard : t.titel)}
              </h2>
              <p>{skin ? (skin.arme === "slim" ? t.armeSchmalLang : t.armeNormalLang) : s.skins ? t.leerText : " "}</p>
              <div className="skinknoepfe">
                {!skin ? (
                  s.skins && (
                    <Knopf stufe="haupt" gross symbol={<CirclePlus aria-hidden />} onClick={() => setOffen({ art: "neu" })}>
                      {t.neu}
                    </Knopf>
                  )
                ) : skin.id === getragen ? (
                  <Getragen text={t.traegst} />
                ) : s.angemeldet ? (
                  <Knopf stufe="haupt" gross laedt={laedt} onClick={() => tragen(skin)}>
                    {t.tragen}
                  </Knopf>
                ) : (
                  <Knopf stufe="haupt" gross onClick={anmelden}>
                    {t.anmeldenTragen}
                  </Knopf>
                )}
                {skin?.id === FREMD && (
                  <Knopf symbol={<FolderPlus aria-hidden />} laedt={laedt} onClick={() => void aufheben()}>
                    {t.aufheben}
                  </Knopf>
                )}
                {skin && skin.id !== FREMD && (
                  <>
                    <Symbolknopf name={t.aendern(skin.name)} onClick={() => setOffen({ art: "aendern", skin })}>
                      <Pencil />
                    </Symbolknopf>
                    <Symbolknopf name={t.loeschenName(skin.name)} onClick={() => setOffen({ art: "loeschen", skin })}>
                      <Trash2 />
                    </Symbolknopf>
                  </>
                )}
              </div>
            </>
          )}
          {fehler && (
            <div className="fehlerkasten" role="alert">
              <CircleAlert aria-hidden />
              <div>
                <b>{fehler.code === "gebremst" ? t.gebremst : fehler.titel}</b>
                <p>{fehler.code === "gebremst" ? `${fehler.titel} ${fehler.text}` : fehler.text}</p>
              </div>
            </div>
          )}
          {!fehler && aussehen?.veraltet && <p className="skinnotiz">{t.veraltet}</p>}
          {!fehler && !beiCapes && s.aussehenFehler && (
            <p className="skinnotiz">
              {s.aussehenFehler.titel}{" "}
              <button type="button" className="textknopf" onClick={() => void s.aussehenLaden()}>
                {t.nochmal}
              </button>
            </p>
          )}
        </div>

        <Umschalter
          name={t.bereich}
          wert={reiter}
          liste={[
            { wert: "skins", text: t.reiterSkins, anzahl: s.skins?.length },
            { wert: "capes", text: t.reiterCapes, anzahl: aussehen ? capes.length : undefined },
          ]}
          aendern={(r) => {
            setReiter(r);
            setFehler(null);
          }}
        />

        {beiCapes ? (
          !s.angemeldet ? (
            <Zustand titel={t.capesAbgemeldet} text={t.capesAbgemeldetText} knoepfe={<Knopf onClick={anmelden}>{t.anmelden}</Knopf>} />
          ) : s.aussehenFehler && !aussehen ? (
            <Zustand fehler titel={s.aussehenFehler.titel} text={s.aussehenFehler.text} knoepfe={<Knopf onClick={() => void s.aussehenLaden()}>{t.nochmal}</Knopf>} />
          ) : !aussehen ? (
            <Zustand laedt titel={t.laedtCapes} />
          ) : !capes.length ? (
            <Zustand titel={t.keineCapes} text={t.keineCapesText} />
          ) : (
            <ul className="skinraster" data-art="capes">
              {[{ id: OHNE, name: t.keinCape, aktiv: !angelegt, bild: null } as Cape, ...capes].map((c) => (
                <li key={c.id}>
                  <Karte name={c.name} gewaehlt={c.id === capeId} an={c.id === angelegt} zeichnen={c.bild ? capebild(c.bild) : null} waehlen={() => setCapeWahl(c.id)} />
                </li>
              ))}
            </ul>
          )
        ) : s.fehler && !s.skins ? (
          <Zustand fehler titel={s.fehler.titel} text={s.fehler.text} knoepfe={<Knopf onClick={() => void s.sammlungLaden()}>{t.nochmal}</Knopf>} />
        ) : !s.skins ? (
          <Zustand laedt titel={t.laedt} />
        ) : text && !treffer.length ? (
          <Zustand titel={t.keineTreffer} text={t.keineTrefferText(suche.trim())} knoepfe={<Knopf onClick={() => setSuche("")}>{t.sucheLeeren}</Knopf>} />
        ) : (
          <ul className="skinraster">
            {!text && (
              <li>
                <button type="button" className="skinkarte" data-neu onClick={() => setOffen({ art: "neu" })}>
                  <span className="skinkarte-bild">
                    <CirclePlus aria-hidden />
                  </span>
                  <b>{t.neu}</b>
                </button>
              </li>
            )}
            {treffer.map((k) => (
              <li key={k.id}>
                <Karte
                  name={k.id === FREMD ? t.aktuell : k.name}
                  gewaehlt={k.id === skin?.id}
                  an={k.id === getragen}
                  zeichnen={k.bild ? vorschaubild(k.bild, k.arme) : null}
                  waehlen={() => waehlen(k.id)}
                  doppelt={() => tragen(k)}
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      {offen?.art === "neu" && (
        <Hinzufuegen
          key={offen.datei?.datei}
          start={offen.datei}
          zu={() => setOffen(null)}
          fertig={(neu) => {
            setOffen(null);
            setSuche("");
            setReiter("skins");
            void s.sammlungLaden().then(() => waehlen(neu.id));
          }}
        />
      )}
      {offen?.art === "aendern" && (
        <Bearbeiten
          skin={offen.skin}
          zu={() => setOffen(null)}
          fertig={() => {
            setOffen(null);
            void s.sammlungLaden();
          }}
        />
      )}
      {offen?.art === "loeschen" && (
        <Loeschen
          skin={offen.skin}
          getragen={offen.skin.id === getragen}
          zu={() => setOffen(null)}
          fertig={() => {
            melden("gut", t.geloescht(offen.skin.name));
            setOffen(null);
            void s.sammlungLaden();
          }}
        />
      )}
    </div>
  );
}

const Getragen = ({ text }: { text: string }) => (
  <span className="skingetragen">
    <Check aria-hidden />
    {text}
  </span>
);

interface KarteProps {
  name: string;
  gewaehlt: boolean;
  /** wird gerade getragen */
  an: boolean;
  zeichnen: Promise<string> | null;
  waehlen: () => void;
  doppelt?: () => void;
}

function Karte({ name, gewaehlt, an, zeichnen, waehlen, doppelt }: KarteProps) {
  const t = useT().dialogSeiten.skins;
  const [bild, setBild] = useState<string | null>(null);
  useEffect(() => {
    let da = true;
    zeichnen?.then((b) => da && setBild(b)).catch(() => {});
    return () => {
      da = false;
    };
  }, [zeichnen]);
  return (
    <button type="button" className="skinkarte" aria-pressed={gewaehlt} onClick={waehlen} onDoubleClick={doppelt}>
      <span className="skinkarte-bild">{!zeichnen ? <Ban aria-hidden /> : bild && <img src={bild} alt="" draggable={false} />}</span>
      {an && <Check className="skinkarte-haken" aria-label={t.traegst} />}
      <b>{name}</b>
    </button>
  );
}
