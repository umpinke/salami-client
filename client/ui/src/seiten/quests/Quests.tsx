import { Clock, RotateCw, ShieldCheck, Smartphone } from "lucide-react";
import { useState } from "react";
import { Kontohinweis } from "../../anmeldung/Kontohinweis";
import { Rueckfrage } from "../../bausteine/Dialog";
import { Knopf, Symbolknopf } from "../../bausteine/Knopf";
import { Zustand } from "../../bausteine/Zustand";
import type { Quest, Queststand } from "../../bruecke/dienste";
import { useJetzt } from "../../rahmen/Laeufe";
import { useAnsicht } from "../../speicher/ansicht";
import { fehlerMelden } from "../../speicher/daten";
import { oeffnen } from "../../speicher/fenster";
import { gehen } from "../../speicher/seiten";
import { useT, wann, type Sprache } from "../../sprache";
import type { Texte } from "../../sprache/de";
import { Einschalten } from "../Einschalten";
import { anteil, bekannt, belohnungen, brauchtHandy, fortschritt, frist, inZeit, questname, questtext, sortiert } from "./gemeinsam";
import { abholen, questsLaden, schalten, useQuests } from "./speicher";
import { Punkt, Torte } from "./Torte";

type An = Extract<Queststand, { lage: "an" }>;

function Zeile({ q, jetzt }: { q: Quest; jetzt: number }) {
  const t = useT();
  const x = t.gemein.quests;
  const sprache = useAnsicht((s) => s.sprache);
  const holt = useQuests((s) => s.holt.includes(q.id));
  const gekoppelt = useQuests((s) => s.app?.lage === "gekoppelt");
  const name = questname(q, t, sprache);
  const bereit = q.geschafft && !q.abgeholt;
  const ohneHandy = brauchtHandy(q) && !gekoppelt && !q.geschafft;
  const extras = belohnungen(q, t);
  // Im Bundle steht die Frist schon in der Überschrift.
  const ende = q.art === "sonder" && !q.abgeholt ? frist(q, t, sprache, jetzt) : null;
  return (
    <li className="quest" data-stand={q.abgeholt ? "abgeholt" : bereit ? "bereit" : ohneHandy ? "handy" : undefined}>
      <span className="questbild">
        <Torte anteil={anteil(q)} saat={q.id} />
        {ohneHandy && <Smartphone aria-hidden />}
      </span>
      <div className="questtext">
        <h3>{name}</h3>
        {q.art !== "bundle" && <p>{questtext(q, t, sprache)}</p>}
        {extras.length > 0 && <p>{extras.join(", ")}</p>}
        {ende && <p>{ende}</p>}
        {ohneHandy && <p className="questhandy">{x.brauchtHandy}</p>}
      </div>
      <span className="queststand">{q.geschafft || q.abgeholt ? "" : fortschritt(q, t, sprache)}</span>
      <div className="questende">
        {q.abgeholt ? (
          x.abgeholt
        ) : bereit ? (
          <Knopf stufe="haupt" laedt={holt} aria-label={x.abholenName(name, q.belohnung.punkte)} onClick={() => void abholen(q.id)}>
            {x.abholen}
            <Punkt />+{q.belohnung.punkte}
          </Knopf>
        ) : (
          <b>
            <Punkt />+{q.belohnung.punkte}
            <span className="nur-vorlesen"> {x.punkte(q.belohnung.punkte)}</span>
          </b>
        )}
      </div>
    </li>
  );
}

interface Abschnitt {
  id: string;
  titel: string;
  dazu: string | null;
  /** Gibt es im Shop zu sehen */
  bundle?: string;
  liste: Quest[];
}

function abschnitte(alle: Quest[], t: Texte, sprache: Sprache, jetzt: number): Abschnitt[] {
  const x = t.gemein.quests;
  const raus: Abschnitt[] = [];
  const dazu = (id: string, titel: string, liste: Quest[], text: string | null, bundle?: string) => {
    if (liste.length) raus.push({ id, titel, dazu: text, liste: sortiert(liste), bundle });
  };
  const art = (a: Quest["art"]) => alle.filter((q) => q.art === a);
  const wechsel = (liste: Quest[]) => {
    const w = liste[0]?.wechsel;
    return w && w > jetzt ? x.neuIn(inZeit(w - jetzt, sprache)) : null;
  };
  dazu("sonder", x.abschnitt.sonder, art("sonder"), null);
  for (const b of new Map(art("bundle").flatMap((q) => (q.bundle ? [[q.bundle.id, q.bundle] as const] : []))).values()) {
    const liste = alle.filter((q) => q.bundle?.id === b.id);
    const eine = liste[0];
    dazu(b.id, (sprache === "de" ? b.names.de_de : undefined) ?? b.names.en_us, liste, eine ? frist(eine, t, sprache, jetzt) : null, b.id);
  }
  dazu("taeglich", x.abschnitt.taeglich, art("taeglich"), wechsel(art("taeglich")));
  dazu("woechentlich", x.abschnitt.woechentlich, art("woechentlich"), wechsel(art("woechentlich")));
  dazu("erfolg", x.abschnitt.erfolg, art("erfolg"), null);
  return raus;
}

