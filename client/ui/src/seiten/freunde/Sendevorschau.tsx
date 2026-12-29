import { Clapperboard, ImageOff, SendHorizontal } from "lucide-react";
import { useCallback, useState } from "react";
import { create } from "zustand";
import { Dialog } from "../../bausteine/Dialog";
import { Knopf } from "../../bausteine/Knopf";
import { Spieler as Filmspieler } from "../../bausteine/Spieler";
import { bildVomScreenshot } from "../../bruecke/befehle";
import { filmVomClip, type Clip } from "../../bruecke/clips";
import { bildVonDatei, type Anhangquelle, type Spieler } from "../../bruecke/dienste";
import type { Datei, Id } from "../../bruecke/typen";
import { gehen } from "../../speicher/seiten";
import { useT } from "../../sprache";
import { Kopf } from "./Kopf";
import { anhaengen, oeffnen, useFreunde } from "./speicher";

/** Etwas, das gleich verschickt werden soll, mit dem, was die Vorschau davon zeigt */
export interface Ware {
  quelle: Anhangquelle;
  name: string;
  url: string;
  film: boolean;
}
export const wareAusDatei = (d: Datei): Ware => ({ quelle: { art: "datei", datei: d.datei }, name: d.name, url: bildVonDatei(d.datei), film: d.art === "clip" });
export const wareAusScreenshot = (profil: Id, name: string): Ware => ({ quelle: { art: "screenshot", profil, name }, name, url: bildVomScreenshot(profil, name), film: false });
export const wareAusClip = (clip: Clip, datei: Id, name: string): Ware => ({ quelle: { art: "datei", datei }, name, url: filmVomClip(clip.id), film: true });

const HOECHSTENS = 5;
const useWunsch = create<{ an: Spieler | null; waren: Ware[] }>(() => ({ an: null, waren: [] }));

/** Der einzige Weg, auf dem Bilder und Clips hinausgehen: erst ansehen, dann „Senden“. */
export function vorDemSenden(an: Spieler, waren: Ware[]) {
  if (waren.length) useWunsch.setState({ an: { uuid: an.uuid, name: an.name }, waren: waren.slice(0, HOECHSTENS) });
}

function Schau({ ware }: { ware: Ware }) {
  const c = useT().gemein.chat;
  const [kaputt, setKaputt] = useState(false);
  const nichtLesbar = useCallback(() => setKaputt(true), []);
  if (kaputt) {
    return (
      <p>
        <ImageOff aria-hidden />
        {c.vorschauFehlt}
      </p>
    );
  }
  return ware.film ? <Filmspieler url={ware.url} name={ware.name} kaputt={nichtLesbar} /> : <img src={ware.url} alt={ware.name} draggable={false} onError={nichtLesbar} />;
}

function Fenster({ an, waren }: { an: Spieler; waren: Ware[] }) {
  const t = useT();
  const c = t.gemein.chat;
  const [stelle, setStelle] = useState(0);
  const verbunden = useFreunde((s) => s.stand?.verbindung === "verbunden");
  const ware = waren[stelle];
  const zu = () => useWunsch.setState({ an: null, waren: [] });
  if (!ware) return null;
  return (
    <Dialog
      titel={c.vorschauTitel(an.name)}
      zu={zu}
      breit
      fuss={
        <>
          <span className="links sendename">{ware.name}</span>
          <Knopf onClick={zu}>{t.allgemein.abbrechen}</Knopf>
          <Knopf
            stufe="haupt"
            data-fokus
            symbol={<SendHorizontal aria-hidden />}
            disabled={!verbunden}
            onClick={() => {
              waren.forEach((w) => anhaengen(an.uuid, w.quelle, w.name));
              zu();
              // Im Gespräch sieht man, wie weit es ist.
              oeffnen(an.uuid);
              gehen("freunde");
            }}
          >
            {waren.length > 1 ? c.mehrereSenden(waren.length) : c.senden}
          </Knopf>
        </>
      }
    >
      <div className="sendeschau">
        <p className="sendean">
          <Kopf von={an} />
          <span>{c.vorschauText(an.name)}</span>
        </p>
        <div className="sendebild">
          <Schau key={stelle} ware={ware} />
        </div>
        {waren.length > 1 && (
          <div className="sendestreifen">
            {waren.map((w, i) => (
              <button key={i} type="button" aria-label={w.name} aria-current={i === stelle || undefined} onClick={() => setStelle(i)}>
                {w.film ? <Clapperboard aria-hidden /> : <img src={w.url} alt="" draggable={false} />}
              </button>
            ))}
          </div>
        )}
        {!verbunden && <p role="status">{c.vorschauGetrennt}</p>}
      </div>
    </Dialog>
  );
}

export function Sendevorschau() {
  const { an, waren } = useWunsch();
  return an && <Fenster an={an} waren={waren} />;
}
