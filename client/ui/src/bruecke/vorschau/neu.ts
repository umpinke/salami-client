/**
 * Beispieldaten und nachgebaute Befehle dieses Bereichs, eingehängt in `index.ts`. Schalter in der Adresse:
 * `neu` = wege | eigen | launcher | pack | heikel | packfehler öffnet gleich den Dialog, `umzug` = laedt | leer | fehler | viele,
 * `von=paket` tut, als käme eine Datei per Doppelklick. Ein Fallenlassen spielt `window.ablage(art, ["name.jar"])` nach.
 */
import type { Befehl, Befehle } from "../befehle";
import type { Ereignisse } from "../ereignisse";
import type { Aussen, Datei, Dateiart, Fehler, Id, Instanz, Lader, Ordnereintrag, Paket, Profil, Umzugsvorschau } from "../typen";

type Nachbau = { [B in Befehl]?: (a: Parameters<Befehle[B]>[0]) => ReturnType<Befehle[B]> | Promise<ReturnType<Befehle[B]>> };
interface Umfeld {
  neuesProfil: (p: { name: string; game_version: string; loader: Lader }) => Profil;
  aendern: (id: Id, teil: Partial<Profil>) => Profil;
  sende: <E extends keyof Ereignisse>(name: E, daten: Ereignisse[E]) => void;
  abbrueche: Set<Id>;
}

const wahl = new URLSearchParams(location.search);
const steht = wahl.has("steht");
const warten = (ms: number) => new Promise<void>((weiter) => setTimeout(weiter, ms));
const fehler = (code: string, titel: string, text = "", abbruch = false): Fehler => ({ code, titel, text, abbruch });
const MB = 1_000_000;

export const vonAussen = (): Aussen[] => (wahl.get("von") === "paket" ? [{ art: "paket", datei: "frische-brise.salamipack", name: "frische-brise.salamipack" }] : []);

// ---------------------------------------------------------------- Dateien eines Profils

const o = (pfad: string): Ordnereintrag => ({ pfad, ordner: true, bytes: 0 });
const d = (pfad: string, bytes: number): Ordnereintrag => ({ pfad, ordner: false, bytes });
const BAUM: Record<string, Ordnereintrag[]> = {
  "": [o("config"), o("crash-reports"), o("logs"), o("mods"), o("resourcepacks"), o("saves"), o("schematics"), o("screenshots"), o("shaderpacks"), d("options.txt", 9_400), d("servers.dat", 780)],
  config: [o("config/iris"), d("config/sodium-options.json", 2_100), d("config/modmenu.json", 640)],
  "config/iris": [d("config/iris/iris.properties", 380)],
  logs: [d("logs/latest.log", 312_400), d("logs/2026-12-23-1.log.gz", 61_900)],
  mods: [d("mods/schulprojekt-0.3.1.jar", 84_000), d("mods/sodium.jar", 1.4 * MB)],
  resourcepacks: [d("resourcepacks/holzwerk.zip", 24 * MB)],
  saves: [o("saves/Neue Welt"), o("saves/Baustelle mit Papa"), o("saves/hardcore-3")],
  "saves/Neue Welt": [o("saves/Neue Welt/region"), d("saves/Neue Welt/level.dat", 4_200)],
  "saves/Neue Welt/region": [d("saves/Neue Welt/region/r.0.0.mca", 212 * MB)],
  "saves/Baustelle mit Papa": [d("saves/Baustelle mit Papa/level.dat", 48 * MB)],
  "saves/hardcore-3": [d("saves/hardcore-3/level.dat", 19 * MB)],
  screenshots: [d("screenshots/2026-12-24_18.02.11.png", 2.3 * MB)],
  shaderpacks: [d("shaderpacks/morgentau.zip", 6 * MB)],
};

// ---------------------------------------------------------------- Andere Launcher

const instanz = (nr: number, launcher: Instanz["launcher"], name: string, minecraft: string | null, lader: Lader | null, rest: Partial<Instanz> = {}): Instanz => ({
  instanz: `instanz-${nr}`,
  launcher,
  name,
  ordner: `/home/spieler/.local/share/${launcher}/instances/${name}`,
  spielordner: `/home/spieler/.local/share/${launcher}/instances/${name}/minecraft`,
  minecraft,
  lader: lader ? { art: "bekannt", lader, version: null } : { art: "unbekannt", name: "" },
  speicher: null,
  kaputt: false,
  besonderheiten: [],
  ...rest,
});
const INSTANZEN = [
  instanz(1, "prism", "Survival mit Freunden", "1.21.11", "fabric"),
  instanz(2, "prism", "Technik ohne Ende: die lange Fassung mit allen Addons", "1.20.1", "forge"),
  instanz(3, "prism", "Redstone Testwelt", "26.3", "vanilla"),
  instanz(4, "curse_forge", "Magie und Drachen", "1.20.1", "neoforge"),
  instanz(5, "modrinth", "Cozy Garten", "1.21.4", "fabric"),
  instanz(6, "at_launcher", "Altes Pack", null, null, { kaputt: true }),
];
const VIELE = Array.from({ length: 60 }, (_, i) => instanz(100 + i, i % 3 ? "prism" : "curse_forge", `Instanz ${i + 1}`, "1.21.11", "fabric"));

