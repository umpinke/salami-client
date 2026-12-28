/**
 * Beispieldaten für Mods, Detailseite und Installieren, eingehängt in `index.ts`. Eigene Schalter in der Adresse:
 * `mods` = laedt | fehler | offline | leer | schluessel | mehrfehler | detailfehler, `projekt=sodium`, `quelle=curse_forge`,
 * `art=shader`, `ziel=1` (Nummer des Profils), `steht=1` (das Laden bleibt bei gut der Hälfte stehen), `gemerkt=1`.
 */
import { gehen } from "../../speicher/seiten";
import type { Befehl, Befehle } from "../befehle";
import type { Ereignisse } from "../ereignisse";
import type { Bereich, Fehler, Id, Inhalt, InhaltArt, Kurzinfo, Lader, Paket, Plan, Plattform, Profil, Projekt, Version, Wunsch } from "../typen";
import { programm, uuid } from "./daten";
import { englisch } from "./englisch";

type Nachbau = { [B in Befehl]?: (a: Parameters<Befehle[B]>[0]) => ReturnType<Befehle[B]> | Promise<ReturnType<Befehle[B]>> };
interface Umfeld {
  profile: () => Profil[];
  neuesProfil: (p: Pick<Profil, "name" | "game_version" | "loader">) => Profil;
  sende: <E extends keyof Ereignisse>(name: E, daten: Ereignisse[E]) => void;
  abbrueche: Set<Id>;
}

const wahl = new URLSearchParams(location.search);
const zustand = wahl.get("mods") ?? "";
const warten = (ms: number) => new Promise<void>((weiter) => setTimeout(weiter, ms));
const fehler = (code: string, titel: string, text = "", abbruch = false): Fehler => ({ code, titel, text, abbruch });
const TAG = 86_400_000;

// ---------------------------------------------------------------- Bilder: eigene, einfache Zeichnungen

const svg = (b: number, h: number, inhalt: string) =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${b} ${h}" width="${b * 8}" height="${h * 8}" shape-rendering="crispEdges">${inhalt}</svg>`)}`;

/** 8 mal 8 Kästchen, `#` hell, `+` dunkler */
const FORMEN: Record<string, string> = {
  blitz: "....##.....##.....##.....#####....###....##.....##......#.......",
  blatt: ".....###...#####..######.######+.#####+..###++...+.....+........",
  wuerfel: "...##....######.########+######+++####++++####++.++##++...++....",
  auge: "..........####...######.##.++.####.++.##.######...####..........",
  karte: "########+..#..+##.#.##.##..#...##.##.#.##...#..##+..#..+########",
  truhe: ".........######..######.+++##+++###++###.######..######.........",
  licht: "...##......##...#..##..#..####....####..#..##..#...##......##...",
  welle: "........##...##.####.###.##.###.........##...##.####.###.##.###.",
  berg: ".............#......###....#####..+######+++######+++###........",
  zahn: "..#..#...######..##++##.##+..+####+..+##.##++##..######...#..#..",
  herz: ".........##..##.########################.######...####.....##...",
  gitter: "##.##.####.##.##........##.##.####.##.##........##.##.####.##.##",
};
function symbol(form: string, grund: string, hell: string): string {
  const zeichen = FORMEN[form] ?? "";
  let teile = `<rect width="12" height="12" fill="${grund}"/>`;
  [...zeichen].forEach((z, i) => {
    if (z !== ".") teile += `<rect x="${2 + (i % 8)}" y="${2 + (i >> 3)}" width="1" height="1" fill="${hell}"${z === "+" ? ' opacity=".55"' : ""}/>`;
  });
  return svg(12, 12, teile);
}

/** Klötzchen-Landschaft */
function landschaft(himmel: string[], boden: string[], saat: number, mond: string): string {
  let raus = himmel.map((f, i) => `<rect y="${i * 5}" width="64" height="5" fill="${f}"/>`).join("");
  raus += `<rect x="${44 + (saat % 9)}" y="5" width="5" height="5" fill="${mond}"/>`;
  for (const [lage, farbe] of boden.entries()) {
    for (let x = 0; x < 64; x += 2) {
      const h = Math.round(7 - lage * 2 + 3 * Math.sin((x + saat * 7) / (9 - lage * 2)) + 2 * Math.sin((x + saat) / 4));
      const oben = 14 + lage * 5 - Math.min(5, h);
      raus += `<rect x="${x}" y="${oben}" width="2" height="${36 - oben}" fill="${farbe}"/>`;
    }
  }
  for (const x of [6, 13, 31, 52]) {
    raus += `<rect x="${x + 2}" y="22" width="1" height="6" fill="#4a3122"/><rect x="${x}" y="17" width="5" height="5" fill="${boden[1]}"/><rect x="${x + 1}" y="15" width="3" height="2" fill="${boden[1]}"/>`;
  }
  return svg(64, 36, raus);
}
const TAGBILD = landschaft(["#6fb0e8", "#86bdec", "#9ccbf0", "#b4d8f3", "#cce5f6", "#dcedf8", "#dcedf8", "#dcedf8"], ["#7ea58a", "#4f8a4b", "#3a6e39"], 3, "#fff3c4");
const ABENDBILD = landschaft(["#2a2350", "#43306b", "#6b3f78", "#a1547a", "#d5786f", "#eda36b", "#eda36b", "#eda36b"], ["#5b4a6b", "#33405a", "#222c42"], 8, "#ffe2a8");
const NACHTBILD = landschaft(["#0b1026", "#101735", "#162044", "#1d2a54", "#263563", "#2f4070", "#2f4070", "#2f4070"], ["#3e5a78", "#cfe0ee", "#8fb0c8"], 14, "#f2f5ff");

