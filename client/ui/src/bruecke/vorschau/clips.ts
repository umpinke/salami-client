/**
 * Nachgebaute Clips. Ohne den Schalter `clips` gibt es sie nicht, wie unter Linux. `clips` = an | aus | leer | laeuft | sucht | pausiert |
 * speichert | recht | absturz | hinweise | voll | ladefehler | kaputt | steht (Schneiden endet nie) | viele.
 */
import type { Clip, Clipbefehle, Clipeinstellungen, Clipstand } from "../clips";
import film from "./clip.webm?url";
import { fehler, wahl, warten, type Nachbau, type Umfeld } from "./umfeld";

const TAG = 86_400_000;
const MB = 1e6;
const NAMEN = ["Clutch im Bedwars", "Elytra-Flug", "Clip vom Di., 08-16", "Drachenkampf", "Galaxie-Base", "Creeper im Wohnzimmer", "Sprung ins Wasser", "Endlich Netherit"];

let nummer = 0;
const clip = (name: string, vor: number, mb: number, rest: Partial<Clip> = {}): Clip => ({
  id: String(++nummer).padStart(16, "0"),
  name,
  groesse: mb * MB,
  zeit: Date.now() - vor,
  sekunden: 30,
  breite: 1280,
  hoehe: 720,
  bilder: 60,
  spiel: "Minecraft 1.21.11",
  favorit: false,
  eigen: true,
  titelbild: true,
  streifen: { count: 10, width: 160, height: 90 },
  ...rest,
});

const szene = (saat: number) => {
  const h = (saat * 47) % 360;
  const berg = Array.from({ length: 16 }, (_, x) => `<rect x="${x * 2}" y="${10 + Math.round(3 * Math.sin((x + saat) / 2))}" width="2" height="12" fill="hsl(${h + 60} 32% ${24 + ((x + saat) % 3) * 3}%)"/>`).join("");
  return `<rect width="32" height="18" fill="hsl(${h} 42% 30%)"/><rect width="32" height="7" fill="hsl(${h} 46% 22%)"/><rect x="${(saat * 7) % 26}" y="3" width="3" height="3" fill="#fff3c4"/>${berg}`;
};
const svg = (breite: number, inhalt: string) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${breite} 18" width="${breite * 16}" height="288" shape-rendering="crispEdges" preserveAspectRatio="none">${inhalt}</svg>`)}`;

export function clipbild(pfad: string): string | null {
  const [art, id = ""] = pfad.split("/");
  const saat = Number(id);
  if (art === "clip") return wahl("clips") === "kaputt" ? "data:video/mp4,kaputt" : film;
  if (art === "clipbild") return svg(32, szene(saat));
  if (art === "clipstreifen") return svg(320, Array.from({ length: 10 }, (_, i) => `<svg x="${i * 32}" width="32" height="18">${szene(saat + i / 4)}</svg>`).join(""));
  return null;
}

