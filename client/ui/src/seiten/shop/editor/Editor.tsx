import { Brush, Eraser, FlipHorizontal2, Layers, PaintBucket, Pipette, Redo2, Trash2, Undo2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Dialog, Rueckfrage } from "../../../bausteine/Dialog";
import { Knopf, Symbolknopf } from "../../../bausteine/Knopf";
import { Auswahl } from "../../../bausteine/Menue";
import { Umschalter } from "../../../bausteine/Schalter";
import { Zustand } from "../../../bausteine/Zustand";
import { befehle } from "../../../bruecke/befehle";
import { bildVomEigenenCape, type EigenesCape } from "../../../bruecke/dienste";
import { bildLaden, leinwand } from "../../../skin3d/textur";
import { useBeschaeftigt } from "../../../speicher/beschaeftigt";
import { melden } from "../../../speicher/meldungen";
import { useT } from "../../../sprache";
import type { Aussehen3d } from "../drei/bilder";
import { Buehne } from "../drei/Buehne";
import type { Rueckenart } from "../drei/puppe";
import { hin, neuLaden, tun, useAngemeldet, useShop } from "../useShop";
import { alsHex, ausHex, Blatt, LEER, neuesBild, type Bild, type Farbe } from "./malen";
import { Malflaeche, type Ausschnitt, type Werkzeug } from "./Malflaeche";
import "../../../stil/shop-editor.css";

const FEINHEITEN = [64, 128, 256, 512];
const DICKEN = [1, 2, 4, 8];
const HOECHSTENS = 4 * 1024 * 1024;
/** Reihenweise: Grau, dann warm nach kalt, je dunkel und hell; dazwischen Salami */
const PALETTE = (
  "#1b1716 #4a4240 #8d8581 #cfc7c0 #fff6ea #5a3a26 #9a6a43 #e2bd92 " +
  "#6e1414 #a8231f #d0362f #f28882 #b5521b #ef8a2c #f0c93a #fbf08f " +
  "#1f4a26 #2f8a3e #6cc24a #bfe88a #12474b #1f8f94 #57d3cf #b8f3ea " +
  "#17255c #2c56c8 #58a0f5 #b9dcff #3c1a5e #7b3bbd #c07bea #ff9fd0"
).split(" ");
const WERKZEUGE: { wert: Werkzeug; taste: string; Symbol: typeof Brush }[] = [
  { wert: "stift", taste: "b", Symbol: Brush },
  { wert: "radierer", taste: "e", Symbol: Eraser },
  { wert: "fuellen", taste: "f", Symbol: PaintBucket },
  { wert: "pipette", taste: "i", Symbol: Pipette },
];

async function oeffnen(cape: EigenesCape): Promise<Bild> {
  const b = await bildLaden(bildVomEigenenCape(cape.id));
  // Bilder aus Vektoren haben krumme Maße; eigene Capes sind immer ein Vielfaches von 64.
  const breite = Math.max(64, Math.round(b.width / 64) * 64);
  const [, c] = leinwand(breite, breite / 2);
  c.drawImage(b, 0, 0, breite, breite / 2);
  return { breite, hoehe: breite / 2, punkte: c.getImageData(0, 0, breite, breite / 2).data };
}

/** Als PNG, Base64 ohne `data:`; `null`: zu groß */
async function verpacken(b: Bild): Promise<string | null> {
  const [l, c] = leinwand(b.breite, b.hoehe);
  c.putImageData(new ImageData(b.punkte, b.breite, b.hoehe), 0, 0);
  const blob = await new Promise<Blob | null>((fertig) => l.toBlob(fertig, "image/png"));
  if (!blob || blob.size > HOECHSTENS) return null;
  return l.toDataURL("image/png").split(",")[1] ?? null;
}

interface EditorProps {
  /** `null`: ein neues */
  cape: EigenesCape | null;
  aussehen: Aussehen3d;
  zu: () => void;
}