// ---------------------------------------------------------------- Angebot

interface Ware {
  info: Kurzinfo;
  art: Bereich;
  braucht: string[];
  dazu: string[];
  gegen: string[];
  /** nur von Hand ladbar */
  gesperrt?: boolean;
}

const MC = "26.4 26.3 26.2 26.1.2 26.1.1 26.1 1.21.11 1.21.10 1.21.8 1.21.5 1.21.4 1.21.1 1.20.6 1.20.4 1.20.1 1.19.4 1.19.2 1.18.2 1.16.5 1.12.2".split(" ");
const FA: Lader[] = ["fabric", "quilt"];
const FN: Lader[] = ["fabric", "neoforge"];
const ALLE: Lader[] = ["fabric", "neoforge", "forge", "quilt"];

type Roh = [id: string, titel: string, autor: string, text: string, downloads: number, lader: Lader[], kategorien: string[], bild: [string, string, string] | null, bis?: number, ab?: number];
const angebot = (art: Bereich, liste: Roh[], plattform: Plattform = "modrinth"): Ware[] =>
  liste.map(([id, titel, autor, beschreibung, downloads, lader, kategorien, bild, bis = 17, ab = 0], i) => ({
    art,
    braucht: [],
    dazu: [],
    gegen: [],
    info: {
      plattform,
      projekt: id,
      titel,
      beschreibung,
      autor,
      bild: bild && symbol(...bild),
      downloads,
      geaendert: new Date(Date.now() - (i * 3 + 1) * TAG).toISOString(),
      minecraft: MC.slice(ab, bis),
      lader,
      kategorien,
      bereich: art,
      webseite: `https://example.com/${id}`,
    },
  }));

