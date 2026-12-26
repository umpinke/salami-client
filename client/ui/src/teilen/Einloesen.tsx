import { useEffect, useRef, useState } from "react";
import { Fehlerkasten } from "../anmeldung/Anmeldestand";
import { anmelden } from "../anmeldung/Kontohinweis";
import { Dialog } from "../bausteine/Dialog";
import { Feld } from "../bausteine/Feld";
import { Knopf } from "../bausteine/Knopf";
import { befehle, neuerVorgang } from "../bruecke/befehle";
import type { Fehler, Id } from "../bruecke/typen";
import { besetzt, erstellen, useEinfuhr } from "../seiten/erstellen/einfuhr";
import { useEinbau } from "../seiten/mods/einbau";
import { alsFehler } from "../speicher/daten";
import { useKonto } from "../speicher/konto";
import { melden } from "../speicher/meldungen";
import { useT } from "../sprache";

/** Nur Buchstaben und Ziffern, nach vier ein Strich */
export function codeform(roh: string): string {
  const z = roh.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
  return z.length > 4 ? `${z.slice(0, 4)}-${z.slice(4)}` : z;
}

/** Code eingeben; danach geht es weiter wie bei einem Modpack aus einer Datei. */
export default function Einloesen() {
  const t = useT();
  const x = t.gemein.teilen;
  const konto = useKonto();
  const [code, setCode] = useState("");
  const [laedt, setLaedt] = useState(false);
  const [fehler, setFehler] = useState<Fehler | null>(null);
  const vorgang = useRef<Id | null>(null);
  useEffect(
    () => () => {
      if (vorgang.current) void befehle.vorgang_abbrechen({ vorgang: vorgang.current }).catch(() => {});
      vorgang.current = null;
    },
    [],
  );
  const holen = async () => {
    if (code.length < 9 || laedt) return;
    const p = t.erstellenSeite.packung;
    if (besetzt(useEinbau)) return melden("hinweis", p.belegt, p.belegtText(code));
    const meiner = (vorgang.current = neuerVorgang());
    setLaedt(true);
    setFehler(null);
    try {
      const { von, paket } = await befehle.teilen_einloesen({ code, vorgang: meiner });
      if (vorgang.current !== meiner) return void befehle.modpack_verwerfen({ paket: paket.paket }).catch(() => {});
      vorgang.current = null;
      useEinfuhr.setState({ pack: { art: "vorschau", paket, von: von.name } });
    } catch (f) {
      if (vorgang.current !== meiner) return;
      vorgang.current = null;
      const e = alsFehler(f);
      if (e.code === "kein_konto" || e.code === "neuanmeldung_noetig") anmelden(e.code !== "kein_konto", konto?.name);
      else if (!e.abbruch) setFehler(e);
    }
    setLaedt(false);
  };
  return (
    <Dialog
      titel={x.einTitel}
      zu={() => erstellen(null)}
      schmal
      fuss={
        <>
          <Knopf onClick={() => erstellen()}>{t.erstellenSeite.zurueck}</Knopf>
          <Knopf stufe="haupt" laedt={laedt} disabled={code.length < 9} onClick={() => void holen()}>
            {x.ansehen}
          </Knopf>
        </>
      }
    >
      <form
        className="einloesen"
        onSubmit={(e) => {
          e.preventDefault();
          void holen();
        }}
      >
        <p>{x.einText}</p>
        <Feld
          name={x.code}
          wert={code}
          aendern={(w) => {
            setCode(codeform(w));
            setFehler(null);
          }}
          placeholder="ABCD-EFGH"
          data-fokus
        />
        {code.length > 0 && code.length < 9 && (
          <small className="feld-hilfe" role="status">
            {x.codeLaenge(code.replace("-", "").length)}
          </small>
        )}
        {laedt && <p role="status">{x.sucht}</p>}
        {fehler && <Fehlerkasten fehler={fehler} />}
      </form>
    </Dialog>
  );
}
