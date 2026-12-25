/**
 * Beispieldaten für die Profilseite, eingehängt in `index.ts`. Eigene Schalter in der Adresse: `seite=profil` mit `profil=1` (Nummer),
 * `reiter=welten`, `art=shader`; `inhalt` = laedt | leer | fehler, `menge=1000` (Mods), `bilder=500` (Screenshots).
 */
import { gehen, type Inhaltsteil, type Profilreiter } from "../../speicher/seiten";
import type { Befehl, Befehle } from "../befehle";
import type { Ereignisse } from "../ereignisse";
import type { EigeneDatei, Fehler, Id, Inhalt, InhaltArt, Packmod, Profil, Screenshot, Server, Serverstatus, Version, Wechsel, Welt } from "../typen";
import { uuid } from "./daten";

type Nachbau = { [B in Befehl]?: (a: Parameters<Befehle[B]>[0]) => ReturnType<Befehle[B]> | Promise<ReturnType<Befehle[B]>> };
interface Umfeld {
  profile: () => Profil[];
  aendern: (id: Id, teil: Partial<Profil>) => Profil;
  sende: <E extends keyof Ereignisse>(name: E, daten: Ereignisse[E]) => void;
}

const wahl = new URLSearchParams(location.search);
const zustand = wahl.get("inhalt") ?? "";
const warten = (ms: number) => new Promise<void>((weiter) => setTimeout(weiter, ms));
const fehler = (code: string, titel: string, text = ""): Fehler => ({ code, titel, text, abbruch: false });
const STUNDE = 3_600_000;
const vor = (stunden: number) => Date.now() - stunden * STUNDE;

/** `inhalt=fehler` scheitert, bis man es noch einmal versucht. */
let geklickt = false;
window.addEventListener("click", () => (geklickt = true), { capture: true, once: true });
async function lage() {
  if (zustand === "laedt") await new Promise(() => {});
  if (zustand === "fehler" && !geklickt) throw fehler("datei", "Der Ordner des Profils ist nicht erreichbar.", "Schließ die Festplatte an und versuche es noch einmal.");
}

// ---------------------------------------------------------------- Bilder: eigene Klötzchen-Landschaften

const HIMMEL = [
  ["#6fb0e8", "#8cc0ee", "#abd2f3", "#cbe4f7"],
  ["#2a2350", "#6b3f78", "#c8707a", "#f0ad72"],
  ["#0b1026", "#152044", "#22315e", "#33467a"],
  ["#7f8f9e", "#98a6b2", "#b3bec7", "#ccd3d9"],
];
const BODEN = [
  ["#7ea58a", "#4f8a4b", "#3a6e39"],
  ["#c9ad74", "#b8935a", "#9c7743"],
  ["#dfe9f0", "#b9cbd9", "#8ea6b8"],
  ["#8a5a44", "#6b4332", "#4c2f24"],
];
function szene(saat: number, breite = 1280): string {
  const himmel = HIMMEL[saat % 4] ?? [];
  const boden = BODEN[(saat * 3 + (saat >> 2)) % 4] ?? [];
  let teile = himmel.map((f, i) => `<rect y="${i * 6}" width="64" height="${i === 3 ? 18 : 6}" fill="${f}"/>`).join("");
  teile += `<rect x="${(saat * 13) % 56}" y="${3 + (saat % 5)}" width="4" height="4" fill="#fff3c4"/>`;
  boden.forEach((farbe, lage) => {
    for (let x = 0; x < 64; x += 2) {
      const h = Math.round((4 - lage) * (1 + Math.sin((x + saat * 11) / (10 - lage * 2))) + 1.5 * Math.sin((x + saat * 5) / 3));
      const y = 17 + lage * 6 - h;
      teile += `<rect x="${x}" y="${y}" width="2" height="${36 - y}" fill="${farbe}"/>`;
    }
  });
  const haus = 8 + ((saat * 17) % 40);
  teile += `<rect x="${haus}" y="20" width="10" height="8" fill="#8a6239"/><rect x="${haus - 1}" y="17" width="12" height="3" fill="#5b3a22"/><rect x="${haus + 2}" y="22" width="2" height="2" fill="#ffe08a"/><rect x="${haus + 6}" y="23" width="2" height="5" fill="#3b2515"/>`;
  return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 36" preserveAspectRatio="xMidYMid slice" width="${breite}" height="${(breite * 9) / 16}" shape-rendering="crispEdges">${teile}</svg>`)}`;
}
const zeichen = (farbe: string, hell: string, muster: string) =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8" width="64" height="64" shape-rendering="crispEdges"><rect width="8" height="8" fill="${farbe}"/>${[...muster].map((z, i) => (z === "#" ? `<rect x="${i % 8}" y="${i >> 3}" width="1" height="1" fill="${hell}"/>` : "")).join("")}</svg>`,
  )}`;

/** Ersatz für die Adresse `salami-bild:` */
export function bild(pfad: string): string {
  const saat = Number(/(\d+)\D*$/.exec(pfad)?.[1] ?? 0);
  if (pfad.startsWith("vorschau/")) return szene(saat, 512);
  if (pfad.startsWith("screenshot/")) return szene(saat);
  // Dahinter hängt noch die Fassung; als Sprungmarke stört sie nicht.
  if (pfad.startsWith("profil/")) return `${szene(5, 512)}#`;
  if (pfad.startsWith("hintergrund/")) return szene(3);
  return "";
}

