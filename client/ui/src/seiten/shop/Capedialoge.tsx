import { useId, useState } from "react";
import { Dialog, Rueckfrage } from "../../bausteine/Dialog";
import { Feld } from "../../bausteine/Feld";
import { Knopf } from "../../bausteine/Knopf";
import { befehle } from "../../bruecke/befehle";
import type { EigenesCape, Meldegrund, Wartend } from "../../bruecke/dienste";
import { melden } from "../../speicher/meldungen";
import { useT } from "../../sprache";
import type { Capewahl } from "./capeliste";
import { hin, neuLaden, tun, useShop } from "./useShop";

export type Capedialog =
  | { art: "editor"; cape: EigenesCape | null }
  | { art: "regeln" }
  | { art: "einreichen" | "umbenennen" | "loeschen"; cape: EigenesCape }
  | { art: "melden"; cape: Capewahl }
  | { art: "ablehnen"; cape: Wartend };

const GRUENDE: Meldegrund[] = ["logo", "hate", "sexual", "person", "other"];
const NOTIZ = 200;

export function Capedialoge({ offen, zu }: { offen: Exclude<Capedialog, { art: "editor" }>; zu: () => void }) {
  if (offen.art === "regeln") return <Regeln zu={zu} />;
  if (offen.art === "melden") return <Melden cape={offen.cape} zu={zu} />;
  if (offen.art === "ablehnen") return <Ablehnen cape={offen.cape} zu={zu} />;
  if (offen.art === "einreichen") return <Regeln cape={offen.cape} zu={zu} />;
  if (offen.art === "umbenennen") return <Umbenennen cape={offen.cape} zu={zu} />;
  return <Loeschen cape={offen.cape} zu={zu} />;
}

