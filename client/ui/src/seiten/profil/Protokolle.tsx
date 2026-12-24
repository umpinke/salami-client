import { FileText } from "lucide-react";
import { useMemo, useState } from "react";
import { Knopf } from "../../bausteine/Knopf";
import { Auswahl } from "../../bausteine/Menue";
import { Zustand } from "../../bausteine/Zustand";
import { befehle } from "../../bruecke/befehle";
import type { Profil, Protokolldatei } from "../../bruecke/typen";
import { useAnsicht } from "../../speicher/ansicht";
import { fehlerMelden, useLauf } from "../../speicher/daten";
import { starten } from "../../speicher/start";
import { useT, type Sprache } from "../../sprache";
import { Logansicht, type Zeilenquelle } from "../logs/Logansicht";
import { useEreignis, useLaden } from "./arbeit";
import { datum, groesse, Kaputt, Laedt } from "./teile";

/** Reiter „Logs“: das laufende Spiel oder eine Datei wählen, gelesen wird mit der gemeinsamen Ansicht. */
export default function Protokolle({ profil }: { profil: Profil }) {
  const t = useT().profilSeite.logs;
  const spiel = useT().profile.spielen;
  const sprache = useAnsicht((s) => s.sprache);
  const lauf = useLauf(profil.id);
  const { daten, fehler, neu, nochmal } = useLaden(`${profil.id}/${lauf?.id}`, () => befehle.protokolle_liste({ profil: profil.id }));
  const [wahl, setWahl] = useState<string | null>(null);
  useEreignis("laeufe_geaendert", () => void neu());

  const text = (d: Protokolldatei, s: Sprache) => (d.art === "aktuell" ? t.aktuell : t.art[d.art](datum(d.geaendert, s)));
  const datei = daten?.find((d) => d.datei === wahl) ?? daten?.find((d) => d.art === "aktuell") ?? daten?.[0];
  const mitlaufend = lauf !== undefined && wahl === null;
  const laufId = mitlaufend ? lauf.id : null;
  const name = datei?.datei ?? null;
  const lebt = lauf !== undefined && datei?.art === "aktuell";
  const quelle = useMemo<Zeilenquelle | null>(() => {
    if (laufId) {
      return {
        schluessel: `lauf/${laufId}`,
        lesen: (marke, menge) => befehle.lauf_protokoll({ lauf: laufId, marke, menge }),
        laeuft: true,
        ordner: () => void befehle.lauf_ordner_oeffnen({ lauf: laufId }).catch(fehlerMelden),
        hochladen: () => befehle.lauf_protokoll_hochladen({ lauf: laufId }),
      };
    }
    if (!name) return null;
    return {
      schluessel: `${profil.id}/${name}`,
      lesen: (marke, menge) => befehle.protokoll_lesen({ profil: profil.id, datei: name, marke, menge }),
      laeuft: lebt,
      ordner: () => void befehle.protokoll_ordner_oeffnen({ profil: profil.id, datei: name }).catch(fehlerMelden),
      hochladen: () => befehle.protokoll_hochladen({ profil: profil.id, datei: name }),
    };
  }, [laufId, name, lebt, profil.id]);

  if (fehler && !mitlaufend) return <Kaputt titel={t.fehlerTitel} fehler={fehler} nochmal={nochmal} />;
  if (!daten && !mitlaufend) return <Laedt titel={t.laedt} />;
  if (!quelle) {
    return (
      <Zustand
        titel={t.leerTitel}
        text={t.leerText}
        knoepfe={
          <Knopf stufe="haupt" onClick={() => void starten({ profil: profil.id })}>
            {spiel}
          </Knopf>
        }
      />
    );
  }
  const kopf = (
    <Auswahl
      name={t.datei}
      text={mitlaufend ? t.live : datei ? text(datei, sprache) : ""}
      symbol={<FileText aria-hidden />}
      punkte={[
        ...(lauf ? [{ id: "live", text: t.live, gewaehlt: mitlaufend, tun: () => setWahl(null) }] : []),
        ...(daten ?? []).map((d, i) => ({
          id: d.datei,
          text: text(d, sprache),
          zusatz: groesse(d.bytes, sprache),
          abgesetzt: i === 0 && lauf !== undefined,
          gewaehlt: !mitlaufend && d.datei === datei?.datei,
          tun: () => setWahl(d.datei),
        })),
      ]}
    />
  );
  return <Logansicht quelle={quelle} kopf={kopf} />;
}
