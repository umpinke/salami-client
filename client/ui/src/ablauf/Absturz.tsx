import { FolderOpen, Upload } from "lucide-react";
import { useEffect, useState } from "react";
import { Dialog } from "../bausteine/Dialog";
import { Knopf } from "../bausteine/Knopf";
import { befehle } from "../bruecke/befehle";
import type { Lauf } from "../bruecke/typen";
import { fehlerMelden, useDaten } from "../speicher/daten";
import { melden } from "../speicher/meldungen";
import { beantwortet, starten } from "../speicher/start";
import { useAnsicht } from "../speicher/ansicht";
import { dauer, useT } from "../sprache";

const LADERNAME = { fabric: "Fabric", quilt: "Quilt", neoforge: "NeoForge", forge: "Forge" };

export function Absturz({ lauf }: { lauf: Lauf }) {
  const t = useT();
  const sprache = useAnsicht((s) => s.sprache);
  const profil = useDaten((s) => s.profile?.find((p) => p.id === lauf.profil));
  const [bericht, setBericht] = useState<string | null>(null);
  const [laedt, setLaedt] = useState(false);
  const { ende } = lauf;

  useEffect(() => {
    let da = true;
    befehle
      .lauf_absturzbericht({ lauf: lauf.id })
      .then((b) => da && setBericht(b))
      .catch(() => {});
    return () => {
      da = false;
    };
  }, [lauf.id]);

  const hochladen = async () => {
    setLaedt(true);
    try {
      const link = await befehle.lauf_protokoll_hochladen({ lauf: lauf.id });
      await befehle.text_kopieren({ text: link });
      melden("gut", t.start.logKopiert, link);
    } catch (f) {
      fehlerMelden(f);
    }
    setLaedt(false);
  };

  const angaben: [string, string][] = [
    [t.start.absturzVersion, [lauf.minecraft, lauf.lader && `${LADERNAME[lauf.lader.art]} ${lauf.lader.version}`].filter(Boolean).join(", ")],
    [t.start.absturzDauer, dauer(ende?.dauer_sekunden ?? 0, sprache)],
    [t.start.absturzCode, String(ende?.code ?? ende?.signal ?? "–")],
  ];

  return (
    <Dialog
      titel={t.start.absturzTitel(profil?.name ?? "Minecraft")}
      zu={beantwortet}
      dringend
      fuss={
        <>
          <Knopf symbol={<Upload aria-hidden />} laedt={laedt} onClick={() => void hochladen()}>
            {t.start.logHochladen}
          </Knopf>
          {profil && (
            <Knopf
              stufe="haupt"
              data-fokus
              onClick={() => {
                beantwortet();
                void starten({ profil: profil.id });
              }}
            >
              {t.start.nochmal}
            </Knopf>
          )}
        </>
      }
    >
      <p>{t.start.absturzText}</p>
      <dl className="angaben">
        {angaben.map(([name, wert]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{wert}</dd>
          </div>
        ))}
      </dl>
      {bericht && (
        <details className="technisch" open>
          <summary>{t.start.absturzBericht}</summary>
          <pre tabIndex={0}>{bericht}</pre>
        </details>
      )}
      <p className="leise">{t.start.logHochladenText}</p>
      {profil && (
        <button
          type="button"
          className="textknopf mit-symbol"
          onClick={() => void befehle.profil_ordner_oeffnen({ profil: profil.id, ordner: "logs" }).catch(fehlerMelden)}
        >
          <FolderOpen aria-hidden />
          {t.start.logOrdner}
        </button>
      )}
    </Dialog>
  );
}