// ---------------------------------------------------------------- Inhalte

const NAMEN: [InhaltArt, string, string][] = [
  ...["Sodium", "Fabric API", "Iris Shaders", "Lithium", "Mod Menu", "Entity Culling", "Simple Voice Chat", "Wegweiser", "Nachtlicht", "Minikarte Plus", "Schöner Chat", "Rezeptbuch Pro"].map(
    (n, i): [InhaltArt, string, string] => ["mod", n, ["sodium", "fabric-api", "iris", "lithium", "modmenu", "entityculling", "voicechat", "wegweiser", "nachtlicht", "minikarte", "schoener-chat", "rezeptbuch"][i] ?? ""],
  ),
  ["shader", "Morgentau", "morgentau"],
  ["shader", "Bernstein Shader", "bernstein"],
  ["ressourcenpaket", "Klare Sicht", "klare-sicht"],
  ["ressourcenpaket", "Holzwerk 32×", "holzwerk"],
  ["ressourcenpaket", "Pixelgarten", "pixelgarten"],
  ["datenpaket", "Ein Bett reicht", "ein-bett"],
];

const inhalt = (nr: number, art: InhaltArt, name: string, projekt: string, rest: Partial<Inhalt> = {}): Inhalt => ({
  id: uuid(20_000 + nr),
  kind: art,
  source: { type: "modrinth", project_id: projekt, version_id: `${projekt}-alt`, file_name: `${projekt}.${art === "mod" ? "jar" : "zip"}`, download_url: null, file_hash_sha1: null },
  file_name_override: null,
  display_name: name,
  version: null,
  game_versions: [],
  associated_loader: null,
  enabled: true,
  updates_enabled: true,
  modpack_origin: null,
  force_include_versions: [],
  ...rest,
});
const eigene = (kennung: string, name: string, art: InhaltArt, an = true): EigeneDatei => ({
  kennung,
  pfad: `/spiele/profil/${kennung}`,
  name: kennung.slice(kennung.indexOf("/") + 1),
  art,
  an,
  groesse: 84_000,
  angaben: art === "mod" ? [{ lader: "fabric", id: "schulprojekt", name, version: "0.3.1", beschreibung: "" }] : [],
});

const bestand = new Map<Id, { inhalte: Inhalt[]; eigene: EigeneDatei[] }>();
function von(id: Id) {
  let b = bestand.get(id);
  if (!b) {
    const viele = Array.from({ length: Number(wahl.get("menge") ?? 0) }, (_, i) => inhalt(1000 + i, "mod", `Mod ${i + 1}`, `viele-${i}`, { enabled: i % 9 !== 4 }));
    b = { inhalte: [], eigene: [] };
    if (zustand !== "leer" && Number(id.slice(-12)) < 100) {
      b.inhalte = [...NAMEN.map(([art, name, projekt], i) => inhalt(i, art, name, projekt, { enabled: i !== 7 && i !== 13, updates_enabled: i !== 6, modpack_origin: id === uuid(4) && i < 6 ? "frische-brise" : null })), ...viele];
      b.eigene = [eigene("mods/schulprojekt-0.3.1.jar", "Unser Schulprojekt", "mod"), eigene("resourcepacks/papas-holzbretter.zip", "", "ressourcenpaket", false)];
    }
    bestand.set(id, b);
  }
  return b;
}

