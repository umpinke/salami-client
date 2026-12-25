import { useEffect, useRef } from "react";
import { create } from "zustand";
import { befehle } from "../../bruecke/befehle";
import type { Arme, Id } from "../../bruecke/typen";
import { METZGER, skinMalen } from "../../skin3d/beispiel";
import { leinwand, skinLaden, type Leinwand } from "../../skin3d/textur";

export interface Aussehen {
  skin: string;
  arme: Arme;
  /** Gesicht mit Hut, 8×8 */
  kopf: string;
}

const useKoepfe = create<Record<Id, Aussehen | undefined>>(() => ({}));
const unterwegs = new Set<Id>();

function gesicht(skin: Leinwand): string {
  const m = skin.width / 64;
  const [l, c] = leinwand(8, 8);
  c.drawImage(skin, 8 * m, 8 * m, 8 * m, 8 * m, 0, 0, 8, 8);
  c.drawImage(skin, 40 * m, 8 * m, 8 * m, 8 * m, 0, 0, 8, 8);
  return l.toDataURL();
}

async function laden(spieler: Id) {
  if (unterwegs.has(spieler) || useKoepfe.getState()[spieler]) return;
  unterwegs.add(spieler);
  try {
    // Ohne Antwort steht der Standard-Skin da; beim nächsten Zeigen wird noch einmal gefragt.
    const da = await befehle.freund_skin({ spieler }).catch(() => null);
    const skin = da?.skin ?? skinMalen(METZGER);
    const kopf = gesicht(await skinLaden(skin));
    if (da || !useKoepfe.getState()[spieler]) useKoepfe.setState({ [spieler]: { skin, arme: da?.arme ?? "classic", kopf } });
  } catch {
    // Der Buchstabe bleibt stehen.
  } finally {
    unterwegs.delete(spieler);
  }
}

/** Holt den Skin erst, wenn das Bauteil zu sehen ist: In langen Listen wären es sonst hundert Anfragen auf einmal. */
export function useAussehen<E extends Element>(spieler: Id) {
  const stelle = useRef<E>(null);
  const da = useKoepfe((s) => s[spieler]);
  useEffect(() => {
    const e = stelle.current;
    if (!e || typeof IntersectionObserver === "undefined") return;
    const beobachter = new IntersectionObserver((x) => {
      if (!x.some((y) => y.isIntersecting)) return;
      beobachter.disconnect();
      void laden(spieler);
    });
    beobachter.observe(e);
    return () => beobachter.disconnect();
  }, [spieler]);
  return { stelle, aussehen: da };
}
