import { useCallback, useEffect, useMemo, useState } from "react";
import { befehle } from "../../bruecke/befehle";
import type { Aussehen, Fehler, Skin } from "../../bruecke/typen";
import { abdruck, armeErkennen, skinLaden } from "../../skin3d/textur";
import { alsFehler, useDaten } from "../../speicher/daten";

/** Skin, den der Spieler trägt, der aber nicht in der Sammlung liegt */
export const FREMD = "getragen";

const abdruckVon = async (bild: string) => {
  const l = await skinLaden(bild);
  return { abdruck: abdruck(l), arme: armeErkennen(l) };
};

/** Sammlung und das Aussehen des aktiven Kontos, samt der Frage, welcher Skin gerade getragen wird */
export function useSkins() {
  const [skins, setSkins] = useState<Skin[] | null>(null);
  const [fehler, setFehler] = useState<Fehler | null>(null);
  const [aussehen, setAussehen] = useState<{ konto: string; wert: Aussehen } | null>(null);
  const [aussehenFehler, setAussehenFehler] = useState<{ konto: string; fehler: Fehler } | null>(null);
  const [abdruecke, setAbdruecke] = useState<ReadonlyMap<string, string>>(new Map());
  const konto = useDaten((s) => s.konten?.find((k) => k.aktiv) ?? null);
  const kontoId = konto && !konto.neuanmeldung_noetig ? konto.id : null;

  const sammlungLaden = useCallback(async () => {
    try {
      const { skins: liste } = await befehle.skins_liste();
      setFehler(null);
      setSkins(liste);
    } catch (f) {
      setFehler(alsFehler(f));
    }
  }, []);
  const aussehenLaden = useCallback(async () => {
    if (!kontoId) return;
    try {
      const wert = await befehle.aussehen({ konto: kontoId });
      setAussehenFehler(null);
      setAussehen({ konto: kontoId, wert });
    } catch (f) {
      setAussehenFehler({ konto: kontoId, fehler: alsFehler(f) });
    }
  }, [kontoId]);

  useEffect(() => {
    const uhr = setTimeout(() => void sammlungLaden());
    return () => clearTimeout(uhr);
  }, [sammlungLaden]);
  useEffect(() => {
    const uhr = setTimeout(() => void aussehenLaden());
    return () => clearTimeout(uhr);
  }, [aussehenLaden]);

  const jetzt = aussehen && aussehen.konto === kontoId ? aussehen.wert : null;

  // Mojang packt Bilder neu ein; verglichen werden deshalb die Bildpunkte.
  useEffect(() => {
    const offen = [jetzt?.skin, ...(skins ?? []).map((s) => s.bild)].filter((b): b is string => !!b && !abdruecke.has(b));
    if (!offen.length) return;
    let da = true;
    void Promise.all(offen.map(async (b) => [b, await abdruckVon(b).then((a) => a.abdruck, () => "")] as const)).then((neu) => {
      if (da) setAbdruecke((alt) => new Map([...alt, ...neu]));
    });
    return () => {
      da = false;
    };
  }, [skins, jetzt, abdruecke]);

  /** Kennung des getragenen Skins; `null`: Standard-Skin oder noch unbekannt */
  const getragen = useMemo(() => {
    if (!jetzt?.skin) return null;
    const mein = abdruecke.get(jetzt.skin);
    if (mein === undefined) return null;
    const gleiche = (skins ?? []).filter((s) => s.bild && mein && abdruecke.get(s.bild) === mein);
    return (gleiche.find((s) => s.arme === jetzt.arme) ?? gleiche[0])?.id ?? FREMD;
  }, [jetzt, skins, abdruecke]);

  return {
    skins,
    fehler,
    sammlungLaden,
    konto,
    angemeldet: kontoId !== null,
    aussehen: jetzt,
    aussehenFehler: aussehenFehler && aussehenFehler.konto === kontoId ? aussehenFehler.fehler : null,
    aussehenLaden,
    aussehenSetzen: (wert: Aussehen) => {
      if (kontoId) setAussehen({ konto: kontoId, wert });
    },
    getragen,
  };
}

/** Datei und Link verraten die Arme nicht, das Bild schon. */
export async function armeNachsehen(skin: Skin): Promise<Skin> {
  if (!skin.bild) return skin;
  const { arme } = await abdruckVon(skin.bild);
  if (arme === skin.arme) return skin;
  await befehle.skin_aendern({ skin: skin.id, name: skin.name, arme });
  return { ...skin, arme };
}