export default function Editor({ cape, aussehen, zu }: EditorProps) {
  const t = useT().shopSeite.editor;
  const [blatt, setBlatt] = useState<Blatt | null>(() => (cape ? null : new Blatt(neuesBild(128))));
  const [kaputt, setKaputt] = useState(false);
  const titel = cape ? t.aendern(cape.name) : t.neu;

  useEffect(() => {
    if (!cape) return;
    let da = true;
    oeffnen(cape).then(
      (b) => da && setBlatt(new Blatt(b)),
      () => da && setKaputt(true),
    );
    return () => {
      da = false;
    };
  }, [cape]);

  if (blatt) return <Malen blatt={blatt} titel={titel} cape={cape} aussehen={aussehen} zu={zu} />;
  return (
    <Dialog titel={titel} zu={zu} breit>
      {kaputt ? <Zustand fehler titel={t.nichtLesbar} text={t.nichtLesbarText} /> : <Zustand laedt titel={t.laedt} />}
    </Dialog>
  );
}

function Malen({ blatt, titel, cape, aussehen, zu }: EditorProps & { blatt: Blatt; titel: string }) {
  const alles = useT().shopSeite;
  const t = alles.editor;
  const [werkzeug, setWerkzeug] = useState<Werkzeug>("stift");
  const [farbe, setFarbe] = useState("#d0362f");
  const [eigene, setEigene] = useState<string[]>([]);
  const [dicke, setDicke] = useState(1);
  const [spiegeln, setSpiegeln] = useState(false);
  const [flaechen, setFlaechen] = useState(false);
  const [ausschnitt, setAusschnitt] = useState<Ausschnitt>("umhang");
  const [name, setName] = useState(cape?.name ?? "");
  const [tragen, setTragen] = useState(true);
  const [fragt, setFragt] = useState(false);
  const angemeldet = useAngemeldet();
  const speichert = useShop((s) => s.arbeitet === "speichern");
  const stand = useSyncExternalStore(blatt.hoeren, () => blatt.stand);
  const leer = useMemo(() => {
    void stand;
    return blatt.leer;
  }, [blatt, stand]);

  useBeschaeftigt("cape", blatt.geaendert || name !== (cape?.name ?? ""));
  const schliessen = () => (speichert ? undefined : blatt.geaendert ? setFragt(true) : zu());

  // Die Tasten gelten im ganzen Dialog, nur nicht beim Schreiben und nicht unter der Rückfrage.
  useEffect(() => {
    if (fragt) return;
    const taste = (e: KeyboardEvent) => {
      const ziel = e.target as Element;
      if (e.altKey || ziel.closest('input:not([type="checkbox"]), textarea, [role="menu"]')) return;
      const k = e.key.toLowerCase();
      if (e.ctrlKey || e.metaKey) {
        if (k === "z" && !e.shiftKey) blatt.zurueck();
        else if (k === "y" || (k === "z" && e.shiftKey)) blatt.vor();
        else return;
      } else {
        const w = WERKZEUGE.find((x) => x.taste === k);
        if (w) setWerkzeug(w.wert);
        else if (k === "m") setSpiegeln((s) => !s);
        else return;
      }
      e.preventDefault();
    };
    window.addEventListener("keydown", taste);
    return () => window.removeEventListener("keydown", taste);
  }, [blatt, fragt]);

  const nehmen = useCallback((f: Farbe) => {
    if (!f[3]) return setWerkzeug("radierer");
    setFarbe(alsHex(f));
    setWerkzeug("stift");
  }, []);
  const eigeneNehmen = (h: string) => {
    setFarbe(h);
    if (werkzeug !== "fuellen") setWerkzeug("stift");
  };
  const merken = (h: string) => setEigene((l) => (PALETTE.includes(h) || l.includes(h) ? l : [h, ...l].slice(0, 8)));

  const speichern = async () => {
    const neu = await tun("speichern", async () => {
      const png = await verpacken(blatt.bild);
      if (!png) {
        melden("fehler", t.zuGross);
        return null;
      }
      const c = await befehle.salamicape_hinzufuegen({ quelle: { art: "gemalt", png }, name: name.trim() || t.meinCape, ersetzt: cape?.id ?? null });
      // Das überarbeitete bleibt von selbst angelegt; misslingt das Anziehen, ist das Bild trotzdem sicher.
      if (!cape && tragen && angemeldet) await befehle.salamicape_waehlen({ cape: c.id }).catch(() => {});
      await neuLaden("sammlung");
      return c;
    });
    if (!neu) return;
    hin({ bereich: "capes", capes: "eigene", wahl: `eigen:${neu.id}` });
    melden("gut", t.gespeichert(neu.name));
    zu();
  };

  const breiten = FEINHEITEN.includes(blatt.bild.breite) ? FEINHEITEN : [...FEINHEITEN, blatt.bild.breite].sort((a, b) => a - b);
  const breitentext = (b: number) => (t.rasterWert[b] ? `${t.rasterWert[b]} (${b} × ${b / 2})` : `${b} × ${b / 2}`);

  return (
    <Dialog
      titel={titel}
      zu={schliessen}
      breit
      fuss={
        <>
          <label className="editor-name">
            <span>{alles.capes.name}</span>
            <input value={name} maxLength={40} placeholder={t.meinCape} onChange={(e) => setName(e.target.value)} autoComplete="off" spellCheck={false} />
          </label>
          {!cape && angemeldet ? (
            <label className="editor-tragen">
              <input type="checkbox" checked={tragen} onChange={(e) => setTragen(e.target.checked)} />
              {t.tragen}
            </label>
          ) : (
            cape && cape.pruefung.stand !== "nicht_eingereicht" && <small className="editor-tragen">{t.neuPruefen}</small>
          )}
          <Knopf stufe="haupt" disabled={leer || (!!cape && !blatt.geaendert)} laedt={speichert} data-hinweis={leer ? t.leer : undefined} onClick={() => void speichern()}>
            {t.speichern}
          </Knopf>
        </>
      }
    >
      <div className="editor">
        <div className="editor-werkzeuge" role="toolbar" aria-label={t.werkzeuge}>
          {WERKZEUGE.map(({ wert, Symbol, taste }) => (
            <Symbolknopf key={wert} name={t[wert]} gedrueckt={werkzeug === wert} aria-keyshortcuts={taste} onClick={() => setWerkzeug(wert)}>
              <Symbol />
            </Symbolknopf>
          ))}
          <hr />
          <Symbolknopf name={t.spiegeln} gedrueckt={spiegeln} aria-keyshortcuts="m" disabled={ausschnitt === "elytra"} onClick={() => setSpiegeln(!spiegeln)}>
            <FlipHorizontal2 />
          </Symbolknopf>
          <Symbolknopf name={t.flaechen} gedrueckt={flaechen} onClick={() => setFlaechen(!flaechen)}>
            <Layers />
          </Symbolknopf>
          <hr />
          <Symbolknopf name={t.zurueck} aria-keyshortcuts="Control+z" disabled={!blatt.kannZurueck} onClick={() => blatt.zurueck()}>
            <Undo2 />
          </Symbolknopf>
          <Symbolknopf name={t.vor} aria-keyshortcuts="Control+y" disabled={!blatt.kannVor} onClick={() => blatt.vor()}>
            <Redo2 />
          </Symbolknopf>
          <Symbolknopf name={t.leeren} disabled={leer} onClick={() => blatt.leeren()}>
            <Trash2 />
          </Symbolknopf>
        </div>

        <div className="editor-mitte">
          <div className="editor-kopf">
            <Umschalter
              name={t.ausschnitt}
              wert={ausschnitt}
              liste={(["umhang", "elytra", "alles"] as const).map((a) => ({ wert: a, text: t.ansicht[a] }))}
              aendern={setAusschnitt}
            />
            <Auswahl
              name={t.raster}
              text={t.rasterWert[blatt.bild.breite] ?? `${blatt.bild.breite}`}
              punkte={breiten.map((b) => ({ id: String(b), text: breitentext(b), gewaehlt: b === blatt.bild.breite, tun: () => blatt.feinheit(b) }))}
            />
            <Umschalter
              name={t.dicke}
              wert={String(dicke)}
              liste={DICKEN.map((d) => ({ wert: String(d), text: t.dickeWert(d), nurSymbol: true, symbol: <i className="editor-punkt" style={{ width: 4 + d * 1.6, height: 4 + d * 1.6 }} /> }))}
              aendern={(d) => setDicke(Number(d))}
            />
          </div>
          <Malflaeche blatt={blatt} stand={stand} werkzeug={werkzeug} farbe={werkzeug === "radierer" ? LEER : ausHex(farbe)} dicke={dicke} spiegeln={spiegeln} flaechen={flaechen} ausschnitt={ausschnitt} nehmen={nehmen} />
          <p className="editor-tipp">{ausschnitt === "elytra" ? t.elytraText : t.aussenText}</p>
        </div>

        <div className="editor-rechts">
          <fieldset className="editor-farben">
            <legend>
              {t.farben}
              <label className="editor-eigene" style={{ background: farbe }} data-hinweis={t.eigeneFarbe}>
                <input type="color" aria-label={t.eigeneFarbe} value={farbe} onChange={(e) => eigeneNehmen(e.target.value)} onBlur={(e) => merken(e.target.value)} />
              </label>
            </legend>
            <div>
              {[...PALETTE, ...eigene].map((h) => (
                <button key={h} type="button" aria-label={t.farbname(h)} aria-pressed={h === farbe && werkzeug !== "radierer"} style={{ background: h }} onClick={() => eigeneNehmen(h)} />
              ))}
            </div>
          </fieldset>
          <Vorschau blatt={blatt} stand={stand} aussehen={aussehen} ruecken={ausschnitt === "elytra" ? "elytra" : "umhang"} />
        </div>
      </div>
      {fragt && (
        <Rueckfrage titel={t.verwerfen} ja={t.verwerfenJa} gefahr bestaetigen={zu} zu={() => setFragt(false)}>
          <p>{t.verwerfenText}</p>
        </Rueckfrage>
      )}
    </Dialog>
  );
}

