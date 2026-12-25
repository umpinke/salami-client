/**
 * Nachgebautes Programm für Browser und Bilder. Schalter in der Adresse:
 * `zustand` = abgemeldet | leer | laedt | viele | fehler | start | laeuft | absturz | ordner | hand | kind | abgelaufen | fremd |
 * datenfehler | startfehler, dazu `sprache=en`, `grund=mod|zwei|unklar|<Absturzart>` (zu absturz), `farbe=blau|gruen|lila`, `lang=1` (30 Zeichen), `seite=profile`, `alle=1`.
 */
import { SALAMI_ROT, setzen, useAnsicht } from "../../speicher/ansicht";
import { gehen, SEITEN, type Seite } from "../../speicher/seiten";
import { befehle, verbindungSetzen, type Befehl, type Befehle } from "../befehle";
import type { Dienstbefehle } from "../dienste";
import type { Ereignisse } from "../ereignisse";
import type { Neuesbefehle } from "../neues";
import type { Clipbefehle } from "../clips";
import type { Stickbefehle } from "../stick";
import type { Aussen, BesondererCode, Fehler, Handladungen, Id, Konto, Laufansicht, Profil, Schritt } from "../typen";
import { englisch } from "./englisch";
import * as D from "./daten";
import { dialog } from "./dialog";
import { chatbild, freunde } from "./dienste-freunde";
import { quests } from "./dienste-quests";
import { shop, shopbild } from "./dienste-shop";
import { kern } from "./kern";
import { modsEinhaengen, modsZeigen } from "./mods";
import { neuEinhaengen, neuZeigen, vonAussen } from "./neu";
import { neues } from "./neues";
import { clipbild, clips } from "./clips";
import { stick, stickEinhaengen } from "./stick";
import { bild, profil, profilEinhaengen, profilZeigen } from "./profil";
import type { Nachbau as Vollstaendig, Umfeld } from "./umfeld";

const FARBEN: Record<string, string> = { rot: SALAMI_ROT, blau: "#2f6fd0", gruen: "#2f9e5b", lila: "#8a4fd0" };
const wahl = new URLSearchParams(location.search);
const zustand = wahl.get("zustand") ?? "";

const lauscher = new Map<string, Set<(d: unknown) => void>>();
function sende<E extends keyof Ereignisse>(name: E, daten: Ereignisse[E]) {
  lauscher.get(name)?.forEach((f) => f(daten));
}

const warten = (ms: number) => new Promise<void>((weiter) => setTimeout(weiter, ms));
const fehler = (code: BesondererCode | string, titel: string, text = "", rest: Partial<Fehler> = {}): Fehler => ({ code, titel, text, abbruch: false, ...rest });
const ABGEBROCHEN = fehler("abgebrochen", "Abgebrochen.", "", { abbruch: true });

let profile: Profil[] = zustand === "leer" ? [] : zustand === "viele" ? D.viele() : D.einige();
if (wahl.has("lang") && profile[0]) profile[0].name = D.LANGER_NAME;
let konten: Konto[] = zustand === "abgemeldet" ? [] : D.konten();
let laeufe: Laufansicht[] = [];
let einstellungen = D.einstellungen();
// `app=laeuft` und die anderen Zustände der Handy-App: Der Abgleich ist an.
if (wahl.get("app") && wahl.get("app") !== "aus") einstellungen.salami_app_sync = true;
let aussen: Aussen[] = zustand === "fremd" ? [{ art: "start", profil: D.uuid(3), direkt: { art: "server", adresse: "spielen.beispiel.de" } }] : vonAussen();
const papierkorb = new Map<string, Profil>([
  ["alt-1", { ...D.profil(81, "Skyblock mit Freunden", "1.21.4", "fabric"), id: D.uuid(981) }],
  ["alt-2", { ...D.profil(82, "Test", "1.20.1", "forge"), id: D.uuid(982) }],
]);
const abbrueche = new Set<Id>();
let ladefehler = zustand === "fehler";
let startversuche = 0;
let nummer = 5000;

const hand: Handladungen = {
  hand: "hand-1",
  dateien: ["Alte Karten", "Mehr Biome", "Schatten Deluxe"].map((titel, i) => ({
    inhalt: D.uuid(700 + i),
    titel,
    link: "https://example.com/",
    dateiname: `${titel.toLowerCase().replaceAll(" ", "-")}-1.${i}.jar`,
    groesse: 2_400_000,
    sha1: String(i),
    ziel: "mods",
  })),
};
let handFehlt = hand.dateien;

const finde = (id: Id): Profil => {
  const p = profile.find((x) => x.id === id);
  if (!p) throw fehler("profil_fehlt", "Dieses Profil gibt es nicht mehr.", "Lade die Liste neu.");
  return p;
};

