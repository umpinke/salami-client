/**
 * Beispieldaten für Logs, Skins und Einstellungen. Eigene Schalter in der Adresse: `zeilen=100000` füllt das Protokoll, `logfehler=1`,
 * `daten=leer|fehler|laedt` betrifft Sicherungen, Aufräumen und gemeinsame Ordner,
 * `skins=leer|laedt|fehler|bremst|fremd|veraltet|ohnecapes|60`.
 */
import type { Befehl, Befehle } from "../befehle";
import type { Aussehen, Fehler, Gemeinsam, Sicherung, Skin } from "../typen";
import { Beispielprotokoll } from "./protokoll";
import * as S from "./skins";

type Nachbau = { [B in Befehl]?: (a: Parameters<Befehle[B]>[0]) => ReturnType<Befehle[B]> | Promise<ReturnType<Befehle[B]>> };

const wahl = new URLSearchParams(location.search);
const protokolle = new Map<string, Beispielprotokoll>();

const warten = (ms: number) => new Promise<void>((weiter) => setTimeout(weiter, ms));
const fehler = (code: string, titel: string, text: string): Fehler => ({ code, titel, text, abbruch: false });

const skinzustand = wahl.get("skins") ?? "";
let skins: Skin[] | null = null;
let aussehen: Aussehen | null = null;
let skinnummer = 100;

function skinliste(): Skin[] {
  if (skins) return skins;
  const vier = S.skins();
  const mehr = Array.from({ length: Number(skinzustand) || 0 }, (_, i) => ({ ...(vier[i % 4] as Skin), id: `m${i}`, name: `Skin ${i + 1}` }));
  skins = skinzustand === "leer" ? [] : skinzustand === "fremd" ? vier.slice(1) : [...vier, ...mehr];
  if (wahl.has("lang") && skins[0]) skins[0].name = "Metzgermeister mit Festschürze";
  return skins;
}
function aussehenJetzt(): Aussehen {
  aussehen ??= { ...S.aussehen(), veraltet: skinzustand === "veraltet" };
  if (skinzustand === "ohnecapes") aussehen.capes = [];
  if (skinzustand === "leer") aussehen.skin = null;
  return aussehen;
}

const datenzustand = wahl.get("daten") ?? "";
let sicherungen: Sicherung[] =
  datenzustand === "leer" ? [] : [2, 26, 50, 98, 170, 340].map((h) => ({ name: `profile-${h}.db`, zeit: new Date(Date.now() - h * 3.6e6).toISOString() }));
let gemeinsame: Gemeinsam[] =
  datenzustand === "leer"
    ? []
    : [
        {
          id: "satz-1",
          name: "Meine Tasten",
          description: null,
          enabled: true,
          sort_order: 0,
          targets: [
            { id: "z1", path: "options.txt", enabled: true, kind: { type: "file_merge", format: "minecraft_options", local_keys: ["resourcePacks"] }, external_path: null },
            { id: "z2", path: "resourcepacks", enabled: true, kind: { type: "dir_link" }, external_path: null },
          ],
          mods: [],
        },
        { id: "satz-2", name: "Alter Bau-Satz", description: null, enabled: false, sort_order: 1, targets: [{ id: "z3", path: "config/minimap", enabled: true, kind: { type: "dir_link" }, external_path: null }], mods: [] },
      ];
const zugeordnet = new Map<string, string[]>();
let ersteZwei = 2;
async function datenlage() {
  if (datenzustand === "laedt") await new Promise(() => {});
  if (datenzustand === "fehler") throw fehler("datei", "Der Ordner lässt sich gerade nicht lesen.", "");
}