/** Dieselben Bildpunkte an der Figur; folgt dem gewählten Ausschnitt, bis man selbst umschaltet. */
function Vorschau({ blatt, stand, aussehen, ruecken }: { blatt: Blatt; stand: number; aussehen: Aussehen3d; ruecken: Rueckenart }) {
  const t = useT().shopSeite;
  const [wunsch, setWunsch] = useState<{ bei: Rueckenart; art: Rueckenart } | null>(null);
  const art = wunsch?.bei === ruecken ? wunsch.art : ruecken;
  const flaeche = useRef<HTMLCanvasElement | null>(null);
  const [gemalt, setGemalt] = useState<{ flaeche: HTMLCanvasElement; stand: number } | undefined>();
  const { breite, hoehe } = blatt.bild;
  useEffect(() => {
    const bild = requestAnimationFrame(() => {
      if (flaeche.current?.width !== breite) [flaeche.current] = leinwand(breite, hoehe);
      flaeche.current.getContext("2d")?.putImageData(new ImageData(blatt.bild.punkte, breite, hoehe), 0, 0);
      setGemalt({ flaeche: flaeche.current, stand });
    });
    return () => cancelAnimationFrame(bild);
  }, [blatt, stand, breite, hoehe]);
  return (
    <div className="editor-vorschau">
      <div className="auf-band">
        <Buehne name={t.figur(t.editor.vorschau)} aussehen={aussehen} aufstellung={{ stuecke: [], umhang: null, ruecken: art, emote: null, mini: null, blick: { art: "cape" } }} gemalt={gemalt} />
      </div>
      <Umschalter
        name={t.editor.vorschau}
        wert={art}
        liste={[
          { wert: "umhang", text: t.capes.umhang },
          { wert: "elytra", text: t.capes.elytra },
        ]}
        aendern={(a) => setWunsch({ bei: ruecken, art: a })}
      />
    </div>
  );
}