/** Mit `cape` zugleich die Frage vor dem Einreichen */
function Regeln({ cape, zu }: { cape?: EigenesCape; zu: () => void }) {
  const alles = useT();
  const t = alles.shopSeite.capes;
  const laedt = useShop((s) => s.arbeitet === "einreichen");
  const einreichen = async () => {
    if (!cape) return;
    const gut = await tun("einreichen", async () => {
      await befehle.salamicape_einreichen({ cape: cape.id });
      await neuLaden("sammlung");
      melden("gut", t.eingereicht);
      return true;
    });
    if (gut) zu();
  };
  return (
    <Dialog
      titel={cape ? t.regelnTitel : t.regeln}
      zu={zu}
      fuss={
        cape ? (
          <>
            <Knopf onClick={zu}>{alles.allgemein.abbrechen}</Knopf>
            <Knopf stufe="haupt" laedt={laedt} data-fokus onClick={() => void einreichen()}>
              {t.regelnJa}
            </Knopf>
          </>
        ) : undefined
      }
    >
      <div className="caperegeln">
        <p>{t.regelnVor}</p>
        <ul>
          {t.regelListe.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
        <p>{t.regelnNach}</p>
      </div>
    </Dialog>
  );
}

function Umbenennen({ cape, zu }: { cape: EigenesCape; zu: () => void }) {
  const alles = useT();
  const t = alles.shopSeite.capes;
  const id = useId();
  const [name, setName] = useState(cape.name);
  const laedt = useShop((s) => s.arbeitet === "umbenennen");
  const sauber = name.trim();
  const speichern = async () => {
    if (!sauber) return;
    if (sauber === cape.name) return zu();
    const gut = await tun("umbenennen", async () => {
      await befehle.salamicape_umbenennen({ cape: cape.id, name: sauber });
      await neuLaden("sammlung");
      return true;
    });
    if (gut) zu();
  };
  return (
    <Dialog
      titel={t.umbenennen}
      zu={zu}
      schmal
      fuss={
        <>
          <Knopf onClick={zu}>{alles.allgemein.abbrechen}</Knopf>
          <Knopf stufe="haupt" type="submit" form={id} laedt={laedt}>
            {t.speichern}
          </Knopf>
        </>
      }
    >
      <form
        id={id}
        onSubmit={(e) => {
          e.preventDefault();
          void speichern();
        }}
      >
        <Feld name={t.name} wert={name} aendern={setName} fehler={sauber ? undefined : t.nameFehlt} maxLength={40} data-fokus />
      </form>
    </Dialog>
  );
}

function Loeschen({ cape, zu }: { cape: EigenesCape; zu: () => void }) {
  const t = useT().shopSeite.capes;
  const laedt = useShop((s) => s.arbeitet === "loeschen");
  const [traegt] = useState(() => useShop.getState().werte.sammlung?.selected === cape.id);
  const loeschen = async () => {
    const gut = await tun("loeschen", async () => {
      await befehle.salamicape_loeschen({ cape: cape.id });
      await neuLaden("sammlung");
      hin({});
      melden("gut", t.geloescht(cape.name));
      return true;
    });
    if (gut) zu();
  };
  return (
    <Rueckfrage titel={t.loeschenTitel(cape.name)} ja={t.loeschen} gefahr laedt={laedt} bestaetigen={() => void loeschen()} zu={zu}>
      <p>
        {t.loeschenText} {traegt && t.loeschenTraegt}
      </p>
    </Rueckfrage>
  );
}

function Melden({ cape, zu }: { cape: Capewahl; zu: () => void }) {
  const alles = useT();
  const t = alles.shopSeite.capes;
  const [grund, setGrund] = useState<Meldegrund | null>(null);
  const [notiz, setNotiz] = useState("");
  const laedt = useShop((s) => s.arbeitet === "melden");
  const abschicken = async () => {
    const bild = cape.galerie?.bild;
    if (!grund || !bild) return;
    const gut = await tun("melden", async () => {
      const antwort = await befehle.galerie_melden({ bild, grund, notiz: notiz.trim() || null });
      melden("gut", antwort === "gemeldet" ? t.gemeldet : t.schonGemeldet);
      return true;
    });
    if (gut) zu();
  };
  return (
    <Dialog
      titel={t.meldenTitel}
      zu={zu}
      schmal
      fuss={
        <>
          <Knopf onClick={zu}>{alles.allgemein.abbrechen}</Knopf>
          <Knopf stufe="haupt" disabled={!grund} laedt={laedt} onClick={() => void abschicken()}>
            {t.meldenJa}
          </Knopf>
        </>
      }
    >
      <Begruendung text={t.meldenText} frage={t.notiz} grund={grund} setGrund={setGrund} notiz={notiz} setNotiz={setNotiz} />
    </Dialog>
  );
}

interface Begruendungsfelder {
  text: string;
  frage: string;
  grund: Meldegrund | null;
  setGrund: (g: Meldegrund) => void;
  notiz: string;
  setNotiz: (n: string) => void;
}

function Begruendung({ text, frage, grund, setGrund, notiz, setNotiz }: Begruendungsfelder) {
  const t = useT().shopSeite.capes;
  const id = useId();
  return (
    <div className="capemelden">
      <p>{text}</p>
      <fieldset>
        <legend className="nur-vorlesen">{t.meldenGrund}</legend>
        {GRUENDE.map((g, i) => (
          <label key={g}>
            <input type="radio" name={id} checked={grund === g} onChange={() => setGrund(g)} data-fokus={i === 0 || undefined} />
            {t.gruende[g]}
          </label>
        ))}
      </fieldset>
      <label className="feld">
        <span className="feld-name">{frage}</span>
        <textarea rows={3} maxLength={NOTIZ} value={notiz} onChange={(e) => setNotiz(e.target.value)} />
        <small>{t.notizRest(NOTIZ - notiz.length)}</small>
      </label>
    </div>
  );
}

function Ablehnen({ cape, zu }: { cape: Wartend; zu: () => void }) {
  const alles = useT();
  const t = alles.shopSeite.capes;
  const [grund, setGrund] = useState<Meldegrund | null>(null);
  const [notiz, setNotiz] = useState("");
  const laedt = useShop((s) => s.arbeitet === "ablehnen");
  const eigener = notiz.trim();
  // „Etwas anderes“ allein hilft niemandem weiter.
  const satz = !grund ? "" : grund === "other" ? eigener : [t.gruende[grund], eigener].filter(Boolean).join(". ");
  const abschicken = async () => {
    const gut = await tun("ablehnen", async () => {
      try {
        await befehle.cape_ablehnen({ bild: cape.bild, grund: satz.slice(0, NOTIZ) });
        melden("gut", t.pruefen.abgelehnt);
        return true;
      } finally {
        await neuLaden("pruefliste");
      }
    });
    if (gut || !useShop.getState().werte.pruefliste?.some((c) => c.bild === cape.bild)) zu();
  };
  return (
    <Dialog
      titel={t.pruefen.ablehnenTitel}
      zu={zu}
      schmal
      fuss={
        <>
          <Knopf onClick={zu}>{alles.allgemein.abbrechen}</Knopf>
          <Knopf stufe="haupt" disabled={!satz} laedt={laedt} onClick={() => void abschicken()}>
            {t.pruefen.ablehnen}
          </Knopf>
        </>
      }
    >
      <Begruendung text={t.pruefen.ablehnenText} frage={t.pruefen.notiz} grund={grund} setGrund={setGrund} notiz={notiz} setNotiz={setNotiz} />
    </Dialog>
  );
}