const mods = angebot("mod", [
  ["sodium", "Sodium", "jellysquid3", "Zeichnet die Welt neu und viel schneller, ohne dass sie anders aussieht.", 82_400_000, FN, ["optimization"], ["blitz", "#2f7d57", "#dff5e6"]],
  ["fabric-api", "Fabric API", "modmuss50", "Die Grundlage, auf der fast alle Fabric-Mods aufbauen.", 121_900_000, FA, ["library"], ["gitter", "#8a7650", "#f6ead0"], 20],
  ["iris", "Iris Shaders", "coderbot", "Lädt Shaderpakete und bleibt dabei so schnell wie Sodium.", 64_300_000, FN, ["decoration", "optimization"], ["auge", "#5746a8", "#e5dfff"]],
  ["lithium", "Lithium", "jellysquid3", "Entlastet Spiellogik, Wegfindung und Server, ohne Regeln zu ändern.", 38_100_000, FN, ["optimization"], ["wuerfel", "#3c6fa8", "#dbeafd"]],
  ["modmenu", "Mod Menu", "Prospector", "Ein Menü im Spiel, in dem du alle Mods siehst und einstellst.", 59_700_000, FA, ["utility"], null],
  ["entityculling", "Entity Culling", "tr7zw", "Überspringt Wesen und Blöcke, die du gerade gar nicht sehen kannst.", 31_200_000, ALLE, ["optimization"], ["auge", "#8a4b32", "#ffe3d3"]],
  ["voicechat", "Simple Voice Chat", "henkelmax", "Sprich mit Leuten in deiner Nähe. Je weiter weg, desto leiser.", 44_800_000, ALLE, ["social", "utility"], ["welle", "#26707c", "#d6f5f8"]],
  ["wegweiser", "Wegweiser", "Krustenkoenig", "Zeigt über der Schnellleiste, in welcher Richtung deine Lieblingsorte liegen.", 2_140_000, FN, ["adventure", "utility"], ["karte", "#7d6a2c", "#fff3cc"], 12],
  ["brotzeit", "Brotzeit", "wurstwerk", "28 neue Gerichte, ein Holzofen und Bretter, auf denen man wirklich schneidet.", 5_620_000, FN, ["food", "decoration"], ["herz", "#9b3d3d", "#ffe1d8"], 14],
  ["zimmerei", "Zimmerei", "holzkopf", "Sessel, Lampen, Regale und über 200 weitere Möbel aus jedem Holz.", 9_300_000, ALLE, ["decoration"], ["truhe", "#6d4a2c", "#ffe7c9"], 15],
  ["bessere-kisten", "Bessere Kisten", "Lagerfeld", "Kisten in sechs Größen, die sich von allein sortieren.", 7_450_000, ["neoforge", "forge"], ["storage"], ["truhe", "#4d5a68", "#e6eef6"], 15],
  ["zahnradwelt", "Zahnradwelt", "drehmoment", "Fließbänder, Pressen und Aufzüge, alles angetrieben von Wasser und Wind.", 28_900_000, ["neoforge", "forge"], ["technology"], ["zahn", "#a0642a", "#ffe9cf"], 15],
  ["nachtlicht", "Nachtlicht", "lumi", "Fackeln leuchten auch in deiner Hand, unter Wasser und an Pfeilen.", 12_700_000, FN, ["decoration", "utility"], ["licht", "#7a5a1e", "#fff0b8"]],
  ["minikarte", "Minikarte Plus", "kompassrose", "Eine Karte oben rechts, mit Höhlenansicht und Wegpunkten für alle Welten.", 51_600_000, ALLE, ["adventure", "utility"], null],
  ["tiefe-hoehlen", "Tiefe Höhlen", "grubenlampe", "Höhlen mit eigenen Pflanzen, Seen und Tieren. Nichts für schwache Nerven.", 4_880_000, FN, ["worldgen", "adventure"], ["berg", "#3f5b52", "#d5efe5"], 12],
  ["wolfsrudel", "Wolfsrudel", "pfotenabdruck", "Wölfe bekommen Namen, Rangordnung und warten jetzt wirklich, wenn du es sagst.", 1_260_000, FN, ["mobs"], ["herz", "#6b5a7d", "#efe3fb"], 9],
  ["schoener-chat", "Schöner Chat", "plappermaul", "Köpfe neben den Nachrichten, Uhrzeit, Suche und ein Verlauf, der bleibt.", 3_390_000, FA, ["social", "utility"], null, 12],
  ["rezeptbuch", "Rezeptbuch Pro", "mezzopiano", "Alle Rezepte aller Mods an einem Ort, mit Suche und Lesezeichen.", 47_200_000, ALLE, ["utility"], ["gitter", "#4a6b3a", "#e6f5da"]],
]);
const shader = angebot("shader", [
  ["morgentau", "Morgentau", "lichtbrecher", "Weiches Licht, Nebel am Morgen und Wasser, durch das man bis zum Grund sieht.", 19_800_000, [], ["atmosphere", "reflections", "medium"], ["licht", "#47708f", "#e9f6ff"]],
  ["bernstein", "Bernstein Shader", "goldstunde", "Warme Abende, lange Schatten. Läuft auch auf älteren Karten.", 14_200_000, [], ["shadows", "low"], ["berg", "#96532e", "#ffe0c4"]],
  ["kinosaal", "Kinosaal", "blende8", "Für Bildschirmfotos: Tiefenschärfe, volle Spiegelungen, wenig Bilder pro Sekunde.", 6_100_000, [], ["path-tracing", "screenshot", "high"], null, 12],
  ["kartoffel", "Kartoffelschatten", "knolle", "Nur Schatten und farbiges Licht, dafür überall flüssig.", 8_730_000, [], ["shadows", "potato"], ["blatt", "#5c6b32", "#eef6d0"]],
]);
const pakete = angebot("ressourcenpaket", [
  ["holzwerk", "Holzwerk 32×", "pinselstrich", "Ruhige, warme Oberflächen für alle, die gern bauen.", 11_500_000, [], ["32x", "simplistic"], ["wuerfel", "#7b5636", "#ffe9d2"]],
  ["klare-sicht", "Klare Sicht", "wischmopp", "Durchsichtiges Glas ohne Ränder, niedriges Feuer, kleinere Schilde.", 23_400_000, [], ["16x", "tweaks"], ["auge", "#3b7a86", "#dbf6fa"]],
  ["pixelgarten", "Pixelgarten", "gaensebluemchen", "Blumen, Büsche und Bäume mit mehr Blättern und Bewegung.", 6_840_000, [], ["16x", "models"], ["blatt", "#3e7a45", "#dcf5dd"]],
]);
const datenpakete = angebot("datenpaket", [
  ["ein-bett", "Ein Bett reicht", "nachteule", "Auf dem Server genügt es, wenn ein Einziger schläft.", 3_100_000, [], ["utility", "multiplayer"], null],
  ["baumfaeller", "Baumfäller", "holzkopf", "Der ganze Baum fällt, wenn du den untersten Stamm abbaust.", 8_900_000, [], ["utility"], ["blatt", "#6b4a2c", "#f8e2c5"]],
]);
const packs = angebot("modpack", [
  ["frische-brise", "Frische Brise", "fuenfvorzwoelf", "Minecraft wie gewohnt, nur schneller, schöner und mit weniger Klicks.", 16_300_000, ["fabric"], ["lightweight", "optimization"], ["welle", "#2f6f8a", "#dbf3ff"], 14],
  ["huettenzauber", "Hüttenzauber", "wurstwerk", "Kochen, einrichten, Tiere pflegen. 140 Mods für lange Winterabende.", 7_900_000, ["fabric"], ["adventure", "decoration", "multiplayer"], ["herz", "#8a3b45", "#ffe0e2"], 8],
  ["werkhalle", "Werkhalle 9", "drehmoment", "Vom ersten Zahnrad bis zur Rakete: 312 Quests und viele Maschinen.", 21_700_000, ["neoforge"], ["technology", "quests"], ["zahn", "#5a5f69", "#eef1f5"], 14],
  ["dunkelwald", "Dunkelwald", "grubenlampe", "Schweres Abenteuer mit 40 Bossen und einer Welt, die sich wehrt.", 4_450_000, ["forge"], ["combat", "challenging"], null, 17],
]);
const forge = angebot(
  "mod",
  [
    ["900101", "Rucksäcke Deluxe", "gepaeckband", "Rucksäcke mit Fächern, Tank und eingebauter Werkbank.", 33_800_000, ALLE, ["Storage", "Adventure"], ["truhe", "#7a4a63", "#ffe1f0"], 15],
    ["900102", "Alte Karten", "archivar", "Zeichne Karten von Hand und häng sie gerahmt an die Wand.", 1_900_000, ["neoforge", "forge", "fabric"], ["Map and Information"], ["karte", "#6b6140", "#f7efd0"], 15],
    ["900103", "Mehr Biome", "wanderstock", "80 neue Landschaften von der Salzwüste bis zum Kirschblütenmoor.", 41_000_000, ALLE, ["World Gen"], ["berg", "#3f7350", "#def5e4"], 15],
    ["900104", "Quarkkuchen", "blechbaecker", "Kuchen in Stücken, zum Teilen, Stapeln und Werfen.", 860_000, FN, ["Food"], null, 12],
  ],
  "curse_forge",
);

