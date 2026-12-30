import { useState } from "react";
import { Rueckfrage } from "../../bausteine/Dialog";
import { Knopf } from "../../bausteine/Knopf";
import { Zustand } from "../../bausteine/Zustand";
import { befehle } from "../../bruecke/befehle";
import type { Katalog, Shopteil } from "../../bruecke/dienste";
import { useAnsicht } from "../../speicher/ansicht";
import { melden } from "../../speicher/meldungen";
import { gehen } from "../../speicher/seiten";
import { texte, useT } from "../../sprache";
import { Punkt } from "../quests/Torte";
import { ausruesten } from "./Anprobe";
import { Zaehlen, zaehlenEinschalten } from "./Bundles";
import { bundleCape } from "./capeliste";
import { anziehen } from "./Capes";
import type { Aussehen3d } from "./drei/bilder";
import { Capebild, Motivbild, Raster, type Karte } from "./Karte";
import { gehoert, nameVon, preisstufen, teilVon } from "./modell";
import { motivVon } from "./motive";
import { anmelden, hin, neuLaden, setzen, tun, useAngemeldet, useShop } from "./useShop";

/** Preis auf einer Karte */
export function Preis({ punkte }: { punkte: number }) {
  const t = useT().shopSeite.punkte;
  const sprache = useAnsicht((s) => s.sprache);
  return (
    <span className="preis">
      <Punkt />
      {punkte.toLocaleString(sprache)}
      <span className="nur-vorlesen"> {t.wort}</span>
    </span>
  );
}

/** Teile, die es für Salami-Punkte gibt */
export function Punkte({ katalog, aussehen }: { katalog: Katalog; aussehen: Aussehen3d | null }) {
  const { shopSeite: t, gemein } = useT();
  const sprache = useAnsicht((s) => s.sprache);
  const { quests, belohnungen, sammlung, galerie } = useShop((s) => s.werte);
  const questfehler = useShop((s) => s.fehler.quests);
  const { wahl, arbeitet } = useShop();
  const angemeldet = useAngemeldet();
  if (!katalog.shop.length) return <Zustand titel={t.leer} text={t.leerText} />;

  const besitzt = (i: Shopteil) => gehoert(i.reward, belohnungen ?? null, quests ?? null);
  const karte = (i: Shopteil): Karte => {
    const name = nameVon(i.names, sprache);
    const meins = besitzt(i);
    const teil = i.type === "cape" ? undefined : teilVon(katalog, i.type, i.id);
    return {
      id: `${i.type}/${i.id}`,
      name,
      bild: i.type === "cape" ? <Capebild cape={bundleCape(i, name, meins, sammlung, galerie)} /> : teil && <Motivbild motiv={motivVon(i.type, teil)} aussehen={aussehen} />,
      notiz: meins ? t.gehoertDir : <Preis punkte={i.price} />,
    };
  };
  return (
    <>
      <p className="shopsatz">{t.punkte.text}</p>
      {!angemeldet ? (
        <Zaehlen text={quests?.lage === "abgelaufen" ? t.punkte.abgelaufen : t.punkte.abgemeldet} knopf={t.anmelden} tun={anmelden} />
      ) : quests?.lage === "aus" ? (
        <Zaehlen titel={t.punkte.aus} text={gemein.spielzeit} knopf={t.bundles.einschalten} laedt={arbeitet === "quests"} tun={zaehlenEinschalten} />
      ) : (
        questfehler &&
        !quests && (
          <p className="shopsatz" role="status">
            {t.punkte.standFehlt}{" "}
            <button type="button" className="textknopf" onClick={() => void neuLaden("quests")}>
              {t.nochmal}
            </button>
          </p>
        )
      )}
      {preisstufen(katalog.shop, besitzt).map(([stufe, teile]) => (
        <section key={stufe} className="shopstufe" data-stufe={stufe}>
          <h2 className="shoptitel">{t.punkte.stufen[stufe]}</h2>
          <Raster name={t.punkte.stufen[stufe]} art="etappen" karten={teile.map(karte)} gewaehlt={wahl} waehlen={(id) => hin({ wahl: id === wahl ? null : id })} />
        </section>
      ))}
    </>
  );
}

async function kaufen(i: Shopteil, name: string) {
  await tun("kaufen", async () => {
    setzen("quests", await befehle.shopteil_kaufen({ teil: i.type, id: i.id, preis: i.price }));
    // Erst jetzt nennt der Server Name und Bewegung des Capes.
    if (i.type === "cape") void neuLaden("galerie");
    const t = texte().shopSeite.bundles;
    const { type } = i;
    const an = type === "cape" ? i.cape && (() => void anziehen(bundleCape(i, name, true, undefined, undefined))) : type !== "emote" && (() => void ausruesten(type, i.id, name));
    melden("gut", t.abgeholt(name), t.abgeholtMehr, an ? { text: t.anziehen, tun: an } : undefined);
  });
}

/** Unter der Figur: was ein Teil kostet, und der Knopf zum Kaufen */
export function Kauf({ teil }: { teil: Shopteil }) {
  const t = useT().shopSeite;
  const sprache = useAnsicht((s) => s.sprache);
  const quests = useShop((s) => s.werte.quests);
  const arbeitet = useShop((s) => s.arbeitet);
  const angemeldet = useAngemeldet();
  const [fragt, setFragt] = useState(false);
  const zahl = (n: number) => n.toLocaleString(sprache);
  const name = nameVon(teil.names, sprache);
  const preis = zahl(teil.price);

  if (!angemeldet)
    return (
      <>
        <p>{t.punkte.kostet(preis)}</p>
        <Knopf stufe="haupt" className="schild-knopf" onClick={anmelden}>
          {t.anmelden}
        </Knopf>
      </>
    );
  if (quests?.lage === "aus")
    return (
      <>
        <p>
          {t.punkte.kostet(preis)} {t.punkte.erstEinschalten}
        </p>
        <Knopf className="schild-knopf" laedt={arbeitet === "quests"} onClick={zaehlenEinschalten}>
          {t.bundles.einschalten}
        </Knopf>
      </>
    );
  if (quests?.lage !== "an") return <p>{t.punkte.kostet(preis)}</p>;

  const rest = quests.quests.guthaben - teil.price;
  if (rest < 0)
    return (
      <>
        <p>
          {t.punkte.kostet(preis)} {t.punkte.fehlen(zahl(-rest))}
        </p>
        <Knopf className="schild-knopf" onClick={() => gehen("quests")}>
          {t.sperre.zuQuests}
        </Knopf>
      </>
    );
  return (
    <>
      <p>{t.punkte.nurHier}</p>
      <Knopf stufe="haupt" className="schild-knopf" laedt={arbeitet === "kaufen"} onClick={() => setFragt(true)}>
        {t.punkte.kaufen(preis)}
      </Knopf>
      {fragt && (
        <Rueckfrage
          titel={t.punkte.frage(name)}
          ja={t.punkte.kaufen(preis)}
          laedt={arbeitet === "kaufen"}
          zu={() => setFragt(false)}
          bestaetigen={() => void kaufen(teil, name).finally(() => setFragt(false))}
        >
          <p>{t.punkte.danach(zahl(rest))}</p>
        </Rueckfrage>
      )}
    </>
  );
}