export const dialog: Nachbau = {
  lauf_protokoll({ lauf, marke, menge }) {
    if (wahl.has("logfehler")) throw { code: "datei", titel: "Der Log lässt sich nicht lesen.", text: "Vielleicht wurde er gelöscht oder die Festplatte ist nicht angeschlossen.", abbruch: false };
    const p = protokolle.get(lauf) ?? new Beispielprotokoll(Number(wahl.get("zeilen") ?? 0));
    protokolle.set(lauf, p);
    return p.lesen(marke, menge, true);
  },

  async skins_liste() {
    if (skinzustand === "laedt") await new Promise(() => {});
    if (skinzustand === "fehler") throw fehler("datei", "Deine Skins lassen sich nicht lesen.", "Vielleicht ist die Festplatte nicht angeschlossen.");
    return { skins: structuredClone(skinliste()), gesichert: null };
  },
  async aussehen() {
    await warten(150);
    return structuredClone(aussehenJetzt());
  },
  async skin_tragen({ skin }) {
    await warten(400);
    if (skinzustand === "bremst") {
      throw fehler("gebremst", "Mojang lässt gerade keine weitere Änderung zu. In etwa 45 Sekunden geht es wieder.", "Warte so lange. Häufiges Wechseln kurz hintereinander verlängert die Sperre.");
    }
    const k = skinliste().find((x) => x.id === skin);
    if (!k) throw fehler("fehlt", "Diesen Skin gibt es nicht mehr.", "");
    aussehen = { ...aussehenJetzt(), skin: k.bild, arme: k.arme };
    return structuredClone(aussehen);
  },
  async cape_waehlen({ cape }) {
    await warten(400);
    const a = aussehenJetzt();
    aussehen = { ...a, capes: a.capes.map((c) => ({ ...c, aktiv: c.id === cape })) };
    return structuredClone(aussehen);
  },
  async skin_hinzufuegen({ quelle, name, arme }) {
    await warten(400);
    if (quelle.art === "spieler" && quelle.spieler.toLowerCase() === "niemand") {
      throw fehler("spieler_unbekannt", "Einen Spieler „niemand“ gibt es nicht.", "Prüfe die Schreibweise.");
    }
    const vorlage = S.skins()[skinnummer % 4] as Skin;
    const neu: Skin = { ...vorlage, id: `n${++skinnummer}`, name: name ?? (quelle.art === "spieler" && quelle.spieler.length < 17 ? quelle.spieler : "Skin"), arme: arme ?? "classic" };
    skins = [...skinliste(), neu];
    return neu;
  },
  skin_aendern({ skin, name, arme }) {
    skins = skinliste().map((k) => (k.id === skin ? { ...k, name, arme } : k));
    return null;
  },
  skin_loeschen({ skin }) {
    skins = skinliste().filter((k) => k.id !== skin);
    return null;
  },
  async sicherungen_liste() {
    await datenlage();
    return sicherungen;
  },
  async sicherung_erstellen() {
    await warten(400);
    sicherungen = [{ name: `profile-${Date.now()}.db`, zeit: new Date().toISOString() }, ...sicherungen];
    return null;
  },
  sicherung_wiederherstellen: () => ({ profile: 7, kaputt: 0, zurueck: "vorher" }),
  sicherung_zuruecknehmen: () => null,
  async gemeinsame_liste() {
    await datenlage();
    return structuredClone(gemeinsame);
  },
  gemeinsame_speichern({ gemeinsam: g }) {
    gemeinsame = gemeinsame.some((x) => x.id === g.id) ? gemeinsame.map((x) => (x.id === g.id ? g : x)) : [...gemeinsame, g];
    return null;
  },
  gemeinsame_entfernen({ gemeinsam }) {
    if ([...zugeordnet.values()].some((l) => l.includes(gemeinsam))) throw fehler("eingabe", "Löse zuerst alle Profile von diesen gemeinsamen Ordnern.", "");
    gemeinsame = gemeinsame.filter((g) => g.id !== gemeinsam);
    return null;
  },
  gemeinsame_zuordnungen({ profil }) {
    if (!zugeordnet.has(profil)) zugeordnet.set(profil, ersteZwei-- > 0 && gemeinsame.length ? ["satz-1"] : []);
    return zugeordnet.get(profil) ?? [];
  },
  gemeinsame_zuordnen({ profil, gemeinsam }) {
    zugeordnet.set(profil, [...(zugeordnet.get(profil) ?? []), gemeinsam]);
    return null;
  },
  async gemeinsame_loesen({ profil, gemeinsam }) {
    await warten(200);
    zugeordnet.set(profil, (zugeordnet.get(profil) ?? []).filter((g) => g !== gemeinsam));
    return null;
  },
};