/** Läuft durch die Schritte; `steht` hält bei gut der Hälfte an, damit Bilder immer gleich aussehen. */
async function fortschritt(vorgang: Id, steht: boolean) {
  const plan: [Schritt, number][] = [
    ["version", 0],
    ["java", 0],
    ["bibliotheken", 8],
    ["assets", 24],
    ["mods", 10],
    ["start", 0],
  ];
  const pruefen = () => {
    if (abbrueche.has(vorgang)) throw ABGEBROCHEN;
  };
  for (const [schritt, teile] of plan) {
    sende("vorgang", { vorgang, ereignis: { art: "schritt", schritt } });
    await warten(steht ? 20 : 350);
    pruefen();
    for (let i = 1; i <= teile; i++) {
      sende("vorgang", { vorgang, ereignis: { art: "fortschritt", schritt, dateien: i, dateien_gesamt: teile, bytes: i * 1e6, bytes_gesamt: teile * 1e6 } });
      while (steht && schritt === "assets" && i === 15) {
        await warten(100);
        pruefen();
      }
      await warten(steht ? 5 : 90);
      pruefen();
    }
  }
}

function startproblem(ordnerAnlegen: boolean) {
  if (startversuche > 1 || ordnerAnlegen) return;
  if (zustand === "ordner") throw fehler("ordner_fehlt", "Der Ordner mit deinen Welten ist nicht da.", "", { pfad: "E:\\Minecraft\\survival" });
  if (zustand === "hand") throw fehler("handladung", "3 Dateien musst du selbst laden.", "", { hand });
  if (zustand === "kind") throw fehler("kinderkonto", "Kinderkonto ohne Freigabe.");
  if (zustand === "abgelaufen") throw fehler("neuanmeldung_noetig", "Deine Anmeldung ist abgelaufen.");
  if (zustand === "startfehler") {
    throw fehler("netz", "Der Server von Minecraft antwortet nicht.", "Prüfe deine Internetverbindung und versuche es noch einmal.", {
      technisch: "GET https://beispiel.invalid/manifest.json: timeout nach 30 s",
    });
  }
}

type Nachbau = { [B in Befehl]?: (a: Parameters<Befehle[B]>[0]) => ReturnType<Befehle[B]> | Promise<ReturnType<Befehle[B]>> };