function Stufe({ stand }: { stand: An }) {
  const t = useT().gemein.quests;
  const sprache = useAnsicht((s) => s.sprache);
  const app = useQuests((s) => s.app);
  const [aus, setAus] = useState(false);
  const { stufe, stufe_ab, naechste_ab, punkte, titel } = stand.quests;
  const zahl = (n: number) => n.toLocaleString(sprache);
  const da = Math.max(0, punkte - stufe_ab);
  const von = Math.max(1, naechste_ab - stufe_ab);
  const rang = t.raenge[titel as keyof typeof t.raenge];
  return (
    <aside className="queststufe">
      <Torte anteil={Math.min(1, da / von)} saat="stufe" />
      <h2>{t.stufe(stufe)}</h2>
      {rang && <p className="questrang">{rang}</p>}
      <p className="questteil">{t.stufenteil(zahl(da), zahl(von))}</p>
      <p>{t.bisNaechste(zahl(Math.max(0, naechste_ab - punkte)), stufe + 1)}</p>
      <p className="questgesamt">{t.insgesamt(zahl(punkte))}</p>
      {app?.lage === "gekoppelt" ? (
        <p className="questapp">
          <Smartphone aria-hidden />
          {t.handyDa}
        </p>
      ) : (
        <div className="questapp">
          <p>{t.handyText}</p>
          <Knopf onClick={() => oeffnen({ koppeln: true })}>{t.handyKoppeln}</Knopf>
        </div>
      )}
      <button type="button" className="textknopf" onClick={() => setAus(true)}>
        {t.ausschalten}
      </button>
      {aus && (
        <Rueckfrage
          titel={t.ausTitel}
          ja={t.ausschalten}
          zu={() => setAus(false)}
          bestaetigen={() => {
            setAus(false);
            void schalten(false).then((f) => f && fehlerMelden(f));
          }}
        >
          <p>{t.ausText}</p>
        </Rueckfrage>
      )}
    </aside>
  );
}

function Uebersicht({ stand }: { stand: An }) {
  const t = useT();
  const x = t.gemein.quests;
  const sprache = useAnsicht((s) => s.sprache);
  const jetzt = useJetzt(true);
  const alle = stand.quests.liste.filter(bekannt);
  return (
    <div className="quests">
      <Stufe stand={stand} />
      <div className="questlisten">
        {stand.fehler && (
          <p className="questalt" role="status">
            {x.alt(wann(stand.geholt, sprache, jetzt))}
          </p>
        )}
        {!alle.length && <Zustand titel={x.leer} text={x.leerText} />}
        {alle.length > 0 && alle.every((q) => q.abgeholt) && <p className="questalles">{x.alles}</p>}
        {abschnitte(alle, t, sprache, jetzt).map((a) => (
          <section key={a.id} aria-labelledby={`q-${a.id}`}>
            <div className="questkopf">
              <h2 id={`q-${a.id}`}>{a.titel}</h2>
              {a.dazu && <span>{a.dazu}</span>}
              {a.bundle && (
                <button type="button" className="textknopf" aria-label={x.imShopName(a.titel)} onClick={() => gehen({ seite: "shop", bereich: "bundles", bundle: a.bundle })}>
                  {x.imShop}
                </button>
              )}
            </div>
            <ul>
              {a.liste.map((q) => (
                <Zeile key={q.id} q={q} jetzt={jetzt} />
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

export default function Quests() {
  const t = useT();
  const x = t.gemein.quests;
  const { stand, fehler } = useQuests();
  const [laedt, setLaedt] = useState(false);
  const neu = () => {
    setLaedt(true);
    void questsLaden(true).finally(() => setLaedt(false));
  };
  const inhalt = () => {
    if (!stand) {
      if (!fehler) return <Zustand laedt titel={x.laedt} />;
      return (
        <Zustand
          fehler
          titel={x.fehler}
          text={`${fehler.titel} ${fehler.text}`}
          knoepfe={
            <Knopf stufe="haupt" laedt={laedt} onClick={neu}>
              {t.allgemein.nochmal}
            </Knopf>
          }
        />
      );
    }
    if (stand.lage === "an") return <Uebersicht stand={stand} />;
    if (stand.lage !== "aus") return <Kontohinweis lage={stand.lage} text={t.gemein.konto.abgemeldetQuests} />;
    return (
      <Einschalten
        titel={x.einTitel}
        text={x.einText}
        punkte={[
          { symbol: Clock, titel: x.einZeit, text: t.gemein.spielzeit, wichtig: true },
          { symbol: ShieldCheck, titel: x.einMehr, text: x.einMehrText },
        ]}
        knopf={x.einschalten}
        danach={x.einSpaeter}
        schalten={() => schalten(true)}
      />
    );
  };
  return (
    <div className="gemeinseite">
      <header className="flachband auf-band">
        <h1>{x.titel}</h1>
        {stand?.lage === "an" && (
          <Symbolknopf name={x.aktualisieren} disabled={laedt} onClick={neu}>
            <RotateCw className={laedt ? "dreht" : undefined} />
          </Symbolknopf>
        )}
      </header>
      {inhalt()}
    </div>
  );
}
