import { FolderOpen, Pencil, Scissors, SendHorizontal, Star, Trash2 } from "lucide-react";
import { useCallback, useState } from "react";
import { Dialog } from "../../bausteine/Dialog";
import { Knopf, Symbolknopf } from "../../bausteine/Knopf";
import { Video } from "../../bausteine/Video";
import { Zustand } from "../../bausteine/Zustand";
import { bildVomClip, filmVomClip, type Clip } from "../../bruecke/clips";
import { useAnsicht } from "../../speicher/ansicht";
import { useT } from "../../sprache";
import { groesse } from "../profil/teile";
import { ordnerOeffnen } from "./Karte";
import { Schneiden } from "./Schneiden";
import { favorit, useClips } from "./speicher";
import { Loeschen, Senden, Umbenennen, zeitpunkt } from "./teile";

function Schau({ clip, zu }: { clip: Clip; zu: () => void }) {
  const t = useT().clips;
  const sprache = useAnsicht((s) => s.sprache);
  const [kaputt, setKaputt] = useState(false);
  const [dialog, setDialog] = useState<"name" | "weg" | "senden" | null>(null);
  const nichtLesbar = useCallback(() => setKaputt(true), []);
  const masse = clip.breite && clip.hoehe ? `${clip.breite} × ${clip.hoehe}${clip.bilder ? `, ${Math.round(clip.bilder)} fps` : ""}` : null;
  return (
    <Dialog
      titel={clip.name}
      zu={zu}
      fuss={
        <>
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
        </>
      }
    >
      <div className="clipschau">
        {kaputt ? (
          <Zustand fehler titel={t.kaputt} text={t.kaputtText} knoepfe={<Knopf onClick={ordnerOeffnen}>{t.ordner}</Knopf>} />
        ) : (
          <div className="clipfilm">
            <Video url={filmVomClip(clip.id)} name={clip.name} kaputt={nichtLesbar} autoPlay poster={clip.titelbild ? bildVomClip(clip.id) : undefined} data-fokus />
          </div>
        )}
        <p className="leise">{[clip.spiel ?? (clip.eigen ? "Minecraft" : t.fremd), zeitpunkt(clip.zeit, sprache), groesse(clip.groesse, sprache), masse].filter(Boolean).join(" · ")}</p>
      </div>
      {dialog === "name" && <Umbenennen clip={clip} zu={() => setDialog(null)} />}
      {dialog === "weg" && <Loeschen clip={clip} zu={() => setDialog(null)} />}
      {dialog === "senden" && (
        <Senden
          clip={clip}
          zu={() => setDialog(null)}
        />
      )}
    </Dialog>
  );
}

/** Der offene Clip, zum Ansehen oder Schneiden */
export function Offener() {
  const offen = useClips((s) => s.offen);
  const clip = useClips((s) => s.liste?.clips.find((c) => c.id === s.offen?.clip));
  if (!offen || !clip) return null;
  const zu = () => useClips.setState({ offen: null });
  return offen.schneiden ? (
    <Schneiden key={clip.id} clip={clip} zurueck={() => useClips.setState({ offen: { clip: clip.id, schneiden: false } })} zu={zu} />
  ) : (
    <Schau key={clip.id} clip={clip} zu={zu} />
  );
}