/** Damit das Rollen durch über tausend Treffer zu sehen ist; jedes Mal dieselben */
function viele(): Ware[] {
  const vorn = ["Schnelle", "Kleine", "Bunte", "Leise", "Große", "Alte", "Neue", "Wilde", "Klare", "Dichte", "Sanfte", "Freche"];
  const hinten = ["Tiere", "Wege", "Türen", "Felder", "Boote", "Lampen", "Wolken", "Gärten", "Brücken", "Schienen", "Fische", "Burgen"];
  const texte = ["Kleine Änderung, große Wirkung.", "Macht, was der Name sagt, und sonst nichts.", "Passt zu jeder Welt und braucht keine Einstellung.", "Mit eigenen Rezepten und neuen Geräuschen."];
  const themen = ["decoration", "utility", "mobs", "transportation", "worldgen", "equipment", "magic"];
  const formen = Object.keys(FORMEN);
  const aus = <T,>(l: T[], i: number) => l[i % l.length] as T;
  return angebot(
    "mod",
    Array.from({ length: 1222 }, (_, i): Roh => {
      const name = `${aus(vorn, i)} ${aus(hinten, i * 5 + Math.floor(i / 12))}${i >= 144 ? ` ${Math.floor(i / 144) + 1}` : ""}`;
      return [`viele-${i}`, name, `autor${i % 97}`, aus(texte, i * 3), Math.round(900_000 / (1 + i / 20)), aus([FA, FN, ALLE], i), [aus(themen, i)], i % 3 ? [aus(formen, i), `hsl(${(i * 47) % 360} 32% 36%)`, "#f4ece2"] : null, 16];
    }),
  );
}

const waren: Ware[] = [...mods, ...viele(), ...shader, ...pakete, ...datenpakete, ...packs, ...forge];
const finde = (id: string, plattform?: Plattform) => waren.find((w) => w.info.projekt === id && (!plattform || w.info.plattform === plattform));
const bezug = (id: string, teil: Partial<Pick<Ware, "braucht" | "dazu" | "gegen" | "gesperrt">>) => Object.assign(finde(id) ?? {}, teil);
bezug("iris", { braucht: ["sodium"] });
bezug("modmenu", { braucht: ["fabric-api"] });
bezug("minikarte", { braucht: ["fabric-api"], dazu: ["modmenu", "wegweiser"] });
bezug("brotzeit", { braucht: ["fabric-api", "rezeptbuch"], dazu: ["zimmerei", "nachtlicht"] });
bezug("nachtlicht", { gegen: ["sodium"] });
bezug("voicechat", { braucht: ["fabric-api"], dazu: ["modmenu"] });
bezug("900102", { gesperrt: true });

