/** Beispieldaten für die Befehle aus Runde 2, eingehängt in `index.ts`. Spätere Bereiche dürfen sie überschreiben. */
import type { Befehl, Befehle } from "../befehle";
import type { Aufraeumposten, Dateiart, Hintergrund, Javafund, Protokolldatei, Protokollteil } from "../typen";

type Nachbau = { [B in Befehl]?: (a: Parameters<Befehle[B]>[0]) => ReturnType<Befehle[B]> | Promise<ReturnType<Befehle[B]>> };

const warten = (ms: number) => new Promise<void>((weiter) => setTimeout(weiter, ms));
const STUNDE = 3_600_000;
const MIB = 1 << 20;

const javas = (): Javafund[] => [
  { java: "java-1", programm: "/daten/meta/java/mojang-java-runtime-epsilon-linux/bin/java", version: "25.0.1", haupt: 25, bauart: "x64", bit64: true, herkunft: "launcher" },
  { java: "java-2", programm: "/usr/lib/jvm/java-21-openjdk-amd64/bin/java", version: "21.0.9", haupt: 21, bauart: "x64", bit64: true, herkunft: "umgebung" },
  { java: "java-3", programm: "/usr/lib/jvm/temurin-17-jdk/bin/java", version: "17.0.17", haupt: 17, bauart: "x64", bit64: true, herkunft: "system" },
  { java: "java-4", programm: "/opt/java/jre1.8.0_202/bin/java", version: "1.8.0_202", haupt: 8, bauart: "x86", bit64: false, herkunft: "system" },
];

const protokolle = (): Protokolldatei[] => {
  const datei = (datei: string, art: Protokolldatei["art"], bytes: number, stunden: number): Protokolldatei => ({
    datei,
    name: datei.slice(datei.indexOf("/") + 1),
    art,
    bytes,
    gepackt: datei.endsWith(".gz"),
    geaendert: Date.now() - stunden * STUNDE,
  });
  return [
    datei("logs/latest.log", "aktuell", 312_400, 0.1),
    datei("laeufe/20261224-180210-a1b2c3", "lauf", 298_100, 0.1),
    datei("crash-reports/crash-2026-12-24_18.02.11-client.txt", "absturz", 48_200, 5),
    datei("logs/2026-12-23-2.log.gz", "aelter", 22_700, 26),
    datei("logs/2026-12-23-1.log.gz", "aelter", 61_900, 29),
    datei("logs/2026-12-20-1.log.gz", "aelter", 9_800, 98),
  ];
};

const TEXTE = ["Sound engine started", "Loaded 7 recipes", "Preparing spawn area: 84%", "Connecting to spielen.beispiel.de, 25565", "Saving chunks for level 'Neue Welt'"];
function zeilen(ab: number, anzahl: number): string {
  let text = "";
  for (let i = ab; i < ab + anzahl; i++) {
    const zeit = new Date(Date.UTC(2026, 11, 24, 18, 0, i)).toISOString().slice(11, 19);
    const stufe = i % 41 === 40 ? "ERROR" : i % 13 === 12 ? "WARN" : "INFO";
    text += `[${zeit}] [Render thread/${stufe}]: ${TEXTE[i % TEXTE.length]}\n`;
    if (stufe === "ERROR") text += "java.lang.IllegalStateException: Beispiel\n\tat beispielmod.Anzeige.zeichnen(Anzeige.java:118)\n";
  }
  return text;
}

/** Schneidet wie das Programm: nur ganze Zeilen, negative Marke zählt vom Ende. Die Beispiele sind reines ASCII. */
function stueck(alles: string, marke: number, menge: number): Protokollteil {
  let beginn = marke > alles.length ? 0 : marke;
  if (marke < 0) {
    beginn = Math.max(0, alles.length + marke);
    if (beginn > 0) beginn = alles.indexOf("\n", beginn - 1) + 1 || alles.length;
  }
  let text = alles.slice(beginn, beginn + menge);
  if (beginn + menge < alles.length) text = text.slice(0, text.lastIndexOf("\n") + 1) || text;
  const ende = beginn + text.length;
  return { text, beginn, marke: ende, fertig: ende === alles.length, abgeschnitten: false };
}

