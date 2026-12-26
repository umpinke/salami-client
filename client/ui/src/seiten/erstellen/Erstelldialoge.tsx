import { lazy, Suspense, useEffect, useState } from "react";
import { Fehlerkasten } from "../../anmeldung/Anmeldestand";
import { Dialog } from "../../bausteine/Dialog";
import { Knopf } from "../../bausteine/Knopf";
import { Balken } from "../../bausteine/Zustand";
import type { Fehler } from "../../bruecke/typen";
import { useT } from "../../sprache";
import { Ablage } from "./Ablage";
import { packOeffnen, packSchliessen, packWaehlen, useEinfuhr } from "./einfuhr";

const Erstellen = lazy(() => import("./Erstellen"));
const Packvorschau = lazy(() => import("../mods/Packvorschau").then((m) => ({ default: m.Packvorschau })));

/** Kleine Packs sind sofort gelesen; dann blitzt kein Dialog auf. */
function Liest({ name }: { name: string }) {
  const t = useT();
  const p = t.erstellenSeite.packung;
  const [zeigen, setZeigen] = useState(false);
  useEffect(() => {
    const uhr = setTimeout(() => setZeigen(true), 250);
    return () => clearTimeout(uhr);
  }, []);
  if (!zeigen) return null;
  return (
    <Dialog titel={p.liest} zu={() => packSchliessen()} schmal fuss={<Knopf onClick={() => packSchliessen()}>{t.allgemein.abbrechen}</Knopf>}>
      <p>{p.liestText(name)}</p>
      <Balken name={p.liest} />
    </Dialog>
  );
}

function Unlesbar({ fehler, datei, name }: { fehler: Fehler; datei: string; name: string }) {
  const t = useT();
  const p = t.erstellenSeite.packung;
  return (
    <Dialog
      titel={p.fehler}
      zu={() => packSchliessen()}
      dringend
      fuss={
        <>
          <Knopf onClick={() => void packOeffnen(datei, name)}>{t.allgemein.nochmal}</Knopf>
          <Knopf stufe="haupt" data-fokus onClick={() => void packWaehlen()}>
            {p.andere}
          </Knopf>
        </>
      }
    >
      <p>{name}</p>
      <Fehlerkasten fehler={fehler} />
    </Dialog>
  );
}

/** Alles zum Anlegen und Hereinholen von Profilen; liegt über den Seiten und übersteht ihren Wechsel. */
export function Erstelldialoge() {
  const { weg, pack } = useEinfuhr();
  return (
    <>
      <Suspense fallback={null}>
        {weg && <Erstellen weg={weg} />}
        {pack?.art === "vorschau" && <Packvorschau key={pack.paket.paket} paket={pack.paket} von={pack.von} zu={packSchliessen} />}
      </Suspense>
      {pack?.art === "liest" && <Liest name={pack.name} />}
      {pack?.art === "fehler" && <Unlesbar fehler={pack.fehler} datei={pack.datei} name={pack.name} />}
      <Ablage />
    </>
  );
}
