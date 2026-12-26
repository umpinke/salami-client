import { Film } from "lucide-react";
import { useState } from "react";
import { Dialog } from "../../bausteine/Dialog";
import { Zustand } from "../../bausteine/Zustand";
import { befehle } from "../../bruecke/befehle";
import { bildVomClip, type Clip } from "../../bruecke/clips";
import { useAnsicht } from "../../speicher/ansicht";
import { fehlerMelden } from "../../speicher/daten";
import { useT } from "../../sprache";
import { useLaden } from "../profil/arbeit";
import { groesse, Kaputt, Laedt } from "../profil/teile";
import { gefiltert, uhr } from "./modell";
import { CHATGRENZE, zeitpunkt, zumSchneiden } from "./teile";

/** Ein eigener Clip für den Chat */
export function Clipwahl({ waehlen, zu }: { waehlen: (clip: Clip, datei: string, name: string) => void; zu: () => void }) {
  const c = useT().clips;
  const sprache = useAnsicht((s) => s.sprache);
  const [holt, setHolt] = useState(false);
  const liste = useLaden("chatclips", async () => gefiltert((await befehle.clips_liste()).clips, "", "neu", false));
  const nehmen = async (clip: Clip) => {
    setHolt(true);
    try {
      const m = await befehle.clip_anhaengen({ clip: clip.id });
      waehlen(clip, m.datei, m.name);
    } catch (f) {
      fehlerMelden(f);
      setHolt(false);
    }
  };
  return (
    <Dialog titel={c.chat.titel} zu={zu}>
      <div className="screenshotwahl clipwahl">
        {liste.fehler ? (
          <Kaputt titel={c.ladefehler} fehler={liste.fehler} nochmal={liste.nochmal} />
        ) : !liste.daten ? (
          <Laedt titel={c.laedt} />
        ) : !liste.daten.length ? (
          <Zustand titel={c.chat.leer} text={c.chat.leerText} />
        ) : (
          <ul>
            {liste.daten.map((x) => {
              const gross = x.groesse > CHATGRENZE;
              return (
                <li key={x.id}>
                  <button type="button" disabled={gross || holt} aria-label={gross ? `${x.name}: ${c.chat.zuGross}` : c.chat.waehlen(x.name)} onClick={() => void nehmen(x)}>
                    {x.titelbild ? <img src={bildVomClip(x.id)} alt="" loading="lazy" draggable={false} /> : <Film aria-hidden />}
                    {x.sekunden !== null && <span className="clipdauer">{uhr(x.sekunden)}</span>}
                  </button>
                  <b>{x.name}</b>
                  <small data-gross={gross || undefined}>
                    {gross ? `${groesse(x.groesse, sprache)}, ${c.chat.zuGross}` : `${zeitpunkt(x.zeit, sprache)} · ${groesse(x.groesse, sprache)}`}
                  </small>
                  {gross && x.sekunden !== null && (
                    <button
                      type="button"
                      className="textknopf"
                      onClick={() => {
                        zu();
                        zumSchneiden(x);
                      }}
                    >
                      {c.schneiden}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Dialog>
  );
}
