# Ein Emote bauen – Anleitung

Format: `server/capes/README.md` („Emotes hinzufügen“). Werkzeug: `werkzeug.mjs` (Kopfkommentar). Hier steht, wie es gut wird.

## Ablauf

1. Eigene Datei `scripts/emotes/<id>.mjs`, die `export default [emote]` liefert. Keine andere Datei ändern.
2. `node scripts/emotes/einzeln.mjs scripts/emotes/<id>.mjs /pfad/zum/scratch/<id>.json` prüft wie der Server.
3. `python3 scripts/emotes/ansicht.py /pfad/zum/scratch/<id>.json --bilder 12 --aus /pfad/zum/scratch/<id>.png` → Bildstreifen
   **ansehen**. Danach Ausschnitte: `--von 1.2 --bis 2.0 --bilder 12` für schnelle Stellen, `--dreh 90` von der Seite, `--dreh 200`
   von hinten. Der Boden hat ein Raster (ein Feld = 4 Pixel): rutschende oder versinkende Füße fallen auf, die Fußtiefe steht dabei.
4. Mindestens acht Runden. Erst die Haltungen (drei, vier starke Bilder), dann der Weg dazwischen, zuletzt Requisiten, Funken, Töne.

```js
import { figur, teil, um, achteck, bild, zeig } from "./werkzeug.mjs";
const meins = {
  id: "drum_roll", names: { en_us: "Drum roll", de_de: "Trommelwirbel" }, duration: 4.2, icon: 1.3, reward: "shop_drum_roll",
  ...figur({ dauer: 4.2, rumpf: [[0, 0, 0, 0, 0, 0, 0], [0.4, 0, -1.5, 0, 14, 0, 0], …], ra: […], la: […], kopf: […], fr: […], fl: […] }),
  props: [{ on: "right_arm", parts: [teil("#c8a070", [um(0, 10, -4, 0.8, 0.8, 9)])] }],
  sounds: [{ t: 0.5, sound: "pop" }],
};
export default [meins];
```

`reward` ist Pflicht (`shop_<id>` oder `salami_<id>`), sonst hat es jeder gratis. Namen höchstens 24 Zeichen.

## Grenzen

0,2 bis 15 Sekunden oder `loop`; 32 Schlüsselbilder je Spur; 8 Requisiten (Würfel wie bei Hüten: je 64), 8 Geräusche (`snowball`, `snow`,
`bell`, `pop`, `whoosh`, `boom`, `portal`, `chime`, `step`, `eat`, `guitar`), 6 Partikelquellen (`portal`, `soul`, `enchant`, `flame`, `smoke`,
`heart`, `note`, `snow`, `spark`). Andere Spieler sehen es von allen Seiten, auch aus 15 Blöcken.

## Was gut aussieht

- **Ausholen, tun, nachschwingen.** Vor jeder großen Bewegung geht es kurz in die Gegenrichtung (0,15–0,3 s), danach federt es nach. Nichts
  startet und stoppt linear.
- **Gewicht:** Vor dem Sprung in die Knie, bei der Landung wieder. Die Hüfte sinkt, wenn ein Bein sich hebt. Füße bleiben stehen, wo sie stehen
  (`fr`/`fl` sind Fußpunkte in der Welt).
- **Versatz:** Kopf, Arme und Rumpf kommen nicht gleichzeitig an (0,05–0,12 s nacheinander).
- **Haltung lesbar:** In jedem Schlüsselbild erkennt man am Schattenriss, was passiert. Arme nicht vor dem Körper verstecken. Arme und Beine
  haben keine Gelenke – Haltungen wählen, die ohne Ellbogen und Knie funktionieren.
- **Requisiten** sitzen in der Hand: Die Hand liegt bei y 10 am Arm (Nullpunkt = Schulter). Requisiten mit `from`/`to` erscheinen und verschwinden
  mit einem Ton oder Funken, nicht einfach so. Bei `on: "body"` bewegen sie sich mit der Figur.
- **Textur** auf großen Requisiten (`textures` + `bild(palette, zeilen)`), nicht nur Farbklötze. Mehr als drei Töne je Material.
- **Rhythmus:** ruhiger Anfang, ein klarer Höhepunkt, ein Schluss mit Pointe. Töne genau auf die Bewegung (auf 0,02 s).
- Schleifen: erstes und letztes Bild gleich, Bewegung in ganzen Takten.
- Vorbilder: `silvester.mjs` (Raketenritt), `requisiten.mjs` (Gitarrensolo, Salami-Pause, Jetpack), `gesten.mjs`.
