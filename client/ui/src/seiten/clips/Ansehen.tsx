import { FolderOpen, Pencil, Scissors, SendHorizontal, Star, Trash2 } from "lucide-react";
import { useCallback, useRef, useState } from "react";
import { Dialog } from "../../bausteine/Dialog";
import { Knopf, Symbolknopf } from "../../bausteine/Knopf";
import { Spieler } from "../../bausteine/Spieler";
import { Zustand } from "../../bausteine/Zustand";
import { bildVomClip, filmVomClip, type Clip } from "../../bruecke/clips";
import { useAnsicht } from "../../speicher/ansicht";
import { useT } from "../../sprache";
import { groesse } from "../profil/teile";
import { ordnerOeffnen } from "./Karte";
import { useFilmbilder } from "./filmbilder";
import { OHNE, Schneiden, type Wahl } from "./Schneiden";
import { favorit, useClips } from "./speicher";
import { Loeschen, Senden, Umbenennen, zeitpunkt } from "./teile";

function Ansicht({ clip, kaputt }: { clip: Clip; kaputt: boolean }) {
  const t = useT().clips;
  const sprache = useAnsicht((s) => s.sprache);
  const [dialog, setDialog] = useState<"name" | "weg" | "senden" | null>(null);
  const zu = () => setDialog(null);
  const masse = clip.breite && clip.hoehe ? `${clip.breite} × ${clip.hoehe}${clip.bilder ? `, ${Math.round(clip.bilder)} fps` : ""}` : null;
  return (
    <>
      <div className="clipteil">
        <p className="leise">{[clip.spiel ?? (clip.eigen ? "Minecraft" : t.fremd), zeitpunkt(clip.zeit, sprache), groesse(clip.groesse, sprache), masse].filter(Boolean).join(" · ")}</p>
      </div>
      <div className="dialog-fuss">
        <div className="links clipleiste">
          <Symbolknopf name={clip.favorit ? t.favoritWeg : t.favorit} gedrueckt={clip.favorit} onClick={() => void favorit(clip)}>
            <Star />
          </Symbolknopf>
          <Symbolknopf name={t.umbenennen} onClick={() => setDialog("name")}>
            <Pencil />
          </Symbolknopf>
          <Symbolknopf name={t.ordner} onClick={ordnerOeffnen}>
            <FolderOpen />
          </Symbolknopf>
          <Symbolknopf name={t.loeschen} onClick={() => setDialog("weg")}>
            <Trash2 />
          </Symbolknopf>
        </div>
        <Knopf symbol={<SendHorizontal aria-hidden />} onClick={() => setDialog("senden")}>
          {t.senden}
        </Knopf>
        <Knopf stufe="haupt" symbol={<Scissors aria-hidden />} disabled={clip.sekunden === null || kaputt} onClick={() => useClips.setState({ offen: { clip: clip.id, schneiden: true } })}>
          {t.schneiden}
        </Knopf>
      </div>
      {dialog === "name" && <Umbenennen clip={clip} zu={zu} />}
      {dialog === "weg" && <Loeschen clip={clip} zu={zu} />}
      {dialog === "senden" && <Senden clip={clip} zu={zu} />}
    </>
  );
}

/** Ein Fenster für beides: Der Film bleibt stehen, nur was darunter liegt, wechselt. */
function Schau({ clip, schneiden, zu }: { clip: Clip; schneiden: boolean; zu: () => void }) {
  const t = useT().clips;
  const [kaputt, setKaputt] = useState(false);
  const [wahl, setWahl] = useState<Wahl | null>(null);
  const film = useRef<HTMLVideoElement>(null);
  const schliessen = useRef(zu);
  const gemalt = useFilmbilder((s) => s.titel[clip.id]);
  const nichtLesbar = useCallback(() => setKaputt(true), []);
  const zurueck = () => {
    setWahl(null);
    useClips.setState({ offen: { clip: clip.id, schneiden: false } });
  };
  return (
    <Dialog titel={schneiden ? t.schnitt.titel(clip.name) : clip.name} zu={() => schliessen.current()}>
      <div className="clipschau" data-schneidet={schneiden || undefined}>
        {kaputt ? (
          <Zustand fehler titel={t.kaputt} text={t.kaputtText} knoepfe={<Knopf onClick={ordnerOeffnen}>{t.ordner}</Knopf>} />
        ) : (
          <Spieler
            film={film}
            url={filmVomClip(clip.id)}
            name={clip.name}
            kaputt={nichtLesbar}
            autoPlay={!schneiden}
            poster={clip.titelbild ? bildVomClip(clip.id) : gemalt}
            sekunden={clip.sekunden}
            teil={schneiden ? (wahl?.schnitt ?? { ab: 0, bis: clip.sekunden ?? Infinity }) : null}
            stumm={schneiden && wahl?.ton === OHNE}
            fokus
          />
        )}
        {schneiden ? <Schneiden clip={clip} film={film} wahl={wahl} waehlen={setWahl} zurueck={zurueck} schliessenRef={schliessen} /> : <Ansicht clip={clip} kaputt={kaputt} />}
      </div>
    </Dialog>
  );
}

/** Der offene Clip, zum Ansehen oder Schneiden */
export function Offener() {
  const offen = useClips((s) => s.offen);
  const clip = useClips((s) => s.liste?.clips.find((c) => c.id === s.offen?.clip));
  if (!offen || !clip) return null;
  return <Schau key={clip.id} clip={clip} schneiden={offen.schneiden} zu={() => useClips.setState({ offen: null })} />;
}
