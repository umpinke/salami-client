import { Clock, RotateCw, ShieldCheck, Smartphone } from "lucide-react";
import { useState } from "react";
import { Kontohinweis } from "../../anmeldung/Kontohinweis";
import { Rueckfrage } from "../../bausteine/Dialog";
import { Knopf, Symbolknopf } from "../../bausteine/Knopf";
import { Balken, Zustand } from "../../bausteine/Zustand";
import type { Quest, Queststand } from "../../bruecke/dienste";
import { useJetzt } from "../../rahmen/Laeufe";
import { useAnsicht } from "../../speicher/ansicht";
import { fehlerMelden } from "../../speicher/daten";
import { oeffnen } from "../../speicher/fenster";
import { gehen } from "../../speicher/seiten";
import { useT, wann } from "../../sprache";
import { Einschalten } from "../Einschalten";
import { anteil, aufgeteilt, aufQuestseite, belohnungen, bereit, brauchtHandy, fortschritt, frist, gruppiert, inZeit, naechste, questname, questtext } from "./gemeinsam";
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
  const ohneHandy = brauchtHandy(q) && !gekoppelt && !q.geschafft;
  const extras = belohnungen(q, t);
  const ende = q.art === "sonder" && !q.abgeholt ? frist(q, t, sprache, jetzt) : null;
  return (
    <li className="quest" data-stand={q.abgeholt ? "abgeholt" : bereit(q) ? "bereit" : ohneHandy ? "handy" : undefined}>
      <span className="questbild">
        <Torte anteil={anteil(q)} saat={q.id} />
        {ohneHandy && <Smartphone aria-hidden />}
      </span>
      <div className="questtext">
        <h3>{name}</h3>
        <p>{questtext(q, t, sprache)}</p>
        {extras.length > 0 && <p>{extras.join(", ")}</p>}
        {ende && <p>{ende}</p>}
        {ohneHandy && <p className="questhandy">{x.brauchtHandy}</p>}
      </div>
      {!q.geschafft && !q.abgeholt && <Balken name={fortschritt(q, t, sprache)} anteil={anteil(q)} />}
      <span className="queststand">{q.geschafft || q.abgeholt ? "" : fortschritt(q, t, sprache)}</span>
      <div className="questende">
        {q.abgeholt ? (
          x.abgeholt
        ) : bereit(q) ? (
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

function Stufe({ stand }: { stand: An }) {
  const t = useT().gemein.quests;
  const sprache = useAnsicht((s) => s.sprache);
  const { stufe, stufe_ab, naechste_ab, punkte, guthaben, titel } = stand.quests;
  const zahl = (n: number) => n.toLocaleString(sprache);
  const da = Math.max(0, punkte - stufe_ab);
  const von = Math.max(1, naechste_ab - stufe_ab);
  const rang = t.raenge[titel as keyof typeof t.raenge];
  return (
    <section className="queststufe auf-band">
      <Torte anteil={Math.min(1, da / von)} saat="stufe" />
      <div className="stufentext">
        <h2>{t.stufe(stufe)}</h2>
        {rang && <p className="questrang">{rang}</p>}
        <Balken name={t.stufenteil(zahl(da), zahl(von))} anteil={Math.min(1, da / von)} />
        <p className="questteil">
          <b>{t.stufenteil(zahl(da), zahl(von))}</b>
          <span>{t.bisNaechste(zahl(Math.max(0, naechste_ab - punkte)), stufe + 1)}</span>
        </p>
      </div>
      <div className="stufenkasse">
        <b aria-hidden>
          <Punkt />
          {zahl(guthaben)}
        </b>
        <Knopf stufe="haupt" onClick={() => gehen({ seite: "shop", bereich: "punkte" })}>
          {t.ausgeben(zahl(guthaben))}
        </Knopf>
        <small>{t.insgesamt(zahl(punkte))}</small>
      </div>
    </section>
  );
}

/** Handy-App und Ausschalten: braucht man selten, darum ganz unten */
function Fuss() {
  const t = useT().gemein.quests;
  const app = useQuests((s) => s.app);
  const [aus, setAus] = useState(false);
  return (
    <footer className="questfuss">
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
    </footer>
  );
}

/** Kurz: aus jeder Reihe das nächste Ziel. Auf Wunsch alle. */
function Erfolge({ liste, alle, jetzt }: { liste: Quest[]; alle: Quest[]; jetzt: number }) {
  const x = useT().gemein.quests;
  const [ganz, setGanz] = useState(false);
  const kurz = naechste(liste, jetzt);
  return (
    <section aria-labelledby="q-erfolg" data-art="erfolg">
      <div className="questkopf">
        <h2 id="q-erfolg">{x.abschnitt.erfolg}</h2>
        <span>{x.von(String(alle.filter((q) => q.abgeholt).length), String(alle.length))}</span>
        {kurz.length < liste.length && (
          <button type="button" className="textknopf" aria-expanded={ganz} onClick={() => setGanz(!ganz)}>
            {ganz ? x.weniger : x.alleZeigen}
          </button>
        )}
      </div>
      {gruppiert(ganz ? liste : kurz).map(([gruppe, quests]) => (
        <div key={gruppe} className="questgruppe">
          <h3>{x.gruppen[gruppe]}</h3>
          <ul>
            {quests.map((q) => (
              <Zeile key={q.id} q={q} jetzt={jetzt} />
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

function Uebersicht({ stand }: { stand: An }) {
  const t = useT();
  const x = t.gemein.quests;
  const sprache = useAnsicht((s) => s.sprache);
  const jetzt = useJetzt(true);
  const teile = aufgeteilt(stand.quests.liste);
  const neuIn = (liste: Quest[]) => {
    const w = liste[0]?.wechsel;
    return w && w > jetzt ? x.neuIn(inZeit(w - jetzt, sprache)) : null;
  };
  return (
    <div className="quests">
      <Stufe stand={stand} />
      <div className="questlisten">
        {stand.fehler && (
          <p className="questalt" role="status">
            {x.alt(wann(stand.geholt, sprache, jetzt))}
          </p>
        )}
        {!teile.length && <Zustand titel={x.leer} text={x.leerText} />}
        {teile.length > 0 && teile.every(([, liste]) => liste.every((q) => q.abgeholt)) && <p className="questalles">{x.alles}</p>}
        {teile.map(([art, liste]) => {
          if (art === "erfolg") return <Erfolge key={art} liste={liste} alle={stand.quests.liste.filter((q) => q.art === "erfolg" && aufQuestseite(q))} jetzt={jetzt} />;
          const dazu = art === "bereit" ? null : neuIn(liste);
          return (
            <section key={art} aria-labelledby={`q-${art}`} data-art={art}>
              <div className="questkopf">
                <h2 id={`q-${art}`}>{x.abschnitt[art]}</h2>
                {dazu && <span>{dazu}</span>}
              </div>
              <ul>
                {liste.map((q) => (
                  <Zeile key={q.id} q={q} jetzt={jetzt} />
                ))}
              </ul>
            </section>
          );
        })}
        <Fuss />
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
