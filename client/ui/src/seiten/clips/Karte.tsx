import { Ellipsis, Film, FolderOpen, Pencil, Play, Scissors, SendHorizontal, Star, Trash2 } from "lucide-react";
import { memo, useEffect, useRef, useState } from "react";
import type { Stelle } from "../../bausteine/ebene";
import { stelleVon } from "../../bausteine/ebene";
import { Menue } from "../../bausteine/Menue";
import { befehle } from "../../bruecke/befehle";
import { bildVomClip, type Clip } from "../../bruecke/clips";
import { useAnsicht } from "../../speicher/ansicht";
import { fehlerMelden } from "../../speicher/daten";
import { useT } from "../../sprache";
import { groesse } from "../profil/teile";
import { titelbildHolen, useFilmbilder } from "./filmbilder";
import { uhr } from "./modell";
import { favorit, useClips } from "./speicher";
import { Loeschen, Senden, Umbenennen, zeitpunkt } from "./teile";

export const ordnerOeffnen = () => void befehle.clips_ordner_oeffnen().catch(fehlerMelden);

/** Fehlt das Bild, kommt es aus dem Film, sobald die Karte zu sehen ist. */
function Titelbild({ clip }: { clip: Clip }) {
  const gemalt = useFilmbilder((s) => s.titel[clip.id]);
  const [kaputt, setKaputt] = useState(false);
  const platz = useRef<HTMLSpanElement>(null);
  const da = clip.titelbild && !kaputt;
  useEffect(() => {
    const p = platz.current;
    if (da || gemalt || !p) return;
    let absagen = () => {};
    const waechter = new IntersectionObserver((e) => {
      absagen();
      absagen = e.at(-1)?.isIntersecting ? titelbildHolen(clip) : () => {};
    });
    waechter.observe(p);
    return () => {
      waechter.disconnect();
      absagen();
    };
  }, [clip, da, gemalt]);
  if (gemalt) return <img src={gemalt} alt="" draggable={false} />;
  if (da) return <img src={bildVomClip(clip.id)} alt="" loading="lazy" draggable={false} onError={() => setKaputt(true)} />;
  return (
    <span ref={platz} className="clipohnebild">
      <Film aria-hidden />
    </span>
  );
}

export const Karte = memo(function Karte({ clip }: { clip: Clip }) {
  const t = useT().clips;
  const sprache = useAnsicht((s) => s.sprache);
  const [menue, setMenue] = useState<Stelle | null>(null);
  const [dialog, setDialog] = useState<"name" | "weg" | "senden" | null>(null);
  const zu = () => setDialog(null);
  const oeffnen = (schneiden: boolean) => useClips.setState({ offen: { clip: clip.id, schneiden } });
  return (
    <li
      className="clipkarte"
      onContextMenu={(e) => {
        e.preventDefault();
        setMenue({ links: e.clientX, rechts: e.clientX, oben: e.clientY, unten: e.clientY });
      }}
    >
      <button type="button" className="clipbild" aria-label={t.ansehen(clip.name)} onClick={() => oeffnen(false)}>
        <Titelbild clip={clip} />
        <span className="clipstart" aria-hidden>
          <Play />
        </span>
        {clip.sekunden !== null && <span className="clipdauer">{uhr(clip.sekunden)}</span>}
      </button>
      <button type="button" className="clipknopf" data-seite="links" aria-pressed={clip.favorit} aria-label={`${clip.name}: ${t.favorit}`} data-hinweis={clip.favorit ? t.favoritWeg : t.favorit} onClick={() => void favorit(clip)}>
        <Star aria-hidden />
      </button>
      <button type="button" className="clipknopf" data-seite="rechts" aria-label={t.menue(clip.name)} aria-haspopup="menu" aria-expanded={menue !== null} onClick={(e) => setMenue(menue ? null : stelleVon(e.currentTarget))}>
        <Ellipsis aria-hidden />
      </button>
      <div className="clipangaben">
        <b title={clip.name}>{clip.name}</b>
        <span>{clip.spiel ?? (clip.eigen ? "Minecraft" : t.fremd)}</span>
        <span>
          {zeitpunkt(clip.zeit, sprache)} · {groesse(clip.groesse, sprache)}
        </span>
      </div>
      {menue && (
        <Menue
          name={t.menue(clip.name)}
          an={menue}
          seite="rechts"
          zu={() => setMenue(null)}
          punkte={[
            { id: "ansehen", text: t.zeigen, symbol: <Play />, tun: () => oeffnen(false) },
            { id: "schneiden", text: t.schneiden, symbol: <Scissors />, aus: clip.sekunden === null, tun: () => oeffnen(true) },
            { id: "senden", text: t.senden, symbol: <SendHorizontal />, tun: () => setDialog("senden") },
            { id: "name", text: t.umbenennen, symbol: <Pencil />, abgesetzt: true, tun: () => setDialog("name") },
            { id: "ordner", text: t.ordner, symbol: <FolderOpen />, tun: ordnerOeffnen },
            { id: "weg", text: t.loeschen, symbol: <Trash2 />, gefahr: true, abgesetzt: true, tun: () => setDialog("weg") },
          ]}
        />
      )}
      {dialog === "name" && <Umbenennen clip={clip} zu={zu} />}
      {dialog === "weg" && <Loeschen clip={clip} zu={zu} />}
      {dialog === "senden" && <Senden clip={clip} zu={zu} />}
    </li>
  );
});