const nummer = (id: string, i: number) => `${1 + (id.length % 3)}.${9 - Math.floor(i / 2)}.${(i * 3) % 7}`;
function versionen(w: Ware): Version[] {
  const { info } = w;
  const lader: (Lader | null)[] = info.lader.length ? info.lader : [null];
  const gruppen: string[][] = [];
  for (const v of info.minecraft) {
    const letzte = gruppen.at(-1);
    if (letzte && letzte.length < 3 && letzte[0]?.split(".").slice(0, 2).join() === v.split(".").slice(0, 2).join()) letzte.push(v);
    else gruppen.push([v]);
  }
  return gruppen.flatMap((minecraft, i) =>
    lader.flatMap((l, j): Version[] => {
      // Fabric und Quilt teilen sich hier eine Datei.
      if (l === "quilt" && lader.includes("fabric")) return [];
      const nr = nummer(info.projekt, i);
      return [
        {
          plattform: info.plattform,
          projekt: info.projekt,
          id: `${info.projekt}-v${i}-${l ?? "alle"}`,
          name: `${info.titel} ${nr} für ${minecraft[0]}`,
          nummer: `${nr}${l ? `+${l}` : ""}`,
          reife: i === 0 && j === 0 && info.projekt.length % 2 === 0 ? "beta" : "fertig",
          minecraft,
          lader: !l ? [] : l === "fabric" && lader.includes("quilt") ? ["fabric", "quilt"] : [l],
          datenpaket: w.art === "datenpaket",
          veroeffentlicht: new Date(Date.now() - (i * 33 + 2) * TAG - j * 3_600_000).toISOString(),
          datei: {
            name: `${info.projekt}-${nr}.${w.art === "mod" ? "jar" : "zip"}`,
            url: w.gesperrt ? null : `https://example.com/${info.projekt}-${nr}`,
            groesse: 380_000 + ((info.titel.length * 731_337) % 7_400_000),
            sha1: `${info.projekt}${i}`,
            sha512: null,
            fingerabdruck: null,
          },
          abhaengigkeiten: [
            ...w.braucht.map((p) => ({ bezug: "noetig" as const, projekt: p, version: null, datei: null })),
            ...w.dazu.map((p) => ({ bezug: "optional" as const, projekt: p, version: null, datei: null })),
            ...w.gegen.map((p) => ({ bezug: "unvertraeglich" as const, projekt: p, version: null, datei: null })),
          ],
        },
      ];
    }),
  );
}

const TEXT = (titel: string, kurz: string) => `# ${titel}

${kurz}

## Was du bekommst

- Läuft mit **Fabric**, Quilt und NeoForge
- Keine Einstellung nötig, aber viele möglich
- Übersetzt in *31 Sprachen*

> Tipp: Zusammen mit [Lithium](https://example.com/lithium) wird es noch flüssiger.

![Vergleich der Bilder pro Sekunde](https://bilder.example.com/vergleich.png)

## Tasten

| Taste | Wirkung |
| --- | --- |
| \`F6\` | an und aus |
| \`Umschalt\` + \`F6\` | Einstellungen öffnen |

### Häufige Fragen

<details><summary>Brauche ich das auch auf dem Server?</summary>

Nein. Es läuft nur bei dir.

</details>

Fehler gefunden? Dann schreib mir auf der [Projektseite](https://example.com/fehler).

<script>document.title = "kaputt"</script><iframe src="https://example.com"></iframe><img src="x" onerror="document.title='kaputt'">
`;

const TEXT_EN = (titel: string, kurz: string) => `# ${titel}

${kurz}

## What you get

- Runs with **Fabric**, Quilt and NeoForge
- No setup needed, but lots of options
- Translated into *31 languages*

> Tip: Together with [Lithium](https://example.com/lithium) it gets even smoother.

![Comparison of frames per second](https://bilder.example.com/vergleich.png)

## Keys

| Key | What it does |
| --- | --- |
| \`F6\` | on and off |
| \`Shift\` + \`F6\` | open settings |

### FAQ

<details><summary>Do I need this on the server too?</summary>

No. It only runs on your side.

</details>

Found a bug? Then tell me on the [project page](https://example.com/fehler).
`;

const projekt = (w: Ware): Projekt => ({
  info: { ...w.info, autor: null },
  text: wahl.get("sprache") === "en" ? TEXT_EN(englisch(w.info.titel), englisch(w.info.beschreibung)) : TEXT(w.info.titel, w.info.beschreibung),
  text_ist_html: false,
  seiten: { client: "noetig", server: "nie" },
  lizenz: "MIT",
  galerie: w.info.projekt.startsWith("viele")
    ? []
    : [
        { url: TAGBILD, titel: "Am Morgen" },
        { url: ABENDBILD, titel: "Sonnenuntergang hinter dem Dorf" },
        { url: NACHTBILD, titel: null },
      ],
  links: [
    { art: "quelltext", url: "https://example.com/quelltext" },
    { art: "fehler", url: "https://example.com/fehler" },
    { art: "discord", url: "https://example.com/discord" },
  ],
  mitwirkende: [
    { name: w.info.autor ?? "", rolle: "Owner", bild: null },
    { name: "krumel", rolle: "Developer", bild: null },
    { name: "uebersetzerin", rolle: "Translator", bild: null },
  ],
});