const nachbau: Nachbau = {
  ...kern,
  ...dialog,
  ...profil,
  programm_start() {
    if (zustand === "datenfehler") {
      throw fehler("ordner_fehlt", "Dein Spieldaten-Ordner ist nicht erreichbar.", "Schließ die Festplatte an und versuche es noch einmal.", { pfad: "E:\\Salami" });
    }
    return D.programm();
  },
  programm_erneut_oeffnen: () => D.programm(),
  spieldaten_verlegen: () => D.programm(),
  datenbank_zuruecksetzen: () => ({ programm: D.programm(), profile: 7 }),
  sprache_setzen: () => null,
  vorgang_abbrechen: ({ vorgang }) => (abbrueche.add(vorgang), null),
  link_oeffnen: () => null,
  text_kopieren: () => null,
  aussen_abholen() {
    const da = aussen;
    aussen = [];
    return da;
  },
  fenster_minimieren: () => null,
  fenster_ziehen: () => null,
  fenster_maximieren: () => null,
  fenster_schliessen: () => null,
  // Im Programm vergrößert die Webansicht selbst; hier ändert sich nur die Zahl.
  fenster_zoom: () => null,

  async profile_liste() {
    if (zustand === "laedt") await new Promise(() => {});
    if (ladefehler) {
      ladefehler = false;
      throw fehler("datei", "Die Profildatenbank ist gerade gesperrt.", "Schließ andere Programme, die darauf zugreifen, und versuche es noch einmal.");
    }
    return { profile: structuredClone(profile), kaputt: [] };
  },
  profile_modzahlen: () => Object.fromEntries(profile.filter((p) => p.loader !== "vanilla").map((p, i) => [p.id, ((i * 37) % 120) + 24])),
  profil_anlegen({ angaben: a }) {
    const neu = D.profil(++nummer, a.name, a.minecraft, a.lader, { created: Date.now(), group: a.gruppe ?? null });
    profile = [neu, ...profile];
    return neu;
  },
  profil_aendern({ profil: id, aenderung }) {
    const alt = finde(id);
    const neu = { ...alt, ...aenderung, settings: { ...alt.settings, ...aenderung.settings } };
    profile = profile.map((p) => (p.id === id ? neu : p));
    return neu;
  },
  async profil_loeschen({ profil: id }) {
    const p = finde(id);
    await warten(200);
    profile = profile.filter((x) => x.id !== id);
    papierkorb.set(id, p);
    return { name: id, geloescht: Date.now(), profil: p, mit_ordner: true };
  },
  papierkorb_wiederherstellen({ name }) {
    const p = papierkorb.get(name);
    if (!p) throw fehler("fehlt", "Das liegt nicht mehr im Papierkorb.");
    papierkorb.delete(name);
    profile = [p, ...profile];
    return p;
  },
  papierkorb_liste: () => [...papierkorb].map(([name, profil], i) => ({ name, geloescht: Date.now() - (papierkorb.size - i) * 9e6, profil, mit_ordner: true })).reverse(),
  papierkorb_loeschen: ({ name }) => (papierkorb.delete(name), null),
  profil_dateien: () => ["saves", "mods", "config", "resourcepacks", "options.txt"].map((pfad) => ({ pfad, ordner: !pfad.includes("."), bytes: 0 })),
  async profil_kopieren({ profil: id, name, vorgang }) {
    await warten(900);
    if (abbrueche.has(vorgang)) throw ABGEBROCHEN;
    const neu = { ...finde(id), id: D.uuid(++nummer), name, created: Date.now(), last_played: null, pinned: false, is_standard_version: false };
    profile = [neu, ...profile];
    return { profil: neu, ausgelassen: [] };
  },
  async profil_reparieren({ vorgang }) {
    await fortschritt(vorgang, false);
    return null;
  },
  profil_ordner_oeffnen: () => null,

  konten_liste: () => structuredClone(konten),
  async konto_anmelden({ vorgang }) {
    const schritte = [
      { art: "browser_geoeffnet", adresse: "https://example.com/anmeldung" },
      { art: "antwort_erhalten" },
    ] as const;
    for (const schritt of schritte) {
      await warten(500);
      sende("anmeldung", { vorgang, schritt });
      for (let i = 0; i < (wahl.has("steht") ? 1e6 : 15); i++) {
        await warten(100);
        if (abbrueche.has(vorgang)) throw ABGEBROCHEN;
      }
    }
    const fehlercode = wahl.get("anmeldefehler");
    if (fehlercode === "kinderkonto") throw fehler("kinderkonto", "Kinderkonto ohne Freigabe.");
    if (fehlercode) throw fehler("kein_minecraft", "Auf diesem Konto ist kein Minecraft.", "Melde dich mit dem Konto an, mit dem du es gekauft hast.");
    const neu: Konto = { id: D.uuid(901), name: "SalamiFan", aktiv: true, ablauf: Date.now() / 1000 + 80_000, neuanmeldung_noetig: false };
    konten = [neu, ...konten.filter((k) => k.id !== neu.id).map((k) => ({ ...k, aktiv: false }))];
    return neu;
  },
  konto_aktiv_setzen({ konto }) {
    konten = konten.map((k) => ({ ...k, aktiv: k.id === konto }));
    return null;
  },
  konto_entfernen({ konto }) {
    konten = konten.filter((k) => k.id !== konto);
    if (konten[0] && !konten.some((k) => k.aktiv)) konten[0].aktiv = true;
    return null;
  },

  async spiel_starten({ profil: id, vorgang, ordnerAnlegen }) {
    const p = finde(id);
    startversuche++;
    await warten(zustand ? 50 : 300);
    startproblem(ordnerAnlegen);
    await fortschritt(vorgang, zustand === "start");
    const neu = D.lauf(p, { begonnen: Date.now() });
    laeufe = [neu, ...laeufe];
    profile = profile.map((x) => (x.id === id ? { ...x, last_played: Date.now() } : x));
    sende("profile_geaendert", null);
    return { lauf: neu, hinweise: [] };
  },
  laeufe_liste: () => structuredClone(laeufe),
  async lauf_beenden({ lauf: id }) {
    await warten(300);
    beenden((l) => l.id === id);
    return null;
  },
  laeufe_beenden() {
    beenden(() => true);
    return null;
  },
  lauf_absturzbericht: () => D.BERICHT,
  async lauf_absturz_deuten() {
    await warten(300);
    return D.deutung(wahl.get("grund") ?? "mod");
  },
  async lauf_protokoll_hochladen() {
    await warten(600);
    return "https://mclo.gs/beispiel";
  },

  einstellungen_lesen: () => einstellungen,
  einstellungen_aendern({ aenderung }) {
    const { hooks, ...rest } = aenderung;
    einstellungen = { ...einstellungen, ...rest, hooks: { ...einstellungen.hooks, ...hooks } };
    return einstellungen;
  },
  minecraft_versionen: () => D.versionen(),
  lader_versionen({ lader, minecraft }) {
    const zuNeu = minecraft === "26.4" && (lader === "forge" || lader === "quilt");
    if (zuNeu) throw fehler("lader_fehlt", "Gibt es für diese Version nicht.");
    return [{ version: "0.18.4", stabil: true }];
  },
  handladung_pruefen() {
    handFehlt = handFehlt.slice(1);
    return handFehlt;
  },
  handladung_ordner_waehlen: () => handFehlt,
};

