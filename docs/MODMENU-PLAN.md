# Mod-Menü: Plan für mehr Einstellungen

Stand: 11.12.2026 · Branch `feat/mod-menu` · Pflichtpunkte und Bausteine umgesetzt (siehe „Umsetzungsstand“ unten).

Ziel: Die Module im Ingame-Menü werden deutlich stärker einstellbar (Vorbild NoRisk Client). Feste
Wünsche: Fadenkreuz selbst zeichnen, Block Outline mit Regenbogen/Verlauf/Füllung, Chat stapelt
gleiche Nachrichten, alle anderen Module großzügig mit Optionen.

Der Plan hat in den Phasen 1–7 rund 130 neue Optionen. Davon gelten 9 über die HUD-Basisklasse automatisch für alle
18 HUD-Elemente und 4 über die Farb-Einstellung für jede Farbe im Client.

## 1. Was die Recherche ergeben hat (und was nicht)

Ehrlich vorweg: **Die genauen Einstellungslisten von NoRisk Client sind öffentlich nicht
dokumentiert.** norisk.gg nennt nur „über 20 HUD-Module“, die man „platzieren und gestalten“ kann;
die Changelog-Seite war leer, eine Liste der Optionen je Mod habe ich nicht gefunden. Auch für
Badlion und Feather gab es nur Bruchstücke. Die Optionen unten sind deshalb **eigene Vorschläge**
nach dem, was bei solchen Clients üblich ist – nicht eine Abschrift von NoRisk. Wer es genau
wissen will, muss NoRisk starten und die Menüs durchsehen (Screenshots genügen als Ideenquelle).

Belegt gefunden:

| Quelle | Was dort steht |
|---|---|
| Lunar Client, Fadenkreuz | Drei Reiter: Einfach (Dicke, Größe, Abstand, Punkt), Vorlagen (14 Stück), Eigenes (16×16-Raster: Linksklick setzt, Rechtsklick löscht, Entf leert, Vorschau). Teilen per Code in die Zwischenablage, Import per Code. Größe klein/normal/groß/auto. Farbe: Vanilla-Mischung, fest (mit Deckkraft und Chroma) oder dynamisch (Standard / Gegner rot / Freund grün). Umriss auch für eigene Fadenkreuze. |
| Badlion, Keystrokes | Textschatten, CPS-Modus, Dicke der Leertaste, Ausblend-Dauer, Randbreite, Textgröße; Tasten umbenennen; einzelne Tasten verschieben. |
| Block-Outline-Mods (Block Outline Customizer, HighlightFX, AnomaTweaks) | Farbe, Deckkraft, Breite, RGB-Modus; Chroma getrennt für Umriss und Füllung; Füllung zusätzlich zum Umriss; nur die angesehene Seite. |
| AxolotlClient (Modulliste) | Zusätzliche HUD-Arten, die Salami noch nicht hat: Server-IP, Kompass, Speicher, Spielerzahl, Bossbar, Pfeile. (Nicht Teil dieses Plans, nur als Merkposten.) |
| Enhanced QoL / paper Client | Chat mit eigenem Hintergrund, Textgröße, Zeilenabstand; Fadenkreuz-Editor als Raster mit Speichern. |

Es wird kein fremder Code und kein fremdes Bild übernommen; Vorlagen-Fadenkreuze zeichnen wir selbst.

## 2. Inventar: Module und ihre heutigen Einstellungen

Jedes Modul hat zusätzlich `keybind` (An/Aus-Taste). Schreibweise: `id` (Art, Standard, Bereich).

### Gemeinsame Basis