// ---------------------------------------------------------------- Welten, Server, Screenshots

const welt = (ordner: string, name: string, stunden: number, rest: Partial<Welt> = {}): Welt => ({
  ordner,
  name,
  modus: "ueberleben",
  hardcore: false,
  version: "1.21.11",
  zuletzt_gespielt: vor(stunden),
  bild: szene(ordner.length * 3 + stunden, 64),
  offen: false,
  beschaedigt: false,
  rettbar: false,
  ...rest,
});
let abgelegt: Welt | undefined;
let welten: Welt[] = [
  welt("Neue Welt", "Unsere Insel", 2),
  welt("Baustelle", "§6Baustelle§r mit Papa", 27, { modus: "kreativ" }),
  welt("hardcore-3", "Diesmal schaffe ich es", 76, { hardcore: true }),
  welt("Alte Welt", "Alte Welt", 2100, { version: "1.19.2", bild: null, beschaedigt: true, modus: null }),
  welt("Hoehle", "Tropfsteinhöhle", 900, { bild: null, beschaedigt: true, rettbar: true }),
];
const eintrag = (name: string, adresse: string, rest: Partial<Server> = {}): Server => ({ name, adresse, pakete: null, bild: null, versteckt: false, ...rest });
let server: Server[] = [
  eintrag("Schulserver", "schule.beispiel.de", { pakete: true }),
  eintrag("Versteckt", "weg.beispiel.de", { versteckt: true }),
  eintrag("Wurstinsel", "spielen.beispiel.de"),
  eintrag("Freunde bei Mia", "mia.beispiel.net:25570"),
  eintrag("Weit weg", "au.beispiel.com"),
  eintrag("Alter Server", "alt.beispiel.org"),
];
let serverstand = 1;
const serverliste = () => ({ stand: String(serverstand), server: structuredClone(server) });
const text = (t: string, farbe: string | null = null, fett = false) => ({ text: t, farbe, fett, kursiv: false, unterstrichen: false, durchgestrichen: false, verschleiert: false });
const antwort = (ping_ms: number, spieler: number, plaetze: number, beschreibung: Serverstatus["beschreibung"], bild: string | null = null): Serverstatus => ({
  version: "1.21.11",
  protokoll: 774,
  spieler,
  plaetze,
  beispiele: [],
  beschreibung,
  bild,
  ping_ms,
});
const STATUS: Record<string, [number, Serverstatus]> = {
  "schule.beispiel.de": [80, antwort(24, 7, 30, [text("Schneewelt, "), text("Markt offen bis 20 Uhr", "#55FFFF")], zeichen("#3a6ea5", "#eaf4ff", "...##.....####...######.########..#..#....#..#....####.........."))],
  "spielen.beispiel.de": [140, antwort(118, 1843, 5000, [text("Wurstinsel ", "#FF5555", true), text("Bedwars, Skyblock und mehr\nNeu: Winterkarte", "#0000AA")], zeichen("#8e2424", "#ffd9c9", "..####...##..##.#..##..##.####.##.####.##..##..#.##..##...####.."))],
  "mia.beispiel.net:25570": [220, antwort(204, 1, 8, [text("A Minecraft Server")])],
  "au.beispiel.com": [420, antwort(371, 212, 400, [text("Vom anderen Ende der Welt")])],
};

let bilder: Screenshot[] = Array.from({ length: zustand === "leer" ? 0 : Number(wahl.get("bilder") ?? 23) }, (_, i) => {
  const geaendert = vor(i * 5 + 1 + Math.floor(i / 6) * 30);
  const name = `${new Date(geaendert).toISOString().slice(0, 19).replace("T", "_").replaceAll(":", ".")}_${i + 1}.png`;
  return { name, pfad: `/spiele/profil/screenshots/${name}`, bytes: 1_400_000 + ((i * 377_123) % 2_000_000), geaendert, masse: [1920, 1080] as [number, number] };
});