function beenden(welche: (l: Laufansicht) => boolean) {
  laeufe = laeufe.map((l) =>
    l.laeuft && welche(l)
      ? { ...l, laeuft: false, ende: { dauer_sekunden: Math.round((Date.now() - l.begonnen) / 1000), code: 0, signal: null, grund: { art: "beendet" } } }
      : l,
  );
  sende("laeufe_geaendert", null);
}

function aufbauen() {
  const [erstes, , drittes] = profile;
  if (zustand === "laeuft" && erstes && drittes) laeufe = [D.lauf(erstes), D.lauf(drittes, { begonnen: Date.now() - 4_000_000 })];
  if (zustand === "absturz" && erstes) {
    const ab = D.lauf(erstes, { laeuft: false, speicher: null, begonnen: Date.now() - 755_000, ende: D.absturz });
    laeufe = [ab];
    setTimeout(() => sende("spielende", { lauf: ab, profil: erstes.id, hinweise: [] }), 400);
  }
  if (["start", "ordner", "hand", "kind", "abgelaufen", "startfehler"].includes(zustand) && erstes) {
    // Erst wenn die Oberfläche steht, wie ein Klick auf den Startknopf
    setTimeout(async () => (await import("../../speicher/start")).starten({ profil: erstes.id }), 500);
  }
}

function dienste(): Vollstaendig<keyof Dienstbefehle | keyof Neuesbefehle | keyof Stickbefehle | keyof Clipbefehle> {
  const u: Umfeld = { konto: () => konten.find((k) => k.aktiv) ?? null, profile: () => profile, laeufe: () => laeufe, sende, abbrueche };
  const q = quests(u);
  return { ...shop(u, q), ...freunde(u), ...q, ...neues(u), ...stick(u), ...clips(u) };
}

export function vorschauStarten() {
  Object.assign(nachbau, dienste());
  stickEinhaengen(nachbau);
  modsEinhaengen(nachbau, {
    profile: () => profile,
    neuesProfil(p) {
      const neu = D.profil(++nummer, p.name, p.game_version, p.loader, { created: Date.now() });
      profile = [neu, ...profile];
      return neu;
    },
    sende,
    abbrueche,
  });
  profilEinhaengen(nachbau, {
    profile: () => profile,
    aendern(id, teil) {
      profile = profile.map((p) => (p.id === id ? { ...p, ...teil } : p));
      return finde(id);
    },
    sende,
  });
  neuEinhaengen(nachbau, {
    neuesProfil(p) {
      const neu = D.profil(++nummer, p.name, p.game_version, p.loader, { created: Date.now() });
      profile = [neu, ...profile];
      return neu;
    },
    aendern(id, teil) {
      profile = profile.map((p) => (p.id === id ? { ...p, ...teil } : p));
      return finde(id);
    },
    sende,
    abbrueche,
  });
  verbindungSetzen({
    async rufe(befehl, argumente) {
      const f = nachbau[befehl] as ((a: unknown) => unknown) | undefined;
      if (!f) throw fehler("vorschau", `Die Vorschau kennt „${befehl}“ nicht.`);
      await warten(10);
      if (useAnsicht.getState().sprache !== "en") return f(argumente);
      try {
        return englisch(await f(argumente));
      } catch (e) {
        throw englisch(e);
      }
    },
    async hoere(name, empfangen) {
      const menge = lauscher.get(name) ?? new Set();
      lauscher.set(name, menge.add(empfangen));
      return () => void menge.delete(empfangen);
    },
    bild: (pfad) => shopbild(pfad) ?? chatbild(pfad) ?? clipbild(pfad) ?? bild(pfad),
  });
  if (wahl.has("sprache") || !useAnsicht.getState().umgezogen) setzen({ sprache: wahl.get("sprache") === "en" ? "en" : "de", umgezogen: true });
  setzen({ farbe: FARBEN[wahl.get("farbe") ?? "rot"] ?? SALAMI_ROT });
  const seite = wahl.get("seite") as Seite | null;
  if (seite && SEITEN.includes(seite)) gehen(seite);
  if (wahl.get("seite") === "logs") gehen({ seite: "logs" });
  modsZeigen();
  profilZeigen();
  neuZeigen();
  aufbauen();
  Object.assign(window, { befehle });
}