- **Alle HUD-Elemente (`HudModule`)**: `x`, `y` (versteckt, per Editor), `scale` (Zahl 1,0 · 0,5–4,0),
  `own_style` (Schalter aus) → `background` (an), `background_color` (Farbe #80000000),
  `corner_radius` (3 · 0–6), `text_shadow` (aus); `custom_colors` (aus) → `accent_color` (#B23A3A),
  `text_color` (#FFFFFF).
- **Einzeilige Anzeigen (`TextHudModule`)**: zusätzlich `show_label` (an).
- **Farbe (`ColorSetting`)**: ARGB + Schalter „Regenbogen“ (fest 4 s je Umlauf, Sättigung mind. 60 %).

### Client

| Modul | Heutige Einstellungen |
|---|---|
| Oberfläche (`gui_scale`) | `hud_scale` (1,0 · 0,5–3), `hud_style` (Clean/Minimal/Klassisch), `hud_opacity` (45 · 0–100), `hud_radius` (3 · 0–6), `hud_border` (aus), `hud_shadow` (Auto/An/Aus), `hud_accent_labels` (aus), `hud_snap` (an), `clickgui_scale` (1,0 · 0,5–2), `custom_colors` (aus), `accent_color`, `header_color`, `panel_color` |
| Randloses Vollbild, Salami-Theme | keine |

### HUD

| Modul | Basis | Heutige Einstellungen |
|---|---|---|
| Uhr (`clock`) | Text | `seconds` (aus) |
| CPS | Text | `show_right` (an) |
| Tageszähler, TPS, Laufzeit, Ressourcenpaket | Text | keine eigenen |
| Jump Reset, Reichweite | Text | `show_seconds` (3 · 1–10) |
| Tempo (`speedometer`) | Text | `horizontal` (an) |
| Keystrokes | HUD | `key_size` (22 · 16–32), `gap` (2 · 0–6), `mouse`, `show_cps`, `space`, `fade` (alle an), `custom_pressed` (aus) → `pressed_color`, `pressed_text_color` |
| Tränke (`potion_status`) | HUD | `icons` (an), `hide_vanilla` (aus) |
| Schild-Status | HUD | `only_holding` (an) |
| Toggle Sprint | HUD | `mode` (Umschalten/Immer), `show_text` (an) |
| Rüstung (`armor_hud`) | HUD | `percent` (an), `main_hand` (an) |
| Combo-Zähler | HUD | `timeout` (3 · 1–10) |
| Info-HUD | HUD | `fps`, `ping`, `coords` (an), `direction`, `biome` (aus), `align` (Links/Rechts) |
| Item-Zähler | HUD | `totems`, `crystals`, `gapples`, `pearls` (an), `obsidian` (aus), `hide_empty` (an) |
| Logo | HUD | `opacity` (0,8 · 0,1–1), `show_name` (an) |
| Wasserzeichen | HUD | `logo` (an), `version`, `tagline` (aus) |
| Scoreboard | Modul | `hide` (aus), `hide_numbers` (an), `size` (1,0 · 0,5–1,5), `background` (1,0 · 0–2) |
| Titel (`titles`) | Modul | `hide_titles` (aus), `title_size` (0,6 · 0,2–1,5), `hide_actionbar` (aus), `actionbar_up` (0 · −20–100) |

### Optik (Visual)

| Modul | Heutige Einstellungen |
|---|---|
| Fadenkreuz (`crosshair`) | `style` (Kreuz/Punkt/Kreis/Salami), `color` (#FFFFFF), `theme_color` (aus), `size` (5 · 1–20), `gap` (2 · 0–10), `thickness` (1 · 1–4), `center_dot` (aus), `outline` (an) |
| Block Outline | `color` (#B23A3A), `theme_color` (an), `width` (2,5 · 1–6) |
| Hitbox | `color`, `eye_line` (an), `eye_color`, `look_line` (an), `look_color` |
| Hit Color | `color` (#B23A3A), `opacity` (0,7 · 0,1–1) |
| Namensschilder (`nametags`) | `show_own`, `show_health`, `show_armor`, `show_items`, `durability` (an), `mobs` (aus), `range` (64 · 8–64), `scale` (1,0 · 0,5–3), `distance_scale` (aus), `background` (0,25 · 0–1) |
| Lebensanzeige (`health_indicators`) | `mobs` (aus), `hearts` (an) |
| Zoom | `zoom_key` (C), `strength` (4 · 1,5–10), `scroll`, `smooth_camera`, `animation` (an) |
| Free Look | `look_key` (Alt links), `toggle` (aus), `invert_pitch` (aus) |
| FOV | `fov` (90 · 30–150), `static` (aus) |
| Fullbright | `brightness` (10 · 1–15) |
| Motion Blur | `strength` (5 · 1–9) |
| Farbsättigung | `saturation` (1,5 · 0–2) |
| Zeit / Wetter | `time` (6000 · 0–23999) / `weather` (Klar/Regen/Gewitter) |
| Eigener Himmel | `sky` (Sommer/Sonnenuntergang/Aurora/Galaxie/Candy/Eigenes), `time` (Auto/Tag/…), `sun_moon` (an), `stars` (aus), `fog` (an), `image`, Knöpfe „nächstes Bild“, „Ordner“ |
| Kein Nebel | `distance` (an), `water`, `lava` (aus) |
| Partikel | je Sorte ein Schalter „ausblenden“: Explosionen (an), Treffer, Totem, Blockabbau, Tränke, Feuer/Rauch, Wetter, Sonstige (aus) |
| Pfeilspur | `particle` (Flamme/Herz/Krit/End Rod/Note/Wolke/Farbe), `only_own` (an), `color` |
| Glint-Farbe | `color` (ohne Regenbogen) |
| Item-Modell | `x`, `y`, `z` (0 · −0,5–0,5), `size` (1,0 · 0,3–1,5) |
| Seiten-Schild | `side` (0,25), `down` (0,15), `size` (0,85), `always` (aus) |
| Niedriges Feuer | `height` (0,3 · 0,05–0,6) |
| Alte Animationen | `no_cooldown_dip` (an), `instant_switch` (aus) |
| Lichtlevel | `range` (12 · 4–24), `color_dark`, `color_night` |
| Live-Tracker | `range` (32 · 4–64), `hands` (an), `through_walls`, `mobs` (aus), `scale` (1,0 · 0,5–1,5) |
| Overlay (Texturen) | `gui` (an), `gui_color`, `ores`, `glass` (an) |
| Klarer Hintergrund | `inventories`, `menu_blur` (an) |
| Rüstung verstecken | `who` (Selbst/Spieler) |
| Capes | `cape` (15 Werte), `quality` (HD/QHD/UHD), `animated`, `elytra`, `others` (an) |
| Hüte / Buddy / Mini Me | `hat` + `others` / `buddy`, `place`, `others` / `name`, `place`, `others` |
| Kein Hurt-Cam, Item-Physik, Shiny Pots, TNT-Timer | keine |

### Sonstiges und Soziales

| Modul | Heutige Einstellungen |
|---|---|
| Chat Tweaks | `timestamps` (an), `history` (500 · 100–2000) |
| Tab Tweaks | keine (Ping als Zahl) |
| Auto-Reconnect | `auto` (an), `delay` (5 · 2–30) |
| Auto-Text | 5 × `key_n` + `text_n` |
| Kits | `kit` (12 Werte), `apply_key` (K), `only_inventory` (an), `delay` (1 · 0–5), Knopf „aktuelles speichern“, `custom_1..3` |
| Keine Fortschritte | `recipes` (an), `chat` (aus) |
| Panik-Trennen | `trigger_key` |
| Streamer-Modus | `alias` („Salami“), `hide_coords` (an) |
| Trennen bestätigen | keine |
| Emotes | `camera`, `share`, `others`, `sounds` (an) |
| Freunde | Knopf „öffnen“, `menu_key`, `messages`, `online`, `sound` (an) |

## 3. Neue Einstellungs-Arten im Menü

Beide Menüs (`ModSettingsScreen` und die Panel-Ansicht `ClickGuiScreen`) zeichnen Einstellungen
per `instanceof`-Kette – **jede neue Art braucht beide Bildschirme** und darf nur Skin-Bausteine
nutzen (Vertrag in `gui/skin/SKINS.md`). Wo die Panel-Ansicht zu schmal ist, zeigt sie einen Knopf
„Bearbeiten“, der die große Ansicht öffnet.

| Nr. | Art | Wofür | Umsetzung |
|---|---|---|---|
| A1 | **Farbe mit Effekt** (Ausbau von `ColorSetting`) | alle Farben | Statt nur „Regenbogen an/aus“: Effekt Fest / Regenbogen / Verlauf / Pulsieren, dazu Tempo, Sättigung, zweite Farbe. Im `ColorPicker` als Reiter. Details in 4.1. |
| A2 | **Abschnitt zum Aufklappen** (`GroupSetting`) | alle Module mit mehr als ~8 Optionen | Überschrift mit Pfeil; die Einstellungen darunter tragen `group(id)`. Ersetzt die heutige feste Zweiteilung „Modul / Darstellung“ (bleibt als Standard-Gruppe erhalten). Auf-/Zu-Zustand im `gui`-Teil der Config, nicht im Modul. |
| A3 | **Pixel-Zeichenfeld** (`PixelGridSetting`) | Fadenkreuz | Raster mit Linksklick setzen, Rechtsklick löschen, Ziehen malt; Werkzeuge Stift/Radierer/Spiegeln/Leeren. Eigener Bildschirm `CrosshairEditorScreen`. Details in 5.1. |
| A4 | **Vorlagen-Galerie** (`PresetSetting`) | Fadenkreuz-Vorlagen und eigene Speicherplätze | Kacheln mit Mini-Vorschau, Klick wählt, Knöpfe Neu/Kopieren/Löschen/Teilen. |
| A5 | **Live-Vorschau** im Einstellungsbildschirm | Fadenkreuz, Block Outline, alle HUD-Elemente, Keystrokes | Kasten oben im Fenster; das Modul liefert `renderPreview(g, x, y, w, h)`. HUD-Elemente zeichnen sich dort einfach selbst (mit Beispielwerten), Fadenkreuz auf hellem **und** dunklem Feld. |
| A6 | **Bereichs-Regler** (`RangeSetting`, zwei Griffe) | Namensschilder (Sichtweite von–bis), Chat (Deckkraft) – wenige Stellen | Speichert `{min, max}`. Niedrige Priorität; kann anfangs durch zwei Zahlen ersetzt werden. |
| A7 | **Auswahlliste** für `ModeSetting` | alle Modi mit mehr als 3 Werten (Cape 15, Kit 12, Pfeilspur 7) | Heute nur Durchklicken. Aufklappliste statt Knopf, sobald mehr als 3 Werte. Keine Änderung am Speicherformat. |
| A8 | **Mehrfach-Auswahl** (`MultiSetting`, Chips) | Info-HUD-Zeilen, Item-Zähler, Partikel | Nur Darstellung: fasst vorhandene `BoolSetting` einer Gruppe als Chips zusammen. IDs und Speicherformat bleiben. |
| A9 | **Zahl mit Eingabe** | alle Regler | Doppelklick auf den Wert → Zahl tippen; Mausrad ±1 Schritt; Rechtsklick = Standard. Zusätzlich Einheit im Wert („px“, „%“, „s“) über `NumberSetting.unit()`. |
| A10 | **Zurücksetzen je Einstellung und je Modul** | alle | Kleiner Pfeil an geänderten Zeilen, „Alles zurücksetzen“ im Kopf. `resetAll()` gibt es schon. |
| A11 | **Suche in den Einstellungen** | Module mit vielen Optionen | Suchfeld im Kopf des Einstellungsfensters, filtert Zeilen nach Name. |

Reihenfolge nach Nutzen: A1, A2, A5, A3+A4, A7, A9, A10, A8, A11, A6.

## 4. Gemeinsame Bausteine (wirken auf viele Module)

### 4.1 Farbe mit Effekt (A1) – 4 neue Optionen an jeder Farbe

| ID (im Farbobjekt) | Name | Art | Standard | Bereich |
|---|---|---|---|---|
| `mode` | Effekt | Auswahl | Fest | Fest · Regenbogen · Verlauf · Pulsieren |
| `speed` | Tempo | Zahl | 4 s je Umlauf | 0,5–20 s |
| `saturation` | Sättigung (Regenbogen) | Zahl | 80 % | 20–100 % |
| `color2` | Zweite Farbe (Verlauf, Pulsieren) | Farbe | Weiß | ARGB |

- Verlauf: wandert zwischen Farbe 1 und 2 hin und her; bei Text und Linien optional **räumlich**
  (jeder Buchstabe / jede Kante einen Schritt weiter – „Chroma-Welle“). Dafür bekommt
  `ColorSetting` neben `argb()` ein `argbAt(versatz)`.
- Speichern: Das Objekt `{"color": "#…", "chroma": true}` bleibt gültig und wird nur erweitert
  (`mode`, `speed`, `saturation`, `color2`). `"chroma": true` wird weiter mitgeschrieben, wenn der
  Effekt Regenbogen ist – so lesen auch ältere Mod-Versionen die Datei richtig.
- Farben mit `noChroma()` (Glint, Overlay-GUI: jede Änderung rechnet eine Textur neu) bleiben fest.
- Zusätzlich im Farbwähler: 8 eigene Farb-Speicherplätze („Zuletzt benutzt“), global im `gui`-Teil.

### 4.2 HUD-Elemente (`HudModule`) – 9 neue Optionen für alle 18 Elemente

Sichtbar bei „Eigener Stil“ bzw. „Eigene Farben“ wie bisher, als Abschnitt „Darstellung“.

| ID | Name | Art | Standard | Bereich |
|---|---|---|---|---|
| `border` | Rand | Schalter | aus | – |
| `border_color` | Randfarbe | Farbe (A1) | #40FFFFFF | ARGB |
| `border_width` | Randbreite | Zahl | 1 px | 1–3 |
| `padding` | Innenabstand | Zahl | 3 px | 0–8 |
| `background_blur` | Hintergrund weichzeichnen | Schalter | aus | – (nur wenn auf allen Versionen machbar, sonst streichen) |
| `opacity` | Deckkraft des ganzen Elements | Zahl | 100 % | 20–100 % |
| `anchor` | Ausrichtung beim Wachsen | Auswahl | Auto | Auto · Links · Mitte · Rechts |
| `hide_in_f3` | Bei F3 ausblenden | Schalter | an | – |
| `hide_in_chat` | Bei offenem Chat ausblenden | Schalter | aus | – |

`HudStyle` bekommt dafür die Randbreite dazu; `corner_radius` bleibt bei 0–6 (Grenze von
`GuiDraw.rounded`). Im Modul „Oberfläche“ kommen dieselben Dinge als globale Vorgabe dazu:
`hud_border_color`, `hud_padding` (3 · 0–8), `hud_background_color` (Farbe statt nur Deckkraft;
`hud_opacity` bleibt und wirkt weiter).

### 4.3 Einzeilige Anzeigen (`TextHudModule`) – 4 neue Optionen für 9 Anzeigen

| ID | Name | Art | Standard | Bereich |
|---|---|---|---|---|
| `label_style` | Textformat | Auswahl | „FPS 120“ | „FPS 120“ · „120 FPS“ · „FPS: 120“ · „[120 FPS]“ |
| `custom_label` | Eigene Bezeichnung | Text | leer (= Standard) | 16 Zeichen |
| `bold` | Fett | Schalter | aus | – |
| `min_width` | Feste Breite | Zahl | 0 (= automatisch) | 0–120 px |

`show_label` bleibt unverändert (aus = nur der Wert), `label_style` gilt nur, wenn es an ist –
damit braucht es keine Umrechnung alter Configs.

## 5. Die drei festen Wünsche

### 5.1 Fadenkreuz – selbst zeichnen (höchste Priorität)

Aufbau des Einstellungsfensters in drei Reitern (A2/A4): **Form**, **Vorlagen**, **Eigenes**.
Oben immer die Live-Vorschau (A5) auf hellem und dunklem Grund, in echter Größe und 4-fach.

Neue/erweiterte Einstellungen:

| ID | Name | Art | Standard | Bereich |
|---|---|---|---|---|
| `source` | Art | Auswahl (Reiter) | Form | Form · Vorlage · Eigenes |
| `style` *(vorhanden, erweitert)* | Form | Auswahl | Kreuz | + T-Form (ohne oberen Strich), Plus dick, X, Pfeil, Quadrat, Eckwinkel |
| `gap`, `size`, `thickness` *(vorhanden)* | – | – | – | Bereich von `thickness` auf 1–6 erweitern |
| `center_dot_size` | Punktgröße | Zahl | 1 px | 1–5 |
| `outline_color` | Umrissfarbe | Farbe | #A0000000 | ARGB |
| `outline_width` | Umrissbreite | Zahl | 1 px | 1–3 |
| `preset` | Vorlage | Galerie (A4) | „Klassisch“ | ~16 selbst gezeichnete Vorlagen |
| `drawing` | Eigenes Fadenkreuz | Pixel-Zeichenfeld (A3) | leer → Start mit Kreuz | 15×15, 21×21 oder 31×31 |
| `saved` | Gespeicherte | Galerie (A4) | leer | bis 24 Stück, mit Namen |
| `pixel_scale` | Größe | Zahl | 1,0 | 0,5–4,0 (Schritt 0,5) |
| `color_mode` | Färbung | Auswahl | Eigene Farbe | Eigene Farbe · Theme · Wie gezeichnet (mehrfarbig) · Vanilla-Mischung (invertiert) |
| `dynamic_color` | Farbe je Ziel | Schalter | aus | – |
| `color_enemy` | … auf Gegner/Spieler | Farbe | #FF5555 | ARGB |
| `color_friend` | … auf Freund (Salami-Freundesliste) | Farbe | #55FF55 | ARGB |
| `color_block` | … auf Block in Reichweite | Farbe | wie Grundfarbe | ARGB |
| `hit_marker` | Treffer-Marker | Schalter | aus | kurzes X beim Treffer (0,2 s) |
| `attack_indicator` | Angriffsanzeige behalten | Schalter | an | – (heute immer an) |
| `hide_third_person` | In Außenansicht verstecken | Schalter | an | – |
| `hide_in_gui` | In Menüs verstecken | Schalter | an | – |
| `bow_spread` | Bei Bogen/Armbrust weiten | Schalter | aus | Abstand wächst beim Spannen |

Der Zeichen-Bildschirm (`CrosshairEditorScreen`):

- Raster in der gewählten Größe (ungerade Kantenlänge, damit es eine echte Mitte gibt; Mittelkreuz
  als feine Hilfslinie). Linksklick/Ziehen malt, Rechtsklick/Ziehen radiert, Mittelklick nimmt die
  Farbe auf.
- Werkzeuge: Stift, Radierer, Füllen, Linie; Spiegeln waagrecht / senkrecht / vierfach (malt alle
  vier Viertel gleichzeitig – das Wichtigste für Fadenkreuze); Verschieben um 1 Pixel; Drehen 90°;
  Leeren; Rückgängig/Wiederholen (Strg+Z / Strg+Y, 50 Schritte).
- Farbe: einfarbig (das Fadenkreuz nimmt dann die Modulfarbe samt Regenbogen an) oder mehrfarbig
  mit 8er-Palette + Farbwähler.
- „Als Vorlage laden“ (eine Form/Vorlage ins Raster kopieren und weiterbearbeiten), „Speichern
  unter …“, „Teilen“ (Code in die Zwischenablage), „Einfügen“ (Code aus der Zwischenablage).
- Speicherformat je Zeichnung: `{"name": "...", "size": 15, "pixels": "<Base64>"}`; einfarbig 1 Bit
  je Pixel, mehrfarbig Palette + 4 Bit je Pixel. Teilen-Code = `SC1:` + dasselbe Base64. Eingefügte
  Codes streng prüfen (Länge, Größe nur 15/21/31), nie blind übernehmen.
- Zeichnen im Spiel: Raster einmal in eine kleine dynamische Textur schreiben
  (`render/Textures.registerEmpty` + `write` gibt es schon) und mit einem `blit` zeichnen, statt
  bis zu 961 `fill`-Aufrufe je Frame. Umriss wird beim Schreiben der Textur mit eingerechnet.
- Alte Configs: alle heutigen IDs bleiben, `source` fehlt in alten Dateien → Standard „Form“, also
  sieht das Fadenkreuz nach dem Update genauso aus wie vorher.

### 5.2 Block Outline – Regenbogen, Verlauf, Füllung, Pulsieren

| ID | Name | Art | Standard | Bereich |
|---|---|---|---|---|
| `color` *(vorhanden)* | Linienfarbe | Farbe mit Effekt (A1) | #B23A3A | Regenbogen mit Tempo und Sättigung, Verlauf, Pulsieren kommen über 4.1 |
| `theme_color`, `width` *(vorhanden)* | – | – | an · 2,5 | `width` auf 0,5–10 erweitern |
| `outline` | Linien zeichnen | Schalter | an | – (aus = nur Füllung) |
| `gradient_along_edges` | Verlauf läuft um den Block | Schalter | aus | jede Kante einen Farbschritt weiter (`argbAt`) |
| `fill` | Füllung | Schalter | aus | – |
| `fill_color` | Füllfarbe | Farbe mit Effekt (A1) | #B23A3A | ARGB |
| `fill_opacity` | Deckkraft der Füllung | Zahl | 25 % | 5–100 % |
| `fill_mode` | Füllen | Auswahl | Ganzer Block | Ganzer Block · Nur angesehene Seite |
| `pulse` | Pulsieren | Schalter | aus | Deckkraft/Breite schwingt |
| `pulse_speed` | Puls-Tempo | Zahl | 1,5 s | 0,5–5 s |
| `pulse_strength` | Puls-Stärke | Zahl | 40 % | 10–100 % |
| `through_walls` | Durch Blöcke sichtbar | Schalter | aus | – (`WorldLines.THROUGH_WALLS` gibt es schon) |
| `full_cube` | Immer ganzer Würfel | Schalter | aus | statt der echten Form (Treppen, Zäune) |
| `expand` | Abstand zum Block | Zahl | 0,002 | 0–0,05 (gegen Flackern, „schwebender“ Rahmen) |
| `break_progress` | Beim Abbauen einfärben | Schalter | aus | Farbe/Füllung wandert mit dem Abbau-Fortschritt von Grün nach Rot |
| `entities` | Auch Entities umranden | Schalter | aus | anvisiertes Entity bekommt denselben Rahmen |

Technik: Linien gehen heute über `WorldLines.shape`. Für die Füllung braucht es einen neuen
Helfer `WorldQuads` (durchsichtige Flächen, mit und ohne Tiefentest) – das ist der einzige neue
Render-Pfad und muss je Minecraft-Version per Stonecutter-Kommentar stimmen (wie `WorldLines`).
Zuerst auf 26.3 bauen, dann alle sechs Versionen. Alte Configs: `theme_color` bleibt an → wer
nichts ändert, sieht denselben Rahmen wie heute.

### 5.3 Chat – gleiche Nachrichten stapeln und mehr

Modul `chat_tweaks` bleibt (ID nicht ändern), Anzeigename „Chat“.

| ID | Name | Art | Standard | Bereich |
|---|---|---|---|---|
| `stack` | Gleiche Nachrichten stapeln | Schalter | **an** | „Nachricht (x3)“ |
| `stack_window` | … innerhalb der letzten | Zahl | 1 Zeile (= nur direkt aufeinander) | 1–20 Nachrichten |
| `stack_seconds` | … höchstens so alt | Zahl | 60 s | 5–600, 0 = egal |
| `stack_format` | Zähler-Format | Auswahl | „(x3)“ | „(x3)“ · „[3]“ · „×3“ |
| `stack_color` | Zähler-Farbe | Farbe | Grau #AAAAAA | ARGB |
| `timestamps` *(vorhanden)* | Uhrzeit | Schalter | an | – |
| `timestamp_format` | Uhrzeit-Format | Auswahl | HH:mm | HH:mm · HH:mm:ss · 12 h |
| `timestamp_color` | Uhrzeit-Farbe | Farbe | Dunkelgrau | ARGB |
| `history` *(vorhanden)* | Verlauf | Zahl | 500 | 100–2000 |
| `keep_on_disconnect` | Verlauf beim Serverwechsel behalten | Schalter | aus | – |
| `background_opacity` | Hintergrund | Zahl | wie Vanilla | 0–100 % |
| `text_shadow` | Textschatten | Schalter | an | – |
| `animate` | Neue Nachrichten gleiten herein | Schalter | aus | – |
| `fade_time` | Sichtbar für | Zahl | 10 s | 3–60 s |
| `offset_y` | Chat höher setzen | Zahl | 0 px | 0–60 (z. B. über die Rüstungsanzeige) |
| `mention_highlight` | Eigenen Namen hervorheben | Schalter | an | färbt die Zeile leicht ein |
| `mention_sound` | … mit Ton | Schalter | aus | – |
| `highlight_words` | Weitere Wörter | Textliste | leer | bis 10 |
| `hide_words` | Nachrichten ausblenden mit | Textliste | leer | bis 20 (Spam-Filter) |
| `copy_on_click` | Rechtsklick kopiert die Nachricht | Schalter | an | – |
| `anti_spam_own` | Eigene Doppel-Nachricht warnen | Schalter | aus | – |

Stapeln – so soll es arbeiten: In `ChatComponentMixin` am Kopf von `addMessage` den **Klartext vor
dem Zeitstempel** mit den letzten `stack_window` Nachrichten vergleichen. Bei Gleichheit die alte
Zeile aus `allMessages` und `trimmedMessages` entfernen und die neue mit angehängtem Zähler
einfügen (so rutscht sie nach unten und bekommt die neue Uhrzeit). Zähler in einer kleinen Liste
neben dem Chat merken, beim Leeren des Chats mitlöschen. Signierte Nachrichten werden dabei nicht
verändert, nur die Anzeige. Leere Zeilen und Trennlinien (nur `-`, `=`, Leerzeichen) nie stapeln,
sonst zerfallen Server-Kästen. Die Felder heißen je Version gleich, die Methode nicht (siehe
vorhandene `ADD_MESSAGE`-Weiche) – auf allen sechs Versionen prüfen.

`highlight_words`/`hide_words` brauchen eine bearbeitbare Liste im Menü: `StringListSetting` zeigt
heute nur die Anzahl. Dafür eine einfache Listen-Bearbeitung (Zeile + „+“/„×“) – zählt zu A8.

## 6. Alle anderen Module

Sortiert nach Nutzen. „(4.1)“ = kommt automatisch über die Farb-Effekte, „(4.2)/(4.3)“ = über die
HUD-Basis; hier stehen nur die **zusätzlichen** eigenen Optionen.

### 6.1 Hoher Nutzen

**Keystrokes**

| ID | Name | Art | Standard | Bereich |
|---|---|---|---|---|
| `layout` | Aufbau | Auswahl | WASD + Maus + Leertaste | nur WASD · + Maus · + Leertaste · + Shift/Sprint · Pfeilform |
| `key_color` | Tastenfarbe | Farbe (A1) | Stil-Hintergrund | ARGB |
| `key_text_color` | Schriftfarbe | Farbe (A1) | Textfarbe | ARGB |
| `fade_time` | Ausblend-Dauer | Zahl | 150 ms | 0–500 |
| `press_animation` | Druck-Effekt | Auswahl | Einblenden | Einblenden · Welle von der Mitte · Schrumpfen · Keiner |
| `key_border` | Rand je Taste | Schalter | aus | – |
| `key_radius` | Ecken je Taste | Zahl | Stil-Radius | 0–6 |
| `cps_position` | CPS anzeigen | Auswahl | In der Maustaste | In der Maustaste · Eigene Zeile · Aus (ersetzt `show_cps` in der Anzeige, ID bleibt) |
| `arrows` | Pfeile statt Buchstaben | Schalter | aus | ▲◀▼▶ |
| `space_height` | Höhe der Leertaste | Zahl | 12 px | 6–22 |
| `rainbow_wave` | Regenbogen läuft über die Tasten | Schalter | aus | nutzt `argbAt` |

**Info-HUD**

| ID | Name | Art | Standard | Bereich |
|---|---|---|---|---|
| `layout` | Anordnung | Auswahl | Untereinander | Untereinander · Nebeneinander |
| `coords_format` | Koordinaten | Auswahl | X Y Z in einer Zeile | eine Zeile · drei Zeilen · ohne Y |
| `coords_decimals` | Nachkommastellen | Zahl | 0 | 0–2 |
| `nether_coords` | Nether-/Oberwelt-Koordinaten dazu | Schalter | aus | – |
| `fps_colored` | FPS einfärben | Schalter | aus | rot < 30, gelb < 60, sonst grün |
| `ping_colored` | Ping einfärben | Schalter | an | – |
| `direction_format` | Richtung | Auswahl | N / O / S / W | Buchstabe · Wort · mit Grad · mit Achse (+X) |
| `line_spacing` | Zeilenabstand | Zahl | 1 px | 0–6 |
| `memory`, `server`, `time` | Zeilen: Speicher, Server-Adresse, Uhrzeit | 3 Schalter | aus | – |

**Namensschilder**

| ID | Name | Art | Standard | Bereich |
|---|---|---|---|---|
| `health_style` | Leben anzeigen als | Auswahl | Zahl | Zahl · Herzen · Balken |
| `health_colored` | Leben einfärben | Schalter | an | grün → rot |
| `background_color` | Hintergrundfarbe | Farbe | Schwarz (Deckkraft aus `background`) | ARGB |
| `text_shadow` | Textschatten | Schalter | aus | – |
| `show_ping` | Ping zeigen | Schalter | aus | – |
| `show_distance` | Entfernung zeigen | Schalter | aus | – |
| `friend_color` | Freunde einfärben | Farbe | #55FF55 | ARGB |
| `through_walls` | Durch Wände | Schalter | an (wie heute) | – |
| `own_in_first_person` | Eigenes in F5 | Schalter | an | ergänzt `show_own` |

**Hitbox**

| ID | Name | Art | Standard | Bereich |
|---|---|---|---|---|
| `width` | Linienbreite | Zahl | 1,5 | 0,5–6 |
| `targets` | Zeigen für | Mehrfach (A8) | Spieler, Tiere, Monster | Spieler · Tiere · Monster · Items · Projektile · Sonstige |
| `fill` + `fill_opacity` | Füllung | Schalter + Zahl | aus · 15 % | 5–60 % |
| `hit_flash` | Bei Treffer aufblitzen | Schalter | aus | Farbe aus Hit Color |
| `range` | Reichweite | Zahl | 32 Blöcke | 8–64 |
| `own` | Eigene Hitbox | Schalter | aus | – |

**Zoom**

| ID | Name | Art | Standard | Bereich |
|---|---|---|---|---|
| `mode` | Taste | Auswahl | Halten | Halten · Umschalten |
| `animation_speed` | Tempo der Animation | Zahl | 150 ms | 50–500 |
| `max_strength` | Höchster Zoom mit Mausrad | Zahl | 20× | 4–50 |
| `reset_on_release` | Mausrad-Zoom zurücksetzen | Schalter | an | – |
| `hide_hands` | Hand ausblenden | Schalter | aus | – |
| `hide_hud` | HUD ausblenden | Schalter | aus | – |
| `sensitivity` | Maus langsamer | Zahl | 50 % | 10–100 % |

**Rüstung (Armor HUD)**

| ID | Name | Art | Standard | Bereich |
|---|---|---|---|---|
| `orientation` | Anordnung | Auswahl | Senkrecht | Senkrecht · Waagrecht |
| `durability` | Haltbarkeit als | Auswahl | Prozent | Prozent · Zahl · Zahl/Max · Balken · Aus (ersetzt die Anzeige von `percent`, ID bleibt) |
| `durability_colored` | Haltbarkeit einfärben | Schalter | an | – |
| `warn_below` | Warnen unter | Zahl | 10 % | 0–50 (0 = aus), Element blinkt |
| `off_hand` | Zweithand zeigen | Schalter | aus | – |
| `hide_empty` | Leere Plätze ausblenden | Schalter | an | – |
| `item_count` | Anzahl in der Hand (Blöcke, Pfeile) | Schalter | an | – |

**Tränke**

| ID | Name | Art | Standard | Bereich |
|---|---|---|---|---|
| `show_name` | Name zeigen | Schalter | an | aus = nur Symbol + Zeit |
| `time_colored` | Zeit einfärben | Schalter | an | gelb < 30 s, rot < 10 s |
| `blink_below` | Blinken unter | Zahl | 10 s | 0–30 |
| `roman` | Stufe römisch | Schalter | an | II statt 2 |
| `sort` | Sortieren | Auswahl | Restzeit | Restzeit · Name · gut/schlecht |
| `hide_infinite` | Dauerhafte ausblenden | Schalter | aus | – |
| `direction` | Wächst nach | Auswahl | Unten | Unten · Oben |

### 6.2 Mittlerer Nutzen

**Scoreboard**: `background_color` (Farbe, Schwarz 30 %), `title_color` (Farbe), `text_shadow`
(Schalter, aus), `corner_radius` (Zahl 0 · 0–6), `offset_y` (Zahl 0 · −100–100 px),
`max_lines` (Zahl 15 · 5–15), `hide_in_f3` (Schalter, an).

**Tab Tweaks** (heute ohne Optionen): `ping_number` (Schalter, an – das heutige Verhalten),
`ping_colored` (an), `show_heads` (an), `highlight_self` (Farbe, aus = transparent),
`highlight_friends` (Farbe #3055FF55), `max_rows` (Zahl 20 · 10–40), `hide_header_footer` (aus),
`background_opacity` (Zahl Vanilla · 0–100 %).

**Titel**: `title_opacity` (Zahl 100 % · 20–100), `subtitle_size` (0,6 · 0,2–1,5),
`title_shadow` (an), `actionbar_size` (1,0 · 0,5–1,5), `actionbar_background` (aus).

**CPS**: `format` (Auswahl: „7 | 5“ · „7 CPS“ · „L 7 R 5“), `click_color` (Farbe bei Klick, aus).
**Uhr**: `format` (Auswahl: 24 h · 12 h), `date` (Schalter, aus), `ingame_time` (Schalter, aus).
**Tempo**: `unit` (Auswahl: Blöcke/s · km/h), `decimals` (Zahl 1 · 0–2).
**Reichweite / Jump Reset / Combo**: `decimals` (Zahl 2 · 1–3), `color_good` + `color_bad` (Farben),
Combo zusätzlich `grow` (Schalter an: Zahl wächst mit der Combo), `min_combo` (Zahl 2 · 1–5).
**TPS**: `colored` (an), `show_mspt` (aus). **Tageszähler**: `format` („Tag 12“ · „12“).

**Item-Zähler**: `orientation` (Senkrecht/Waagrecht), weitere Schalter `arrows`, `xp_bottles`,
`potions` (aus), `warn_below` (Zahl 0 · 0–16, färbt rot), `count_position` (Auswahl: Daneben · Auf
dem Symbol).

**Schild-Status**: `style` (Auswahl: Text · Balken · Symbol), `color_ready` / `color_cooldown`
(Farben), `sound_ready` (Schalter, aus).

**Toggle Sprint**: `text_sprint` / `text_sneak` (Text, eigene Beschriftung), `toggle_sneak`
(Schalter, aus), `fly_boost` (Zahl 1,0 · 1–3, nur Kreativ).

**Hit Color**: `color` bekommt Effekte (4.1); neu `armor` (Schalter an: auch Rüstung färben),
`duration` (Zahl 10 Ticks · 2–20), `fade` (Schalter an: klingt aus).

**Lebensanzeige**: `style` (Auswahl: Herzen · Zahl · Balken; `hearts` bleibt als ID), `range`
(Zahl 32 · 8–64), `only_damaged` (aus), `players` (an), `scale` (1,0 · 0,5–2), `colored` (an).

**Pfeilspur**: `density` (Zahl 2 · 1–6 Partikel je Tick), `tridents` / `pearls` (Schalter, aus),
`particle_size` (0,5–2). **Partikel**: `multiplier_hits` (Zahl 1× · 0–5× – mehr Krit-Partikel),
`block_break_limit` (Zahl 100 % · 0–100).

**Free Look**: `smooth_return` (an), `zoom_out` (Zahl 0 · 0–4 Blöcke), `third_person` (Auswahl:
Hinten · Vorne). **FOV**: `sprint_effect` (Zahl 100 % · 0–100), `speed_effect` (100 % · 0–100),
`bow_effect` (100 % · 0–100) – ersetzt das grobe `static` in der Wirkung, ID bleibt (an = alle 0 %).

**Motion Blur**: `only_moving` (aus), `in_menus` (aus). **Fullbright**: `mode` (Auswahl: Gamma ·
Nachtsicht-Optik), `fade` (an). **Farbsättigung**: `contrast` (1,0 · 0,5–1,5), `brightness`
(1,0 · 0,5–1,5).

**Zeit**: `mode` (Auswahl: Fest · Echte Uhrzeit · Schneller Tag), `speed` (1× · 1–100×).
**Wetter**: `snow_everywhere` (aus), `intensity` (100 % · 10–100).

**TNT-Timer** (heute ohne Optionen): `color_start` / `color_end` (Farben Grün → Rot), `decimals`
(1 · 0–2), `scale` (1,0 · 0,5–2), `background` (an), `range` (32 · 8–64).

**Lichtlevel**: `show_numbers` (an), `style` (Auswahl: Zahl · Kreuz · Fläche), `only_spawnable`
(an), `threshold` (0 · 0–7). **Live-Tracker**: `color` (Farbe), `friends_only` (aus), `line` (aus).

**Item-Modell / Seiten-Schild / Niedriges Feuer**: `swing_speed` (Zahl 100 % · 50–200),
`rotation_x/y/z` (0 · −45–45°), `per_hand` (Schalter: Zweithand eigene Werte); Feuer zusätzlich
`opacity` (100 % · 10–100). **Alte Animationen**: `block_hit` (aus), `no_bob_items` (aus).

### 6.3 Geringer Nutzen (nur wenn Zeit bleibt)

- **Wasserzeichen / Logo**: `logo_size` (Zahl), `text` (eigener Text, 24 Zeichen), Regenbogen (4.1).
- **Auto-Reconnect**: `max_tries` (Zahl 0 = unbegrenzt · 0–20), `show_countdown` (an).
- **Auto-Text**: 10 statt 5 Plätze; `cooldown` (Zahl 1 s · 0,5–10). Neue IDs `key_6..10` – alte bleiben.
- **Streamer-Modus**: `hide_ip` (an), `hide_others` (aus: fremde Namen als „Spieler 1“), `hide_chat_names`.
- **Keine Fortschritte**: `toasts_tutorial` (an), `toasts_system` (aus).
- **Capes / Hüte / Buddy / Mini Me**: `scale` (Zahl 1,0 · 0,5–1,5), `physics` (Cape: Schwung 100 % · 0–200);
  Auswahl sonst weiter über den Kosmetik-Bildschirm.
- **Eigener Himmel**: `brightness` (100 % · 30–150), `rotation_speed` (0 · 0–10), `cloud_color` (Farbe).
- **Overlay / Klarer Hintergrund / Kein Nebel**: `ores_color` (Farbe), `blur_strength` (0–100 %),
  `fog_start` (Zahl 100 % · 10–100).

## 7. Alte Einstellungen dürfen nicht verloren gehen

Regeln für die Umsetzung (die Config lädt je Modul `settings[<id>]`, unbekannte IDs werden
ignoriert, fehlende behalten den Standard):

1. **Keine vorhandene ID umbenennen oder löschen**, keinen Typ einer vorhandenen ID ändern. Wo eine
   neue Auswahl einen alten Schalter ablöst (`percent`, `show_cps`, `hearts`, `static`): der alte
   Schalter bleibt als Einstellung bestehen und wird beim Laden einmal in die neue übersetzt
   (`Module.afterLoad()` – neuer Haken, läuft nach `fromJson`); danach `hide()`.
2. **Neue Standardwerte = heutiges Aussehen.** Einzige bewusste Ausnahme: `chat_tweaks.stack` ist
   standardmäßig an (ausdrücklicher Wunsch), wirkt aber nur, wenn das Modul an ist.
3. Bereiche nur **erweitern**, nie verengen (sonst klemmt `sanitize` gespeicherte Werte um).
4. `ColorSetting`: reiner String und `{color, chroma}` weiter lesen; `chroma: true` weiter schreiben.
5. Enums nur **hinten anfügen** (gespeichert wird der Name, das ist sicher; Reihenfolge ist nur für
   das Durchklicken wichtig).
6. `ConfigManager.VERSION` bleibt 1, solange Regel 1–5 halten. Profile (`SettingsProfiles`) und
   Import/Export nutzen dasselbe Format und laufen damit weiter.
7. Test dafür: eine echte Config von heute (2.0.6) als Testdatei ablegen und im Gametest laden –
   jede alte Einstellung muss danach denselben Wert haben; Fadenkreuz- und Block-Outline-Screenshot
   vor/nach dem Umbau vergleichen.

## 8. Reihenfolge der Umsetzung

| Phase | Inhalt | Neue Optionen |
|---|---|---|
| 1 | Menü-Grundlagen: A2 Abschnitte, A7 Auswahlliste, A9 Zahl-Eingabe, A10 Zurücksetzen, A5 Vorschau-Rahmen | 0 (nur Bedienung) |
| 2 | Farbe mit Effekt (4.1) + Farbwähler-Reiter | 4, wirken auf ~40 Farben |
| 3 | **Block Outline** (5.2) inkl. `WorldQuads` | 14 |
| 4 | **Chat** (5.3): zuerst Stapeln + Uhrzeit-Format, dann der Rest | 19 |
| 5 | **Fadenkreuz** (5.1): Formen/Farben → Vorlagen → Zeichen-Bildschirm → Teilen-Code | 18 |
| 6 | HUD-Basis (4.2, 4.3) + Vorgaben in „Oberfläche“ | 13 + 3 |
| 7 | 6.1 (Keystrokes, Info-HUD, Namensschilder, Hitbox, Zoom, Rüstung, Tränke) | ~59 |
| 8 | 6.2, danach 6.3 nach Lust | ~90 weitere, frei kürzbar |

Die Phasen 3–5 sind die festen Wünsche und hängen nur an Phase 1–2. Phase 7/8 lassen sich Modul
für Modul einzeln abliefern.

Pro Phase: Texte in `de_de.json` **und** `en_us.json` (`salami.module.<modul>.setting.<id>`, bei
Auswahlen zusätzlich `.<wert>`), Bau für alle sechs Versionen (1.21.10, 1.21.11, 26.1.2, 26.2,
26.3, 26.4), Gametest-Screenshots der Einstellungsfenster in mindestens zwei Looks (Klar und
Theke), auch bei Menügröße 150 %.

## 9. Offene Punkte und Risiken

- **NoRisk nicht nachprüfbar** (siehe Abschnitt 1). Wenn der Nutzer bestimmte NoRisk-Optionen
  vermisst: Screenshots der NoRisk-Menüs schicken lassen, dann gezielt ergänzen.
- **Zusammenspiel mit der Aufgabe „Menü schöner machen“**: Die neuen Arten (A1–A11) ändern
  dieselben Dateien (`ModSettingsScreen`, `ClickGuiScreen`, `ColorPicker`, `Skin`). Erst das
  Design festziehen oder beide Aufgaben nacheinander auf demselben Branch, nicht parallel.
- **Füllung im Block Outline** und **Hintergrund weichzeichnen** sind die einzigen Punkte mit
  neuem Render-Pfad je Version; `background_blur` fliegt raus, wenn es nicht auf allen sechs
  Versionen sauber geht.
- **Chat-Stapeln** greift in private Listen von `ChatComponent` ein; die Methodensignatur ist ab
  26.1 anders. Braucht Accessor-Mixin und Test auf jeder Version.
- **Server-Regeln**: `through_walls` (Block Outline, Namensschilder), Hitbox-Füllung und
  Treffer-Marker sind auf manchen PvP-Servern unerwünscht. Standard jeweils wie heute; im
  Beschreibungstext kurz darauf hinweisen.
- **Menge**: Mit Phase 8 komplett wären es rund 220 Optionen. Empfehlung: Phasen 1–7 (rund 130)
  bauen, dann den Nutzer spielen lassen und Phase 8 nach seinen Wünschen kürzen.
- **Neue HUD-Module** (Kompass, Server-Adresse, Speicher, Spielerzahl als eigene Elemente) sind
  nicht Teil dieses Plans.

## Quellen

- https://norisk.gg/ (nur allgemeine Angaben, keine Optionslisten)
- https://lunarclient.com/news/how-to-make-a-custom-crosshair-on-lunar-client
- https://www.lunarclient.com/news/patch-notes-23
- https://www.badlion.net/minecraft-blog/minecraft-keystrokes-mod
- https://modrinth.com/mod/axolotlclient
- https://modrinth.com/mod/anomatweaks
- https://www.curseforge.com/minecraft/mc-mods/block-outline-customizer
- https://www.curseforge.com/minecraft/mc-mods/block-highlightfx
- https://modrinth.com/mod/enhanced-qol
- https://modrinth.com/mod/paper-client

## Umsetzungsstand (12.12.2026)

Gebaut (alle sechs Versionen, Gametest `SalamiModMenuGameTest`):

- **4.1 Farbe mit Effekt**: `ColorSetting` mit Fest/Regenbogen/Verlauf/Pulsieren, Tempo, Sättigung, zweiter
  Farbe, `argbAt(versatz)`; Farbwähler mit Effekt-Knopf, Tempo-Regler und „2. Farbe“. Wirkt auf jede Farbe.
- **A2 Abschnitte**: `Setting.group(id)` + „Darstellung“ als aufklappbare Abschnitte (mit Anzahl im
  zugeklappten Zustand), auch in der Panel-Ansicht. Auf/Zu steht im `gui`-Teil der Config
  (`collapsed_sections`, `gui/SectionState`) und gilt über Neustarts.
- **A5 Vorschau**: `Module.hasPreview/renderPreview` im Einstellungsfenster oben für Fadenkreuz, HUD-Elemente
  und Block Outline; bei wenig Höhe (150 %) fällt sie weg, bevor die Liste zu kurz wird.
- **A7 Auswahlliste** (`gui/ModeDropdown`): Modi ab 4 Werten klappen eine Liste auf (Rechtsklick und ←/→
  schalten weiter). **A4 Galerie**: `ModeSetting.gallery(…)` zeigt die Werte als Kacheln mit Bild, genutzt für
  `crosshair.preset`.
- **A9** Zahl tippen (Klick auf die Zahl), **A10** Zurücksetzen-Pfeil je Einstellung + „Alles zurücksetzen“
  (auch in der Panel-Ansicht), **A11** Suche (Strg+F). Neu: `menu_animations` (Oberfläche).
- **Panel-Ansicht**: Abschnitte, Zurücksetzen-Pfeile und je Modul „Alle Einstellungen …“, das das
  Einstellungsfenster (Vorschau, Suche, Zahl-Eingabe, Editoren) öffnet. Suche/Vorschau selbst nur dort.
- **A3/A4 Fadenkreuz**: `PixelGrid`, `PixelGridSetting`, `PixelGridListSetting`, `CrosshairEditorScreen`
  (Raster 15/21/31, Malen/Radieren/Farbe aufnehmen, Spiegeln, Vorlage laden, Leeren, Rückgängig/Wiederholen,
  Teilen-Code kopieren/einfügen, 24 Speicherplätze; die Kacheln werden kleiner, bis alle 24 hineinpassen).
- **5.1** `source`, neue Formen (T, X, Quadrat), 13 Vorlagen, `pixel_scale`, `center_dot_size`,
  `outline_color`, `outline_width`, `dynamic_color` + `color_entity`; `thickness` bis 6.
- **5.2** komplett bis auf `entities`: `outline`, `gradient_along_edges`, `fill`/`fill_color`/`fill_opacity`/
  `fill_mode`, `pulse*`, `through_walls` (nur Linien), `full_cube`, `expand`, `break_progress`; `width` 0,5–10;
  neuer Render-Pfad `render/WorldQuads`.
- **5.3** Stapeln (`stack*`), `timestamp_format`/`_color`, `keep_on_disconnect`, `mention_highlight`/`_sound`,
  `highlight_words`/`_color`, `hide_words` (Wortlisten im Menü als Zeile mit Kommas bearbeitbar).
- **4.2 teilweise**: `border`, `border_color`, `border_width`, `padding`, `hide_in_f3`, `hide_in_chat`.
- `NumberSetting.unit()`, `Module.afterLoad()` (Haken für Migrationen, noch ungenutzt).

Offen: A6, A8 (Chips), 8 Farb-Speicherplätze (4.1), 4.2 `opacity`/`background_blur`/`anchor` und
Vorgaben in „Oberfläche“, 4.3 ganz, 5.1 `color_mode` (Vanilla-Mischung), `color_friend`, `hit_marker`,
`attack_indicator`, `hide_third_person`, `hide_in_gui`, `bow_spread`, Werkzeuge Füllen/Linie/Verschieben/
Drehen im Zeichen-Bildschirm, 5.2 `entities` und Füllung durch Wände, 5.3 `background_opacity`,
`text_shadow`, `animate`, `fade_time`, `offset_y`, `copy_on_click`, `anti_spam_own`, Phasen 7 und 8.