const KATEGORIEN: Partial<Record<Bereich, [string, string[]][]>> = {
  mod: [["categories", "adventure decoration economy equipment food game-mechanics library magic management mobs optimization social storage technology transportation utility worldgen".split(" ")]],
  modpack: [["categories", "adventure challenging combat lightweight magic multiplayer optimization quests technology".split(" ")]],
  shader: [
    ["categories", "cartoon fantasy realistic semi-realistic vanilla-like".split(" ")],
    ["features", "atmosphere bloom colored-lighting foliage path-tracing pbr reflections shadows".split(" ")],
    ["performance impact", "potato low medium high screenshot".split(" ")],
  ],
  ressourcenpaket: [
    ["categories", "combat decoration realistic simplistic themed tweaks vanilla-like".split(" ")],
    ["features", "audio blocks entities fonts gui items models".split(" ")],
    ["resolutions", "8x- 16x 32x 64x 128x 256x 512x+".split(" ")],
  ],
  datenpaket: [["categories", "adventure multiplayer mobs utility worldgen".split(" ")]],
};

const SCHON: Record<Id, string[]> = { [uuid(1)]: ["sodium", "fabric-api", "lithium"], [uuid(3)]: ["fabric-api"] };

// ---------------------------------------------------------------- Befehle

export function modsEinhaengen(nachbau: Nachbau, u: Umfeld) {
  const eingebaut = new Map<Id, Inhalt[]>();
  const plaene = new Map<string, { plan: Plan; profil: Id }>();
  const pakete = new Map<string, Paket>();
  let marke = 0;
  let fehlversuche = 0;
  const vorher = { ...nachbau };

  const passende = (l: Lader): Lader[] => (l === "quilt" ? ["quilt", "fabric"] : [l]);
  const passt = (v: Version, art: InhaltArt, p: Profil) => v.minecraft.includes(p.game_version) && (art !== "mod" || v.lader.some((l) => passende(p.loader).includes(l)));
  const profil = (id: Id): Profil => {
    const p = u.profile().find((x) => x.id === id);
    if (!p) throw fehler("profil_fehlt", "Dieses Profil gibt es nicht mehr.");
    return p;
  };
  const alsInhalt = (v: Version, w: Ware): Inhalt => ({
    id: uuid(80_000 + ++marke),
    kind: w.art as InhaltArt,
    source:
      v.plattform === "modrinth"
        ? { type: "modrinth", project_id: v.projekt, version_id: v.id, file_name: v.datei.name, download_url: v.datei.url, file_hash_sha1: v.datei.sha1 }
        : { type: "curse_forge", project_id: Number(v.projekt), file_id: marke, file_name: v.datei.name, download_url: v.datei.url, file_hash_sha1: v.datei.sha1, file_fingerprint: null },
    file_name_override: null,
    display_name: w.info.titel,
    version: v.nummer,
    game_versions: v.minecraft,
    associated_loader: v.lader[0] ?? null,
    enabled: true,
    updates_enabled: true,
    modpack_origin: null,
    force_include_versions: [],
  });
  const inhalte = async (id: Id) => {
    const alt = (await vorher.inhalte_liste?.({ profil: id })) ?? { inhalte: [], eigene: [], kaputt: [] };
    // Auf dieser Seite soll es noch etwas zu installieren geben: nur zwei Profile haben schon etwas.
    const schon = wahl.get("seite") === "mods" ? alt.inhalte.filter((i) => (SCHON[id] ?? []).includes(projektVon(i))) : alt.inhalte;
    return { ...alt, inhalte: [...schon, ...(eingebaut.get(id) ?? [])] };
  };
  const projektVon = (i: Inhalt) => ("project_id" in i.source ? String(i.source.project_id) : "");

  async function laden(vorgang: Id, teile: number) {
    u.sende("vorgang", { vorgang, ereignis: { art: "schritt", schritt: "mods" } });
    for (let i = 0; i <= 20; i++) {
      do {
        await warten(wahl.has("steht") ? 60 : 70);
        if (u.abbrueche.has(vorgang)) throw fehler("abgebrochen", "Abgebrochen.", "", true);
      } while (wahl.has("steht") && i === 12);
      u.sende("vorgang", { vorgang, ereignis: { art: "fortschritt", schritt: "mods", dateien: Math.floor((i / 20) * teile), dateien_gesamt: teile, bytes: i * 1e5, bytes_gesamt: 2e6 } });
    }
  }

  function planen(p: Profil, wuensche: Wunsch[], schon: Inhalt[]): Plan {
    const plan: Plan = { plan: `plan-${++marke}`, posten: [], optional: [], konflikte: [], fehlt: [], einschalten: [] };
    const gesehen = new Set<string>();
    const da = new Set(schon.map(projektVon));
    const offen = wuensche.map((w) => ({ ...w, fuer: null as string | null }));
    const empfohlen = new Set<string>();
    for (let w = offen.shift(); w; w = offen.shift()) {
      const ware = finde(w.projekt, w.plattform);
      if (!ware || gesehen.has(w.projekt) || (w.fuer && da.has(w.projekt))) continue;
      gesehen.add(w.projekt);
      const alle = versionen(ware);
      const v = w.version ? alle.find((x) => x.id === w.version) : alle.find((x) => passt(x, ware.art as InhaltArt, p));
      if (!v) {
        if (w.fuer) {
          plan.fehlt.push({ titel: ware.info.titel, fuer: w.fuer });
          continue;
        }
        throw fehler("keine_version", `„${ware.info.titel}“ gibt es nicht für Minecraft ${p.game_version} mit diesem Modloader.`, "Wähle eine andere Version oder ein anderes Profil.");
      }
      plan.posten.push({ version: v, titel: ware.info.titel, art: ware.art as InhaltArt, fuer: w.fuer, ersetzt: null, unpassend: !passt(v, ware.art as InhaltArt, p) });
      for (const b of ware.braucht) offen.push({ plattform: w.plattform, projekt: b, art: "mod", fuer: ware.info.titel });
      ware.dazu.forEach((d) => empfohlen.add(d));
      for (const g of ware.gegen) if (da.has(g) || wuensche.some((x) => x.projekt === g)) plan.konflikte.push({ titel: ware.info.titel, mit: finde(g)?.info.titel ?? g });
    }
    plan.optional = [...empfohlen].filter((d) => !gesehen.has(d) && !da.has(d)).flatMap((d) => finde(d)?.info ?? []);
    return plan;
  }

  const eigene: Nachbau = {
    async plattform_suche({ plattform, suche: s }) {
      if (zustand === "laedt") await new Promise(() => {});
      await warten(120);
      if (zustand === "offline") throw fehler("netz", "Keine Verbindung.", "Prüfe deine Internetverbindung und versuche es noch einmal.");
      if (zustand === "fehler" && plattform === "modrinth" && fehlversuche++ < 2) throw fehler("netz", "Der Server hat nicht rechtzeitig geantwortet.", "Versuch es gleich noch einmal.");
      if (zustand === "mehrfehler" && s.ab) throw fehler("netz", "Der Server hat nicht rechtzeitig geantwortet.");
      const worte = (s.text ?? "").toLowerCase().split(/\s+/).filter(Boolean);
      const treffer = waren
        .filter((w) => w.info.plattform === plattform && w.art === (s.bereich ?? "mod"))
        .map((w) => w.info)
        .filter((i) => worte.every((x) => `${i.titel} ${i.beschreibung}`.toLowerCase().includes(x)))
        .filter((i) => !s.minecraft?.length || s.minecraft.some((v) => i.minecraft.includes(v)))
        .filter((i) => !s.lader?.length || s.lader.some((l) => i.lader.includes(l)))
        .filter((i) => (s.kategorien ?? []).every((k) => i.kategorien.includes(k)))
        .filter(() => zustand !== "leer");
      if (s.sortierung === "downloads" || s.sortierung === "beliebt") treffer.sort((a, b) => b.downloads - a.downloads);
      if (s.sortierung === "neu" || s.sortierung === "aktualisiert") treffer.sort((a, b) => (b.geaendert ?? "").localeCompare(a.geaendert ?? ""));
      return { treffer: treffer.slice(s.ab ?? 0, (s.ab ?? 0) + s.anzahl), gesamt: treffer.length };
    },
    async plattform_projekt({ plattform, projekt: id }) {
      await warten(60);
      if (zustand === "detailfehler") throw fehler("netz", "Der Server hat nicht rechtzeitig geantwortet.", "Versuch es gleich noch einmal.");
      const w = finde(id, plattform);
      if (!w) throw fehler("nicht_gefunden", "Das gibt es nicht mehr.");
      const p = projekt(w);
      if (wahl.has("lang")) p.info.titel = "Die unglaublich ausführliche Erweiterung für Waldbewohner";
      return p;
    },
    async plattform_projekte(a) {
      const da = a.projekte.flatMap((p) => finde(p, a.plattform)?.info ?? []);
      const fremd = a.projekte.filter((p) => !finde(p, a.plattform));
      return [...da, ...((fremd.length && (await vorher.plattform_projekte?.({ ...a, projekte: fremd }))) || [])];
    },
    async plattform_versionen(a) {
      const w = finde(a.projekt, a.plattform);
      if (!w) return (await vorher.plattform_versionen?.(a)) ?? [];
      return versionen(w).filter((v) => (!a.minecraft || v.minecraft.includes(a.minecraft)) && (!a.lader.length || a.lader.some((l) => v.lader.includes(l))));
    },
    plattform_aenderungen: () => "## Neu\n\n- Fackeln flackern nicht mehr, wenn man rennt\n- 12 % mehr Bilder pro Sekunde in großen Dörfern\n\n## Behoben\n\n- Absturz beim Öffnen der Karte auf alten Grafikkarten",
    plattform_kategorien: ({ plattform, bereich }) =>
      plattform === "curse_forge"
        ? ["Adventure", "Food", "Map and Information", "Storage", "World Gen"].map((name) => ({ id: name, name, gruppe: null }))
        : (KATEGORIEN[bereich] ?? []).flatMap(([gruppe, l]) => l.map((id) => ({ id, name: id, gruppe }))),

    inhalte_liste: ({ profil: id }) => inhalte(id),
    async inhalte_planen({ profil: id, wuensche }) {
      await warten(150);
      const plan = planen(profil(id), wuensche, (await inhalte(id)).inhalte);
      plaene.set(plan.plan, { plan, profil: id });
      return plan;
    },
    async inhalte_installieren({ plan: name, vorgang }) {
      const p = plaene.get(name);
      if (!p) throw fehler("verfallen", "Das ist nicht mehr aktuell.", "Fang den Schritt noch einmal an.");
      await laden(vorgang, p.plan.posten.length);
      const neu = p.plan.posten.flatMap((x) => {
        const w = finde(x.version.projekt);
        return w ? [alsInhalt(x.version, w)] : [];
      });
      const namen = new Set(neu.map(projektVon));
      eingebaut.set(p.profil, [...(eingebaut.get(p.profil) ?? []).filter((i) => !namen.has(projektVon(i))), ...neu]);
      u.sende("inhalte_geaendert", { profil: p.profil });
      const hand = p.plan.posten.filter((x) => x.version.datei.url === null);
      if (!hand.length) return null;
      return {
        hand: "hand-mods",
        dateien: hand.map((x) => ({ inhalt: uuid(1), titel: x.titel, link: "https://example.com/", dateiname: x.version.datei.name, groesse: x.version.datei.groesse, sha1: x.version.datei.sha1 ?? "", ziel: "mods" })),
      };
    },
    salami_pack: vorher.salami_pack ?? (() => []),

    async modpack_laden({ version, vorgang }) {
      await laden(vorgang, 1);
      const w = packs.find((x) => version.startsWith(`${x.info.projekt}-v`));
      const v = w && versionen(w).find((x) => x.id === version);
      if (!w || !v) throw fehler("nicht_gefunden", "Das gibt es nicht mehr.");
      const enthalten = mods.filter((m) => m.info.projekt !== "zahnradwelt").flatMap((m) => {
        const x = versionen(m)[0];
        return x ? [alsInhalt(x, m)] : [];
      });
      const heikel = w.info.projekt === "dunkelwald";
      const paket: Paket = {
        paket: `paket-${++marke}`,
        braucht_zustimmung: heikel,
        herkunft: { type: "modrinth", project_id: v.projekt, version_id: v.id },
        vorschau: {
          format: "mrpack",
          name: w.info.titel,
          version: v.nummer.split("+")[0] ?? "",
          beschreibung: w.info.beschreibung,
          minecraft: v.minecraft[0] ?? "",
          lader: v.lader[0] ?? "fabric",
          lader_version: null,
          inhalte: enthalten,
          optional: enthalten.slice(-3).map((i) => i.id),
          dateien: ["config/frische-brise.json", "options.txt", "resourcepacks/holzwerk.zip"],
          groesse_download: 312_000_000,
          groesse_entpackt: 540_000_000,
          programme: heikel ? ["start-hilfe.bat"] : [],
          unbekannte_mods: heikel ? ["mods/dunkelwald-kern-3.2.jar", "mods/bossmusik.jar"] : [],
          skript_mods: heikel ? ["Minescript"] : [],
          fremde_quellen: heikel ? ["dateien.example.com"] : [],
          ignoriert: heikel ? ["../autostart.lnk"] : [],
          fehlt: [],
          alles_bekannt: false,
        },
      };
      pakete.set(paket.paket, paket);
      return paket;
    },
    async modpack_anlegen({ paket: id, name, vorgang }) {
      const p = pakete.get(id);
      if (!p) throw fehler("verfallen", "Das ist nicht mehr aktuell.", "Fang den Schritt noch einmal an.");
      await laden(vorgang, p.vorschau.inhalte.length);
      const neu = u.neuesProfil({ name: name ?? p.vorschau.name, game_version: p.vorschau.minecraft, loader: p.vorschau.lader });
      eingebaut.set(neu.id, p.vorschau.inhalte);
      u.sende("profile_geaendert", null);
      return { profil: neu, hand: null };
    },
    modpack_verwerfen: ({ paket }) => (pakete.delete(paket), null),
  };
  if (zustand === "schluessel") eigene.programm_start = () => ({ ...programm(), curseforge: false });
  Object.assign(nachbau, eigene);
}

/** Springt nach der Adresse gleich zur richtigen Stelle. */
export function modsZeigen() {
  if (wahl.get("seite") !== "mods") return;
  const id = wahl.get("projekt");
  const ziel = wahl.get("ziel");
  const zielprofil = ziel ? uuid(Number(ziel)) : undefined;
  if (id) gehen({ seite: "mods", projekt: { quelle: wahl.get("quelle") ?? "modrinth", id, ...(wahl.has("versionen") && { versionen: true }) }, ...(zielprofil && { zielprofil }) });
  else if (zielprofil) gehen({ seite: "mods", zielprofil });
}

if (wahl.has("gemerkt")) {
  const liste = ["iris", "zimmerei", "zahnradwelt", "morgentau"].flatMap((id) => {
    const w = finde(id);
    return w ? [{ ...w.info, art: w.art }] : [];
  });
  localStorage.setItem("salami-merkliste", JSON.stringify(liste));
}
