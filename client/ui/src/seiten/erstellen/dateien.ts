import { useCallback, useEffect, useRef, useState } from "react";
import { befehle } from "../../bruecke/befehle";
import type { Fehler, Id, Ordnereintrag } from "../../bruecke/typen";
import { alsFehler } from "../../speicher/daten";
import type { Kinder } from "./auswahl";

const GLEICHZEITIG = 4;
/** Danach bleibt die Größe offen; ein Profil mit so vielen Ordnern zählt man nicht nebenbei. */
const HOECHSTENS = 4000;

interface Stand {
  wurzel?: Ordnereintrag[];
  fehler?: Fehler;
  kinder: Kinder;
  /** fehlt, solange noch gezählt wird */
  bytes: Record<string, number>;
}

/** Der Spielordner eines Profils mit Größen, die nach und nach eintreffen */
export function useDateien(profil: Id): Stand & { nochmal: () => void } {
  const [s, setS] = useState<Stand>({ kinder: {}, bytes: {} });
  const nr = useRef(0);

  const laden = useCallback(async () => {
    const meine = ++nr.current;
    const gilt = () => meine === nr.current;
    const kinder: Record<string, Ordnereintrag[]> = {};
    const bytes: Record<string, number> = {};
    let frei = GLEICHZEITIG;
    let gerufen = 0;
    const warten: (() => void)[] = [];
    const lesen = async (ordner: string) => {
      if (!frei) await new Promise<void>((los) => warten.push(los));
      else frei--;
      try {
        if (!gilt() || ++gerufen > HOECHSTENS) return null;
        return await befehle.profil_dateien({ profil, ordner });
      } catch {
        return null;
      } finally {
        const naechster = warten.shift();
        if (naechster) naechster();
        else frei++;
      }
    };
    const zaehlen = async (e: Ordnereintrag): Promise<number | null> => {
      if (!e.ordner) return (bytes[e.pfad] = e.bytes);
      const drin = await lesen(e.pfad);
      if (!drin) return null;
      kinder[e.pfad] = drin;
      const teile = await Promise.all(drin.map(zaehlen));
      if (teile.includes(null)) return null;
      return (bytes[e.pfad] = teile.reduce<number>((a, b) => a + (b ?? 0), 0));
    };
    let wurzel: Ordnereintrag[];
    try {
      wurzel = await befehle.profil_dateien({ profil, ordner: null });
    } catch (f) {
      if (gilt()) setS({ kinder: {}, bytes: {}, fehler: alsFehler(f) });
      return;
    }
    // Eigene Merkdateien des Launchers gehen den Spieler nichts an.
    wurzel = wurzel.filter((e) => !e.pfad.startsWith(".salami"));
    const zeigen = () => gilt() && setS({ wurzel, kinder: { ...kinder }, bytes: { ...bytes } });
    zeigen();
    await Promise.all(wurzel.map((e) => zaehlen(e).then(zeigen)));
  }, [profil]);

  useEffect(() => {
    const uhr = setTimeout(() => void laden());
    return () => {
      clearTimeout(uhr);
      // eslint-disable-next-line react-hooks/exhaustive-deps -- ein Zähler, kein Element
      nr.current++;
    };
  }, [laden]);
  const nochmal = useCallback(() => {
    setS({ kinder: {}, bytes: {} });
    void laden();
  }, [laden]);
  return { ...s, nochmal };
}