// ---------------------------------------------------------------- Salami-Paket

const pack = (id: string, name: string, braucht: string[] = [], verfuegbar = true): Packmod => ({ id, name, braucht, verfuegbar });
const SALAMI = [
  pack("salami-core", "Salami Core", ["fabric-api"]),
  pack("fabric-api", "Fabric API"),
  pack("sodium", "Sodium"),
  pack("lithium", "Lithium"),
  pack("immediatelyfast", "ImmediatelyFast"),
  pack("entityculling", "Entity Culling", ["fabric-api"]),
  pack("ferrite-core", "FerriteCore"),
  pack("modmenu", "Mod Menu", ["fabric-api", "placeholder-api"]),
  pack("placeholder-api", "Placeholder API", ["fabric-api"]),
  pack("wavey-capes", "Wavey Capes"),
  pack("3dskinlayers", "3D Skin Layers"),
  pack("appleskin", "AppleSkin", ["fabric-api"]),
  pack("dynamic-fps", "Dynamic FPS", ["fabric-api", "cloth-config"]),
  pack("cloth-config", "Cloth Config", ["fabric-api"]),
  pack("tiers", "Tiers", [], false),
];

// ---------------------------------------------------------------- Befehle

const DATEIEN: Record<string, [string, string][]> = {
  chat: [["sonnenuntergang.png", "bild"]],
  skin: [["mein-skin.png", "skin"]],
  inhalt: [["beispielmod-1.4.0.jar", "mod"]],
  welt: [["welt-vom-server.zip", "welt"]],
  weltordner: [["Welt vom alten Computer", "welt"]],
  bild: [["bild.png", "bild"]],
  cape: [["mein-cape.png", "bild"]],
};

/** Grundlage, auf die „mods“ das Einbauen setzt */
export const profil: Nachbau = {
  async inhalte_liste({ profil: id }) {
    await lage();
    return { ...structuredClone(von(id)), kaputt: [] };
  },
  datei_waehlen: ({ zweck }) => (DATEIEN[zweck] ?? []).map(([name, art]) => ({ datei: name, name, ordner: zweck === "weltordner", art: art as "mod" })),
  profil_groesse: () => 1_840_000_000,
  salami_pack: () => SALAMI,
  java_waehlen: () => ({ programm: "/opt/java/eigenes/bin/java", haupt: 21, bauart: "x64" }),
  async java_testen() {
    await warten(500);
    return { programm: "/opt/java/eigenes/bin/java", haupt: 21, bauart: "x64" };
  },

  async welten_liste() {
    await lage();
    return zustand === "leer" ? [] : structuredClone(welten);
  },
  async welt_kopieren({ welt: ordner, name }) {
    await warten(600);
    const alt = welten.find((w) => w.ordner === ordner);
    if (alt) welten = [{ ...alt, ordner: `${ordner} (1)`, name }, ...welten];
    return { ordner: `${ordner} (1)`, ausgelassen: [] };
  },
  async welt_importieren({ datei }) {
    await warten(900);
    const ordner = datei.replace(/\.zip$/, "");
    welten = [welt(ordner, ordner, 0), ...welten];
    return { ordner, ausgelassen: [] };
  },
  welt_loeschen({ welt: ordner }) {
    abgelegt = welten.find((w) => w.ordner === ordner);
    welten = welten.filter((w) => w.ordner !== ordner);
    return ordner;
  },
  welt_zurueckholen({ welt: ordner }) {
    if (abgelegt) welten = [abgelegt, ...welten];
    return ordner;
  },
  welt_ordner_oeffnen: () => null,
  async welt_sichern({ welt: ordner }) {
    await warten(900);
    return { name: `${ordner} 2026-12-25.zip`, ausgelassen: [] };
  },
  welt_retten({ welt: ordner }) {
    welten = welten.map((w) => (w.ordner === ordner ? { ...w, beschaedigt: false, rettbar: false } : w));
    return null;
  },
  async server_liste() {
    await lage();
    return zustand === "leer" ? { stand: "0", server: [] } : serverliste();
  },
  server_speichern({ stelle, angaben: { pakete = null, ...rest } }) {
    if (!/^[^\s/]+$/.test(rest.adresse)) throw fehler("adresse", "Das ist keine Serveradresse.", "Sie sieht aus wie spielen.beispiel.de.");
    if (stelle === null) server = [...server, eintrag(rest.name, rest.adresse, { pakete })];
    else server = server.map((s, i) => (i === stelle ? { ...s, ...rest, pakete } : s));
    serverstand++;
    return serverliste();
  },
  server_loeschen({ stelle }) {
    server = server.filter((_, i) => i !== stelle);
    serverstand++;
    return serverliste();
  },
  server_sortieren({ reihenfolge }) {
    server = reihenfolge.flatMap((i) => server[i] ?? []);
    serverstand++;
    return serverliste();
  },
  async server_status({ adresse }) {
    const [dauer, raus] = STATUS[adresse] ?? [300, null];
    await warten(dauer);
    if (!raus) throw fehler("server_weg", "Der Server antwortet nicht.");
    return raus;
  },

  async screenshots_liste() {
    await lage();
    return structuredClone(bilder);
  },
  screenshots_loeschen({ namen }) {
    bilder = bilder.filter((b) => !namen.includes(b.name));
    return null;
  },
  screenshot_kopieren: () => null,

  async profil_exportieren({ format }) {
    await warten(900);
    return { name: `beispiel.${format}`, ausgelassen: [] };
  },
};

