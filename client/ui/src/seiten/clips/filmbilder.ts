/** Vorschaubild und Filmstreifen aus dem Film selbst, für Clips, zu denen beides fehlt (etwa aus dem früheren Launcher). */
import { create } from "zustand";
import { befehle } from "../../bruecke/befehle";
import { filmVomClip, type Clip } from "../../bruecke/clips";
import { titelstelle } from "./modell";
import { clipErsetzen } from "./speicher";

type Bilder = Record<string, string>;
export const useFilmbilder = create<{ titel: Bilder; streifen: Bilder }>(() => ({ titel: {}, streifen: {} }));

const GEDULD = 15_000;
const STREIFENBILDER = 12;

const warten = (v: HTMLVideoElement, ereignis: string) =>
  new Promise<void>((gut, schlecht) => {
    const ende = (tun: () => void) => () => {
      clearTimeout(frist);
      v.removeEventListener(ereignis, ja);
      v.removeEventListener("error", nein);
      tun();
    };
    const ja = ende(gut);
    const nein = ende(() => schlecht(new Error("Film nicht lesbar")));
    const frist = setTimeout(nein, GEDULD);
    v.addEventListener(ereignis, ja);
    v.addEventListener("error", nein);
  });

async function oeffnen(v: HTMLVideoElement, quelle: string) {
  const da = warten(v, "loadeddata");
  v.src = quelle;
  await da;
}

/** Öffnet den Film unsichtbar und malt die Stellen nebeneinander. `stellen` bekommt die Länge in Sekunden. */
async function malen(url: string, breite: number, hoehe: number | null, stellen: (laenge: number) => number[]): Promise<string> {
  const v = document.createElement("video");
  v.muted = true;
  v.preload = "auto";
  // Sonst gibt die Leinwand ihr Bild nicht heraus.
  v.crossOrigin = "anonymous";
  let blob: string | null = null;
  try {
    // Wie in bausteine/Video: WebKit spielt aus dem eigenen Schema nicht ab.
    const direkt = !url.startsWith("salami-bild:");
    const geladen = direkt && (await oeffnen(v, url).then(() => true, () => false));
    if (!geladen) {
      const r = await fetch(url);
      if (!r.ok) throw new Error(String(r.status));
      blob = URL.createObjectURL(await r.blob());
      await oeffnen(v, blob);
    }
    if (!v.videoWidth || !Number.isFinite(v.duration)) throw new Error("kein Bild");
    const alle = stellen(v.duration);
    const h = hoehe ?? Math.round((breite * v.videoHeight) / v.videoWidth);
    const flaeche = document.createElement("canvas");
    flaeche.width = breite * alle.length;
    flaeche.height = h;
    const stift = flaeche.getContext("2d");
    if (!stift) throw new Error("keine Leinwand");
    for (const [i, s] of alle.entries()) {
      if (Math.abs(v.currentTime - s) > 0.01) {
        const da = warten(v, "seeked");
        v.currentTime = s;
        await da;
      }
      stift.drawImage(v, i * breite, 0, breite, h);
    }
    return flaeche.toDataURL("image/jpeg", 0.8);
  } finally {
    v.removeAttribute("src");
    v.load();
    if (blob) URL.revokeObjectURL(blob);
  }
}

// Immer nur ein Film auf einmal, und nur, solange ihn noch jemand sehen will.
let kette: Promise<unknown> = Promise.resolve();
const gescheitert = new Set<string>();
const gewollt = new Set<string>();

function anstellen(schluessel: string, arbeit: () => Promise<void>): () => void {
  if (gescheitert.has(schluessel) || gewollt.has(schluessel)) return () => {};
  gewollt.add(schluessel);
  kette = kette.then(async () => {
    if (!gewollt.has(schluessel)) return;
    try {
      await arbeit();
    } catch {
      gescheitert.add(schluessel);
    }
    gewollt.delete(schluessel);
  });
  return () => void gewollt.delete(schluessel);
}

/** Holt das Vorschaubild und merkt es für immer. Liefert den Weg, es sich anders zu überlegen. */
export function titelbildHolen(clip: Clip): () => void {
  if (useFilmbilder.getState().titel[clip.id]) return () => {};
  return anstellen(`titel/${clip.id}`, async () => {
    const bild = await malen(filmVomClip(clip.id), 640, null, (l) => [titelstelle(l)]);
    useFilmbilder.setState((s) => ({ titel: { ...s.titel, [clip.id]: bild } }));
    if (clip.titelbild) return;
    // Lässt es sich nicht speichern, gilt es bis zum Beenden.
    await befehle.clip_titelbild({ clip: clip.id, bild: bild.slice(bild.indexOf(",") + 1) }).then((c) => clipErsetzen(clip.id, c), () => {});
  });
}

export function streifenHolen(clip: Clip): () => void {
  if (useFilmbilder.getState().streifen[clip.id]) return () => {};
  return anstellen(`streifen/${clip.id}`, async () => {
    const bild = await malen(filmVomClip(clip.id), 160, 90, (l) => Array.from({ length: STREIFENBILDER }, (_, i) => (l * (i + 0.5)) / STREIFENBILDER));
    useFilmbilder.setState((s) => ({ streifen: { ...s.streifen, [clip.id]: bild } }));
  });
}
export const streifenanzahl = STREIFENBILDER;