const beginn = Date.now();
const mitlaufend = () => zeilen(0, 400 + Math.floor((Date.now() - beginn) / 400));

let hintergrund: Hintergrund | null = new URLSearchParams(location.search).has("hintergrund") ? { fassung: "0f1e2d3c" } : null;
let posten: Aufraeumposten[] = [
  { art: "zwischenspeicher", dateien: 214, bytes: 38 * MIB },
  { art: "entpacktes", dateien: 96, bytes: 71 * MIB },
  { art: "laeufe", dateien: 22, bytes: 9 * MIB },
  { art: "reste", dateien: 3, bytes: 112 * MIB },
];

const ARTEN: [RegExp, Dateiart][] = [
  [/\.(salamipack|mrpack)$/i, "modpack"],
  [/\.jar$/i, "mod"],
  [/shader/i, "shader"],
  [/welt|world/i, "welt"],
  [/\.zip$/i, "ressourcenpaket"],
];

/** Die Kennung einer Beispieldatei ist zugleich ihr Name; so lässt sich das Ablegen mit `sende("ablage", …)` nachstellen. */
export const kern: Nachbau = {
  async java_liste() {
    await warten(900);
    return javas();
  },
  java_uebernehmen({ java }) {
    const { programm, haupt, bauart } = javas().find((j) => j.java === java) ?? javas()[0]!;
    return { programm, haupt, bauart };
  },
  protokolle_liste: () => protokolle(),
  protokoll_lesen({ datei, marke, menge }) {
    const absturz = "---- Minecraft Crash Report ----\n\nTime: 2026-12-24 18:02:11\nDescription: Rendering overlay\n\njava.lang.NullPointerException: Beispiel\n\tat beispielmod.Anzeige.zeichnen(Anzeige.java:118)\n";
    return stueck(datei.startsWith("crash") ? absturz : zeilen(0, 900), marke, menge);
  },
  async protokoll_hochladen() {
    await warten(600);
    return "https://mclo.gs/beispiel";
  },
  protokoll_ordner_oeffnen: () => null,
  lauf_protokoll: ({ marke, menge }) => stueck(mitlaufend(), marke, menge),
  lauf_ordner_oeffnen: () => null,
  launcher_protokoll: ({ marke, menge }) =>
    stueck("2026-12-24 18:00:01 INFO  Salami Client 3.0.0, linux x86_64\n2026-12-24 18:00:02 INFO  Daten offen: 7 Profile\n2026-12-24 18:02:12 WARN  Spiel abgestuerzt, Code -1\n", marke, menge),
  fehler_melden: () => null,
  hilfe_speichern: () => "salami-hilfe-2026-12-24.txt",
  hilfe_kopieren: () => 18_400,
  aufraeumen_pruefen: () => structuredClone(posten),
  async aufraeumen({ arten }) {
    await warten(500);
    const weg = posten.filter((p) => arten.includes(p.art));
    posten = posten.map((p) => (arten.includes(p.art) ? { ...p, dateien: 0, bytes: 0 } : p));
    return { dateien: weg.reduce((n, p) => n + p.dateien, 0), bytes: weg.reduce((n, p) => n + p.bytes, 0) };
  },
  launcher_ordner_oeffnen: () => null,
  hintergrund_lesen: () => hintergrund,
  hintergrund_setzen({ datei }) {
    hintergrund = datei === null ? null : { fassung: "0f1e2d3c" };
    return hintergrund;
  },
  async dateien_uebernehmen({ dateien }) {
    await warten(400);
    return dateien.map((name) => {
      const art = ARTEN.find(([muster]) => muster.test(name))?.[1] ?? "unbekannt";
      const fehler = { code: "datei_unbekannt", titel: `Mit „${name}“ kann der Launcher nichts anfangen.`, text: "", abbruch: false };
      return { datei: name, name, art, welt: art === "welt" ? "Neue Welt" : null, fehler: art === "unbekannt" || art === "modpack" ? fehler : null };
    });
  },
};