/** Kommt nach „mods“: legt Schalten, Löschen und Aktualisieren über den gemeinsamen Bestand. */
export function profilEinhaengen(nachbau: Nachbau, u: Umfeld) {
  const vorher = { ...nachbau };
  const geaendert = new Map<Id, Partial<Inhalt> & { weg?: boolean }>();
  const rueckwege = new Map<string, () => void>();
  const wechsel = new Map<string, { profil: Id; ergebnis: Wechsel }>();
  const merken = (ids: Id[], teil: Partial<Inhalt> & { weg?: boolean }) => ids.forEach((id) => geaendert.set(id, { ...geaendert.get(id), ...teil }));
  const finde = (id: Id) => u.profile().find((p) => p.id === id) as Profil;
  const projektVon = (i: Inhalt) => ("project_id" in i.source ? String(i.source.project_id) : "");
  const gemeldet = (profil: Id) => {
    u.sende("inhalte_geaendert", { profil });
    return null;
  };

  // Etwas mehr Leben in den ersten Profilen
  const [erstes, , drittes, viertes] = u.profile();
  if (erstes) u.aendern(erstes.id, { loader_version: "0.18.4" });
  if (drittes) u.aendern(drittes.id, { banner: { source: { type: "relativePath", path: "bild.png" } }, playtime_seconds: 45_000 });
  if (viertes?.name === "Cozy Modpack") u.aendern(viertes.id, { modpack_info: { source: { type: "modrinth", project_id: "frische-brise", version_id: "frische-brise-v1-fabric" }, file_hash: null } });

  /** Zu jeder Fassung für dieselbe Minecraft-Version noch zwei ältere */
  const mitAlten = (l: Version[]) =>
    l.flatMap((v) => [
      v,
      ...[1, 2].map((n) => ({ ...v, id: `${v.id}~${n}`, reife: "fertig" as const, nummer: v.nummer.replace(/^(\d+)\.(\d+)/, (_, a: string, b: string) => `${a}.${Math.max(0, Number(b) - n)}`), veroeffentlicht: new Date(Date.parse(v.veroeffentlicht) - n * 21 * 24 * STUNDE).toISOString() })),
    ]);
  const versionenVon = async (i: Inhalt, p: Profil) => {
    if (i.source.type !== "modrinth" && i.source.type !== "curse_forge") return [];
    return (await nachbau.plattform_versionen?.({ plattform: i.source.type, projekt: projektVon(i), minecraft: p.game_version, lader: i.kind === "mod" && p.loader !== "vanilla" ? [p.loader] : [] })) ?? [];
  };

  const lesen = async (id: Id) => {
    const p = finde(id);
    const alles = (await vorher.inhalte_liste?.({ profil: id })) ?? { inhalte: [], eigene: [], kaputt: [] };
    // Neu Eingebautes steht hinten und ersetzt das Alte.
    const je = new Map(alles.inhalte.map((i) => [projektVon(i) || i.id, i]));
    const inhalte: Inhalt[] = [];
    for (const i of je.values()) {
      const teil = geaendert.get(i.id);
      if (teil?.weg) continue;
      const nr = parseInt(i.id.slice(-12), 16);
      const v = i.version ? undefined : (await versionenVon(i, p)).at(nr % 4 === 1 ? 1 : 0);
      inhalte.push({ ...i, version: i.version ?? v?.nummer ?? "1.0.0", source: v && i.source.type === "modrinth" ? { ...i.source, version_id: v.id, file_name: v.datei.name } : i.source, ...teil });
    }
    return { ...alles, inhalte };
  };

  Object.assign(nachbau, {
    async plattform_versionen(a) {
      const l = (await vorher.plattform_versionen?.(a)) ?? [];
      return a.minecraft && wahl.get("seite") === "profil" ? mitAlten(l) : l;
    },
    async inhalte_planen(a) {
      const alt = a.wuensche[0]?.version;
      const plan = await vorher.inhalte_planen?.({ ...a, wuensche: a.wuensche.map((w) => ({ ...w, version: w.version?.replace(/~\d$/, "") })) });
      if (!plan) throw fehler("vorschau", "Fehlt.");
      const w = a.wuensche[0];
      const erster = plan.posten[0];
      if (alt?.includes("~") && w && erster) {
        const l = (await nachbau.plattform_versionen?.({ plattform: w.plattform, projekt: w.projekt, minecraft: finde(a.profil).game_version, lader: [] })) ?? [];
        const v = l.find((x) => x.id === alt);
        if (v) erster.version = v;
      }
      return plan;
    },
    inhalte_liste: ({ profil: id }) => lesen(id),
    async profile_modzahlen() {
      const mods = async (id: Id) => {
        const { inhalte, eigene } = await lesen(id);
        return inhalte.filter((i) => i.kind === "mod").length + eigene.filter((e) => e.art === "mod").length;
      };
      return Object.fromEntries(await Promise.all(u.profile().slice(0, 20).map(async (p) => [p.id, await mods(p.id)] as const)));
    },
    async inhalte_schalten({ profil: id, inhalte, an }) {
      await warten(120);
      merken(inhalte, { enabled: an });
      return gemeldet(id);
    },
    inhalte_loeschen({ profil: id, inhalte, kennungen }) {
      const eigene = von(id).eigene;
      merken(inhalte, { weg: true });
      von(id).eigene = eigene.filter((e) => !kennungen.includes(e.kennung));
      gemeldet(id);
      const marke = crypto.randomUUID();
      rueckwege.set(marke, () => {
        merken(inhalte, { weg: false });
        von(id).eigene = eigene;
        gemeldet(id);
      });
      return marke;
    },
    inhalte_zurueckholen({ zurueck }) {
      rueckwege.get(zurueck)?.();
      return null;
    },
    async mods_gebraucht({ profil: id, inhalte, paket }) {
      const namen = (await lesen(id)).inhalte.filter((i) => inhalte.includes(i.id)).map((i) => i.display_name);
      if (namen.includes("Fabric API")) return ["Entity Culling", "Mod Menu", "Simple Voice Chat"];
      return paket.includes("fabric-api") ? ["AppleSkin", "Mod Menu", "Simple Voice Chat"] : [];
    },
    async paket_ersetzt({ profil: id }) {
      const p = finde(id);
      if (!p.client_pack || p.loader !== "fabric") return [];
      const da = (await lesen(id)).inhalte.filter((i) => i.enabled && i.display_name === "Sodium");
      return da.map((i) => ({ paket: "sodium", eintrag: { ort: "inhalt" as const, id: i.id } }));
    },
    inhalte_aktualisieren_erlauben({ profil: id, inhalte, erlaubt }) {
      merken(inhalte, { updates_enabled: erlaubt });
      return gemeldet(id);
    },
    async inhalte_aktualisierungen({ profil: id }) {
      await warten(500);
      const neu = [];
      for (const i of (await lesen(id)).inhalte) {
        const v = (await versionenVon(i, finde(id)))[0];
        if (v && i.updates_enabled && v.nummer !== i.version) neu.push({ inhalt: i.id, art: i.kind, version: v });
      }
      return { neu, fehler: [] };
    },
    async inhalte_aktualisieren({ profil: id, inhalte }) {
      await warten(900);
      const neu: string[] = [];
      for (const i of (await lesen(id)).inhalte) {
        if (inhalte && !inhalte.includes(i.id)) continue;
        const v = (await versionenVon(i, finde(id)))[0];
        if (!v || v.nummer === i.version) continue;
        merken([i.id], { version: v.nummer });
        neu.push(i.display_name ?? "");
      }
      gemeldet(id);
      return { neu, hand: null, fehler: [] };
    },
    eigene_schalten({ profil: id, kennungen, an }) {
      von(id).eigene = von(id).eigene.map((e) => (kennungen.includes(e.kennung) ? { ...e, an } : e));
      return gemeldet(id);
    },
    async dateien_uebernehmen(a) {
      const raus = (await vorher.dateien_uebernehmen?.(a)) ?? [];
      for (const d of raus) if (d.art === "mod" && !d.fehler) von(a.profil).eigene.push(eigene(`mods/${d.name}`, d.name, "mod"));
      gemeldet(a.profil);
      return raus;
    },
    profil_bild_setzen: ({ profil: id, stelle, datei }) => u.aendern(id, { [stelle]: datei && { source: { type: "relativePath", path: datei } } }),
    async profil_wechsel_pruefen({ profil: id, minecraft, lader, laderVersion }) {
      await warten(500);
      const ergebnis: Wechsel = { wechsel: crypto.randomUUID(), minecraft, lader, lader_version: laderVersion, bleibt: [], neu: [], fehlt: [], fehler: [] };
      const ziel = { ...finde(id), game_version: minecraft, loader: lader };
      for (const i of (await lesen(id)).inhalte) {
        const v = lader === "vanilla" && i.kind === "mod" ? undefined : (await versionenVon(i, ziel))[0];
        if (!v) ergebnis.fehlt.push(i.display_name ?? "");
        else if (v.nummer === i.version) ergebnis.bleibt.push(i.display_name ?? "");
        else ergebnis.neu.push({ inhalt: i.id, art: i.kind, version: v });
      }
      wechsel.set(ergebnis.wechsel, { profil: id, ergebnis });
      return ergebnis;
    },
    async profil_wechseln({ wechsel: marke }) {
      await warten(700);
      const w = wechsel.get(marke);
      if (!w) throw fehler("verfallen", "Das ist nicht mehr aktuell.");
      const { minecraft, lader, lader_version, neu } = w.ergebnis;
      for (const n of neu) merken([n.inhalt], { version: n.version.nummer });
      u.aendern(w.profil, { game_version: minecraft, loader: lader, loader_version: lader_version });
      return gemeldet(w.profil);
    },
    async modpack_umstellen({ profil: id }) {
      await warten(700);
      u.aendern(id, { modpack_info: { source: { type: "modrinth", project_id: "frische-brise", version_id: "frische-brise-v0-fabric" }, file_hash: null } });
      gemeldet(id);
      return { hand: null, sicherung: null };
    },
    async java_uebernehmen(a) {
      const java = await vorher.java_uebernehmen?.(a);
      if (!java) throw fehler("vorschau", "Fehlt.");
      const p = finde(a.profil);
      u.aendern(p.id, { settings: { ...p.settings, java_path: java.programm, use_custom_java_path: true } });
      return java;
    },
  } satisfies Nachbau);
}

export function profilZeigen() {
  if (wahl.get("seite") !== "profil") return;
  gehen({ seite: "profil", profil: uuid(Number(wahl.get("profil") ?? 1)), reiter: (wahl.get("reiter") ?? "inhalte") as Profilreiter, art: (wahl.get("art") ?? "mod") as Inhaltsteil });
}