const versuche = new Map<string, number>();

export function neuEinhaengen(nachbau: Nachbau, u: Umfeld) {
  const vorher = { ...nachbau };
  const pruefen = (vorgang: Id) => {
    if (u.abbrueche.has(vorgang)) throw fehler("abgebrochen", "Abgebrochen.", "", true);
  };
  /** `steht` hält bei gut der Hälfte an. */
  async function laufen(vorgang: Id, schritt: "kopieren" | "zuordnen", dauer: number) {
    u.sende("vorgang", { vorgang, ereignis: { art: "schritt", schritt } });
    for (let i = 0; i <= 20; i++) {
      do {
        await warten(dauer / 20);
        pruefen(vorgang);
      } while (steht && i === 12);
      u.sende("vorgang", { vorgang, ereignis: { art: "fortschritt", schritt, dateien: i, dateien_gesamt: 20, bytes: i * MB, bytes_gesamt: 20 * MB } });
    }
  }
  const eigene: Nachbau = {
    async datei_waehlen(a) {
      if (a.zweck === "modpack") return [{ datei: "frische-brise.mrpack", name: "frische-brise.mrpack", ordner: false, art: "modpack" }];
      if (a.zweck === "launcherordner") return [{ datei: "ordner", name: "Alter Launcher", ordner: true, art: "unbekannt" }];
      return (await vorher.datei_waehlen?.(a)) ?? [];
    },
    profil_dateien: ({ ordner }) => structuredClone(BAUM[ordner ?? ""] ?? []),
    async lader_versionen(a) {
      const [erste] = (await vorher.lader_versionen?.(a)) ?? [];
      return erste ? [{ version: "0.19.0-beta.2", stabil: false }, erste, { version: "0.18.3", stabil: true }, { version: "0.18.1", stabil: true }] : [];
    },
    async profil_anlegen(a) {
      const p = await vorher.profil_anlegen?.(a);
      if (!p) throw fehler("vorschau", "");
      return u.aendern(p.id, { loader_version: a.angaben.lader_version ?? null, settings: { ...p.settings, memory: a.angaben.speicher ?? null } });
    },

    async modpack_oeffnen({ datei, vorgang }) {
      for (let i = 0; i < (wahl.get("neu") === "packliest" ? 1e6 : 5); i++) {
        await warten(100);
        pruefen(vorgang);
      }
      if (/kaputt/.test(datei)) throw fehler("pack_kaputt", "Dieses Pack ist beschädigt.", "Lade es noch einmal herunter und versuche es dann erneut.");
      const id = /dunkelwald/.test(datei) ? "dunkelwald" : "frische-brise";
      const versionen = (await vorher.plattform_versionen?.({ plattform: "modrinth", projekt: id, minecraft: null, lader: [] })) ?? [];
      const paket = await vorher.modpack_laden?.({ plattform: "modrinth", version: versionen[0]?.id ?? "", vorgang });
      if (!paket) throw fehler("vorschau", "");
      return { ...(paket as Paket), herkunft: null };
    },

    async umzug_suchen({ ordner, vorgang }) {
      const lage = wahl.get("umzug");
      do {
        await warten(500);
        pruefen(vorgang);
      } while (lage === "laedt");
      if (ordner) return [instanz(50, "multi_mc", "Vom alten Computer", "1.12.2", "forge")];
      if (lage === "leer") throw fehler("keine_instanz", "Hier liegt kein Profil.");
      if (lage === "fehler") throw fehler("datei", "Der Ordner lässt sich nicht lesen.", "Prüfe, ob du ihn öffnen darfst.");
      return lage === "viele" ? VIELE : INSTANZEN;
    },
    async umzug_vorschau({ instanz: id, vorgang }) {
      await warten(300);
      pruefen(vorgang);
      const nr = Number(id.split("-")[1]);
      const mal = (versuche.get(id) ?? 0) + 1;
      versuche.set(id, mal);
      const v: Umzugsvorschau = {
        bereiche: [
          { bereich: "mods", dateien: nr === 3 ? 0 : 24 + nr * 7, bytes: nr === 3 ? 0 : (60 + nr * 21) * MB },
          { bereich: "config", dateien: 31 + nr, bytes: 420_000 },
          { bereich: "einstellungen", dateien: 2, bytes: 9_800 },
          { bereich: "welten", dateien: 310 * nr, bytes: nr * 180 * MB },
          { bereich: "pakete", dateien: nr, bytes: nr * 12 * MB },
          { bereich: "screenshots", dateien: 0, bytes: 0 },
        ],
        warnungen: [],
        ausgelassen: nr === 2 ? [{ pfad: "saves/Extern", grund: "verknuepfung" }] : [],
      };
      if (nr === 4 && mal === 1) v.warnungen.push({ art: "laeuft", text: "Dieses Profil läuft gerade im anderen Launcher. Beende dort zuerst das Spiel." });
      if (nr === 6) {
        v.warnungen.push({ art: "metadaten_kaputt", text: "Die Angaben des anderen Launchers sind beschädigt." }, { art: "version_unbekannt", text: "Wähle die Minecraft-Version, mit der du dieses Profil gespielt hast." });
      }
      return v;
    },
    async umzug_importieren({ instanz: id, auswahl, vorgang }) {
      await laufen(vorgang, "kopieren", 700);
      if (id === "instanz-5" && (versuche.get(`${id}!`) ?? 0) === 0) {
        versuche.set(`${id}!`, 1);
        throw fehler("platz", "Auf der Festplatte ist kein Platz mehr.", "Schaff etwas Platz und versuche es noch einmal.");
      }
      await laufen(vorgang, "zuordnen", 300);
      const i = [...INSTANZEN, ...VIELE].find((x) => x.instanz === id);
      const neu = u.neuesProfil({ name: auswahl.name ?? i?.name ?? "Vom alten Computer", game_version: auswahl.minecraft ?? "1.12.2", loader: auswahl.lader ?? "vanilla" });
      u.sende("profile_geaendert", null);
      return { profil: neu, zugeordnet: 23, lokal: 2, unerreichbar: [], ausgelassen: [] };
    },

    async profil_exportieren({ format, auswahl, vorgang }) {
      for (let i = 0; i < 9 || steht; i++) {
        await warten(100);
        pruefen(vorgang);
      }
      Object.assign(window, { exportiert: auswahl });
      return { name: `Survival.${format}`, ausgelassen: format === "mrpack" ? ["Zahnradwelt"] : [] };
    },
    async profil_kopieren(a) {
      while (steht) {
        await warten(100);
        pruefen(a.vorgang);
      }
      const k = await vorher.profil_kopieren?.(a);
      if (!k) throw fehler("vorschau", "");
      return k;
    },
    async dateien_uebernehmen(a) {
      while (steht) {
        await warten(100);
        pruefen(a.vorgang);
      }
      const raus = (await vorher.dateien_uebernehmen?.(a)) ?? [];
      for (const x of raus) if (x.art === "welt" && !x.fehler) await vorher.welt_importieren?.({ profil: a.profil, datei: x.name, vorgang: a.vorgang });
      u.sende("inhalte_geaendert", { profil: a.profil });
      return raus;
    },
  };
  Object.assign(nachbau, eigene);

  const ARTEN: [RegExp, Dateiart][] = [
    [/\.(salamipack|mrpack)$|pack.*\.zip$/, "modpack"],
    [/\.jar$/, "mod"],
    [/welt/i, "welt"],
    [/skin.*\.png$/, "skin"],
    [/\.png$/, "bild"],
  ];
  const ablage = (art: "darueber" | "weg" | "abgelegt", namen: string[] = []) => {
    const dateien = namen.map((name): Datei => {
      const erkannt = ARTEN.find(([muster]) => muster.test(name))?.[1] ?? "unbekannt";
      const unklar = art === "darueber" && !/\.(jar|salamipack|mrpack)$/.test(name) && !/\.txt$/.test(name);
      return { datei: art === "darueber" ? "" : name, name, ordner: !name.includes("."), art: unklar ? null : erkannt };
    });
    u.sende("ablage", { art, dateien });
  };
  Object.assign(window, { ablage });
}

export function neuZeigen() {
  const neu = wahl.get("neu");
  if (!neu) return;
  void import("../../seiten/erstellen/einfuhr").then(({ erstellen, packOeffnen }) => {
    if (neu === "wege" || neu === "eigen" || neu === "launcher") erstellen(neu);
    const datei = { pack: "frische-brise.mrpack", packliest: "frische-brise.mrpack", heikel: "dunkelwald.zip", packfehler: "kaputt.mrpack" }[neu];
    if (datei) void packOeffnen(datei, datei);
  });
}