export function clips(u: Umfeld): Nachbau<keyof Clipbefehle> {
  const art = wahl("clips");
  let e: Clipeinstellungen = {
    enabled: art !== "aus" && art !== "aus-voll",
    quality: "standard",
    width: 1280,
    height: 720,
    fps: 60,
    bitrate_kbps: 8000,
    encoder: "auto",
    capture_audio: true,
    game_volume: 1,
    capture_microphone: false,
    microphone_device_id: null,
    microphone_volume: 1,
    output_dir: null,
    max_storage_gb: 20,
    pre_roll_seconds: 30,
    post_roll_seconds: 0,
    hotkey_save: "F8",
    hotkey_toggle: "Shift+F8",
  };
  const stand: Clipstand = {
    verfuegbar: art !== "",
    stand:
      art === "laeuft" || art === "speichert" || art === "hinweise"
        ? { art: "laeuft", sekunden: 30 }
        : art === "sucht"
          ? { art: "wartet" }
          : art === "pausiert"
            ? { art: "pausiert" }
            : art === "recht"
              ? { art: "fehler", grund: "kein_recht" }
              : art === "absturz"
                ? { art: "fehler", grund: "abgestuerzt" }
                : { art: "aus" },
    speichert: art === "speichert",
    hinweise: art === "hinweise" ? ["taste_belegt", "kein_spielton"] : [],
  };
  let liste =
    art === "leer" || art === "aus"
      ? []
      : [
          clip(NAMEN[0] ?? "", 12 * 60_000, 36, { favorit: true }),
          clip(NAMEN[1] ?? "", 3_700_000, 37),
          clip(NAMEN[2] ?? "", TAG * 1.3, 62, { sekunden: 45 }),
          clip(NAMEN[3] ?? "", TAG * 1.5, 52),
          clip(NAMEN[4] ?? "", TAG * 2.4, 62, { sekunden: 92.4 }),
          clip("Aus dem alten Launcher", TAG * 9, 28, { titelbild: false, streifen: null }),
          clip("Urlaub", TAG * 40, 18, { eigen: false, spiel: null, sekunden: null, titelbild: false, streifen: null }),
          ...(art === "viele" ? Array.from({ length: 400 }, (_, i) => clip(`${NAMEN[i % NAMEN.length]} ${i + 2}`, TAG * (3 + i / 4), 30 + (i % 30))) : []),
        ];
  // Zweimal, weil React im Strengmodus doppelt lädt
  let ladefehler = art === "ladefehler" ? 2 : 0;
  const melden = () => u.sende("clips_stand", structuredClone(stand));
  const weg = new Map<string, Clip>();
  const finden = (id: string) => {
    const c = liste.find((x) => x.id === id);
    if (!c) throw fehler("fehlt", "Diesen Clip gibt es nicht mehr.");
    return c;
  };
  const tauschen = (neu: Clip) => {
    liste = liste.map((c) => (c.id === neu.id ? neu : c));
    u.sende("clips_geaendert", null);
    return neu;
  };
  const einstellen = (neu: Partial<Clipeinstellungen>) => {
    e = { ...e, ...neu };
    u.sende("einstellungen_geaendert", null);
    return { ...e };
  };
  const stufen = { low: [640, 360, 24, 1500], standard: [1280, 720, 60, 8000], high: [1920, 1080, 60, 14_000] } as const;
  return {
    clips_stand: () => structuredClone(stand),
    async clips_liste() {
      await warten(60);
      if (ladefehler > 0) {
        ladefehler--;
        throw fehler("system", "Der Clip-Ordner ist gerade nicht erreichbar.", "Steckt die Festplatte noch?");
      }
      const belegt = art === "voll" ? 19.4e9 : liste.reduce((a, c) => a + c.groesse, 0) + (liste.length ? 3e9 : 0);
      return { clips: structuredClone(liste), belegt, hoechstens: e.max_storage_gb ? e.max_storage_gb * 1e9 : null };
    },
    async clips_aufnahme({ was }) {
      if (was === "speichern") {
        stand.speichert = true;
        melden();
        await warten(700);
        stand.speichert = false;
        const neu = clip(`Clip ${nummer}`, 0, 38);
        liste = [neu, ...liste];
        melden();
        u.sende("clips_geaendert", null);
        u.sende("clip_gespeichert", neu.name);
      } else {
        stand.stand = was === "pause" ? { art: "pausiert" } : { art: "laeuft", sekunden: 1 };
        melden();
      }
      return null;
    },
    clips_ordner_oeffnen: () => null,
    clips_rechte_oeffnen: () => null,
    clips_mikrofone: () => [
      { id: "a", name: "Headset" },
      { id: "b", name: "Webcam" },
    ],
    clips_einstellungen: () => ({ ...e }),
    clips_einstellungen_aendern({ aenderung: a }) {
      const s = a.quality && a.quality !== "custom" ? stufen[a.quality] : null;
      return einstellen({ ...a, ...(s && { width: s[0], height: s[1], fps: s[2], bitrate_kbps: s[3] }) });
    },
    clips_ordner_waehlen: () => einstellen({ output_dir: "D:\\Videos\\Clips" }),
    clips_ordner_zuruecksetzen: () => einstellen({ output_dir: null }),
    async clip_einzelheiten({ clip: id }) {
      await warten(300);
      const c = finden(id);
      const sekunden = c.sekunden ?? 0;
      const pegel = (f: number) => Array.from({ length: Math.round(sekunden * 5) }, (_, i) => Math.abs(Math.sin(i / f) * Math.sin(i / 11)) * 0.9);
      return { sekunden, schnittstellen: Array.from({ length: Math.floor(sekunden) }, (_, i) => i), ton: [{ name: "mix", pegel: pegel(2) }, { name: "game", pegel: pegel(3.3) }], pegelschritt: 0.2 };
    },
    clip_umbenennen({ clip: id, name }) {
      if (/[<>:"/\\|?*]/.test(name)) throw fehler("name", "Dieser Name geht nicht.", "Lass Zeichen wie / oder ? weg.");
      return tauschen({ ...finden(id), name });
    },
    clip_favorit: ({ clip: id, an }) => tauschen({ ...finden(id), favorit: an }),
    clip_loeschen({ clip: id }) {
      weg.set(id, finden(id));
      liste = liste.filter((c) => c.id !== id);
      u.sende("clips_geaendert", null);
      return id;
    },
    clip_wiederherstellen({ marke }) {
      const c = weg.get(marke);
      if (!c) throw fehler("verfallen", "Das geht nicht mehr.");
      weg.delete(marke);
      liste = [...liste, c];
      u.sende("clips_geaendert", null);
      return c;
    },
    // Mit `clips=ohnebild` lässt es sich nie speichern.
    clip_titelbild({ clip: id }) {
      if (art === "ohnebild") throw fehler("system", "Nicht gespeichert.");
      return finden(id);
    },
    async clip_schneiden({ clip: id, ab, bis, vorgang }) {
      const alt = finden(id);
      for (let i = 0; i < (art === "steht" ? 1e6 : 6); i++) {
        await warten(100);
        if (u.abbrueche.has(vorgang)) throw fehler("abgebrochen", "Abgebrochen.", "", { abbruch: true });
      }
      const laenge = alt.sekunden ?? 1;
      const neu = clip(`${alt.name} (2)`, 0, (alt.groesse / MB) * ((bis - ab) / laenge), { sekunden: bis - ab });
      liste = [neu, ...liste];
      u.sende("clips_geaendert", null);
      return neu;
    },
    clip_anhaengen({ clip: id }) {
      const c = finden(id);
      return { datei: `clip-${id}`, name: `${c.name}.mp4`, groesse: c.groesse };
    },
  };
}
