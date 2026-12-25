import { useEffect, useRef, useState } from "react";
import type { Spieler } from "../bruecke/dienste";
import { MiniScheibe } from "../scheibe/MiniScheibe";
import { useAussehen } from "../seiten/freunde/koepfe";
import { skinLaden } from "../skin3d/textur";
import { Anruffigur } from "./figur";
import { live, pegelDu } from "./speicher";

type Wer = "ich" | "du";
/** Ab hier gilt es als Sprechen. */
const LAUT = 0.06;

/** Setzt `data-spricht` direkt am Element: React müsste dafür zehnmal je Sekunde neu zeichnen. */
export function useSpricht<E extends HTMLElement>(wer: Wer) {
  const stelle = useRef<E>(null);
  useEffect(() => {
    const uhr = setInterval(() => {
      const laut = (wer === "du" ? Math.max(pegelDu(), live.du.level) : live.ich.level) > LAUT;
      stelle.current?.toggleAttribute("data-spricht", laut);
    }, 100);
    return () => clearInterval(uhr);
  }, [wer]);
  return stelle;
}

/** Figur, die sich nach der Haltung bewegt. Ohne WebGL steht nur das Gesicht da. */
export function Lebendfigur({ von, wer }: { von: Spieler; wer: Wer }) {
  const { stelle, aussehen } = useAussehen<HTMLDivElement>(von.uuid);
  const [flach, setFlach] = useState(false);
  const skin = aussehen?.skin;
  const arme = aussehen?.arme;
  useEffect(() => {
    const kasten = stelle.current;
    if (!kasten || !skin || !arme) return;
    let figur: Anruffigur;
    try {
      figur = new Anruffigur();
    } catch {
      const uhr = setTimeout(() => setFlach(true));
      return () => clearTimeout(uhr);
    }
    let weg = false;
    let bild = 0;
    let zuletzt = 0;
    const ruhig = window.matchMedia("(prefers-reduced-motion: reduce)");
    const mass = () => figur.groesse(Math.max(1, kasten.clientWidth), Math.max(1, kasten.clientHeight), Math.min(2, window.devicePixelRatio));
    const malen = (zeit: number) => {
      bild = requestAnimationFrame(malen);
      // 30 Bilder je Sekunde reichen: Daneben läuft oft ein Spiel.
      if (zeit - zuletzt < 30) return;
      zuletzt = zeit;
      figur.stellen(live[wer], ruhig.matches ? 0 : zeit / 1000, ruhig.matches ? 0 : 0.35);
    };
    const beobachter = new ResizeObserver(mass);
    void skinLaden(skin).then(
      (l) => {
        if (weg) return;
        mass();
        figur.anziehen(l, arme);
        kasten.append(figur.flaeche);
        beobachter.observe(kasten);
        bild = requestAnimationFrame(malen);
      },
      () => !weg && setFlach(true),
    );
    return () => {
      weg = true;
      cancelAnimationFrame(bild);
      beobachter.disconnect();
      figur.weg();
    };
  }, [stelle, skin, arme, wer]);
  return (
    <div className="lebendfigur" ref={stelle}>
      {flach && aussehen && <img src={aussehen.kopf} alt="" draggable={false} />}
    </div>
  );
}

/** Der andere groß, man selbst klein in der Ecke */
export function Buehne({ du, ich, duZeigt, ichZeige, ichName }: { du: Spieler; ich: Spieler | null; duZeigt: boolean; ichZeige: boolean; ichName: string }) {
  const rahmen = useSpricht<HTMLDivElement>("du");
  const eigener = useSpricht<HTMLDivElement>("ich");
  const { stelle, aussehen } = useAussehen<HTMLDivElement>(du.uuid);
  return (
    <div className="anrufbuehne" ref={rahmen} aria-hidden>
      <MiniScheibe saat={du.uuid} className="anrufscheibe" />
      {duZeigt ? (
        <Lebendfigur von={du} wer="du" />
      ) : (
        <div className="anrufgesicht" ref={stelle}>
          {aussehen ? <img src={aussehen.kopf} alt="" draggable={false} /> : du.name.slice(0, 1).toUpperCase()}
        </div>
      )}
      {ichZeige && ich && (
        <div className="anrufich" ref={eigener}>
          <Lebendfigur von={ich} wer="ich" />
          <small>{ichName}</small>
        </div>
      )}
    </div>
  );
}
