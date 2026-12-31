# Looks der Salami-Menüs im Spiel

Standard ist **Anschnitt** (`gui/skin/anschnitt`). `Skins.current()` lädt per Klassenname aus `Skins.CLASSES`
(neue Looks dort eintragen). Den Look aus `-Dsalami.look` (Launcher) liest die Mod nicht mehr – der Launcher
hat nur noch „Anschnitt“.

Unter Configs → „Design des Menüs“ wählt der Spieler einen anderen Look (`gui/LookChoiceScreen`, Karten mit
dem echten Startmenü jedes Looks als Vorschau). Die Wahl steht als `"look"` im `gui`-Teil der Config
(`gui/LookChoice`). Wer vor „Anschnitt“ schon gewählt hatte, wird einmal auf den neuen Standard umgestellt
(`look_generation`). Gametests: `-PsalamiLook=<id>` (`-Dsalami.testlook`), `-PsalamiLookChoice=ask` zeigt die
Auswahl beim ersten Öffnen.

| Look | Paket | Stand |
|---|---|---|
| Anschnitt | `gui/skin/anschnitt` | Standard |
| Klar, Regal, Panorama, Klassik | `gui/skin/clean` + je ein Paket mit der Skin-Klasse | wählbar |
| Feinkost-Theke, Pixel-Werkbank, Salumeria | `gui/skin/theke`, `werkbank`, `salumeria` | alt, nicht mehr wählbar (nur `-PsalamiLook`) |

## Größe: kompakt, das Spiel bleibt sichtbar

Die Größe ist keine Look-Frage. Alle Menüs rechnen in UI-Pixeln = Minecrafts GUI-Pixel × Menügröße (Modul
„Oberfläche“, Lupen in der Panel-Ansicht, Strg + Mausrad) und strecken sich **nicht** mit dem Fenster:

- Startmenü und Mod-Liste bekommen von ihrem Bildschirm eine feste Fläche `SalamiWindow.COMPACT_W × COMPACT_H`
  (364 × 228) mittig (`SalamiWindow.canvas`); der View rechnet nur darin (0,0 … w,h). Passt sie nicht ins
  Fenster, wird sie als Ganzes verkleinert. Looks ohne eigenes Fenster (`Skin.ownWindow() == false`, die alten)
  bekommen ihren `backdrop` als Grund in diese Fläche.
- Ausnahme, von Leo so gewünscht: Cosmetics und das Emote-Menü (alle Looks) und das Startmenü von „Anschnitt“ sind das breite Fenster mit der
  drehbaren Figur, `gui/figure/FigureStage` (540 × 307, sonst dieselben Regeln). `MenuFigure` = was die Figur trägt oder
  anprobiert (feste Entity-ID, die Module und Layer erkennen), `FigureIcons` = die Bilder auf den Kacheln, aus Skin und Modell
  gerechnet. Es kann nur eine echte 3D-Figur pro Bild geben (Minecraft hat dafür eine Textur); sie nimmt rohe
  GUI-Koordinaten und ignoriert `g.pose()`. Bilder: `-PsalamiTests=Wardrobe`, Verhalten: `-PsalamiTests=Outfits`.
- Die Bausteine der Garderobe liegen in `gui/wardrobe` (`Kit` = Farben, Text, Knöpfe; `CardGrid` = rollendes Raster mit
  Regalen; `EntryCard`, `CardMenu`, `PlaceRow`, `Notes` = Meldungen mit „Zurück“; `OutfitBar`, `QuickSlots` = Bühne). Texte
  dort immer mit Höchstbreite zeichnen. Karten zeigen nie eine 3D-Figur, sondern ein `figure/Picture`: im Hintergrund
  gerechnet und behalten. Ragt ein neues Emote aus seinem Bild oder ist es zu klein, bekommt es einen Eintrag in
  `figure/EmoteShot` (Zeitpunkt, Blickwinkel).
- Unterseiten: `SalamiWindow.frame` ist nie größer als diese Fläche (`frameUpTo` für Ausnahmen: Minispiele im Spiel).
- Hintergrund: in der Welt keine Unschärfe und keine Abdunklung von Minecraft (`SalamiWindow.seeThrough()`),
  nur ein leichter Schleier (`SalamiWindow.backdrop`); ohne Welt das Panorama mit etwas dichterem Schleier.
  `Skin.backdrop` zeichnet nur noch die Vorschau der Design-Auswahl und den Grund der alten Looks.
- Bilder in echten Größen (1920 × 1080 bei GUI 3 und 2, 854 × 480): `-PsalamiTests=MenuShots` unter
  `xvfb-run -s "-screen 0 1920x1080x24"` → `menue-<größe>-<n>-….png`.

## Anschnitt

Passend zu Launcher und App („Anschnitt 2“), aber leiser: das Menü ist klein und durchscheinend. Warmes Fast-Schwarz,
Fett-Creme als Schrift, **Creme gefüllt nur für die eine Hauptaktion**, Salami-Rot nur als Zeichen (an, gewählt, Zähler).
Kein Gold, kein Verlauf, kein rotes Band, keine schrägen Ecken.

- `Schnitt.java`: Farben und Formen. Nur der Fenstergrund (`PELLE`, etwa 85 %, rötlich gegen das Himmelsblau) lässt die Welt
  durch; Kacheln, Karten und Knöpfe (`S1`–`S4`) sind fast deckend, damit der Horizont nicht durch Beschriftungen läuft.
  `PELLE` nicht dünner oder neutraler machen, ohne es vor Himmel, Wiese und weißem Grund anzusehen. `toggle` = der Schalter, `slice` = die Scheibe (Bild `textures/gui/mods/menu_slice.png`).
- `Archivo.java`: Hausschrift in drei Schnitten (`WIDE` Titel, `BOLD` Namen und Knöpfe, `TEXT` übrige Texte der eigenen
  Aufbauten). Jede Größe liegt in **Bildschirmpixeln** vor (`font/archivo/<schnitt>_<px>.json`) und wird 1:1 gezeichnet –
  nie selbst skalieren, sonst wird sie ausgefranst. Größenlisten stehen in `Archivo.java` und
  `mod/tools/skin-textures/archivo.py` und müssen übereinstimmen. Zeichen außerhalb von Latin-1 (z. B. „ł“): der ganze Text
  erscheint in Minecrafts Schrift. Lizenz: `font/archivo-OFL.txt`.
- `AnschnittSkin.java`: Bausteine. Kopfzeile ohne Band, nur eine feine Linie; Fokus im Feld = Creme. `titleLeft`: „Zurück“ ist
  ein Pfeil, der Titel steht links daneben (`SalamiWindow.drawBack`/`drawLeftTitle`). `lineIcons`: alle `Icons.*` werden an
  derselben Stelle als Linien-Symbol gezeichnet.
- `AnschnittMenuView.java`: rechts neben der Figur zwei große Kacheln (Mods creme mit neun Mod-Symbolen, Cosmetics rot),
  sechs kleine und sechs Schnellschalter; beim Tippen die Treffer der Suche (Menüs creme, Mods mit Schalter).
- `AnschnittModsView.java`: Kopfzeile, Kategorien, Kacheln (Symbol, kleiner Schalter, Name); Stern und Zahnrad stehen beim
  Hover zwischen Symbol und Schalter. Klick schaltet, Zahnrad/Rechtsklick → Einstellungen, Beschreibung im Tooltip.
- Symbole (`menu_*`): Lucide, erzeugt von `scripts/render_mod_icons.py`; `tab_*`, Herz, Drehen, Mods, Musik und die Scheibe von
  `mod/tools/skin-textures/garderobe.py`.
- Bewegung: Fenster gleitet beim Öffnen herein, Hover blendet weich (`gui/Anim`).
- Lesbarkeit prüfen: `-PsalamiTests=MenuShots` macht auch Bilder vor weißer Wand und bei Nacht
  (`menue-hell-…`, `menue-dunkel-…`).

## Der Vertrag

`Skin` hat nur Bausteine; Bildschirme halten Logik und Eingabe und zeichnen **nur** über diese
Bausteine und `skin.ink(fläche)`. Keine festen Farben in den Bildschirmen (Ausnahme: Inhalte wie
Cape-Vorschauen, Farbwähler-Felder, Spielgrafik der Minispiele, Online-Grün in Freunde, das
Zeichenfeld des Fadenkreuz-Editors: bleibt in jedem Look neutral dunkel, damit weiße und helle
Fadenkreuze sichtbar sind; nur Hilfslinien und Radierer nehmen `ink.accent()`).

- **Hintergrund:** siehe „Größe“ oben – `backdrop(g, w, h)` ist nur noch der Grund der alten Looks in der
  kompakten Fläche und die Vorschau der Design-Auswahl; `backdropTop()` wird von den Bildschirmen nicht mehr
  benutzt. `windowHeader` (freiwillig): eigenes Kopfband der Fenster. **Ohne** Hintergrund: HUD-Editor.
- **Flächen:** `surface(kind, …)` + `ink(kind)` für `WINDOW` (Hauptfenster), `SIDE` (Seitenleiste,
  Panel-Kopf), `CARD` (Kasten im Fenster, Notizzettel), `POPUP` (Farbwähler, Leisten, Overlays),
  `INPUT`. `Ink` = text, dim, accent, onAccent, line, warning.
- **Bedienelemente:** `button` (PRIMARY = die eine Hauptaktion, SELECTED = gewählt/eingeschaltet, SECONDARY, DANGER, GHOST – GHOST nur auf hellen Flächen),
  `iconButton` + `buttonInk` (Symbol zeichnet der Bildschirm), `toggle` (+ `toggleSize`), `checkbox`,
  `tab` (waagrecht auf WINDOW, senkrecht auf SIDE; `count` darf null sein), `row` (≤ 24 px Zeile,
  > 24 px Karte), `input`, `slider`, `scrollbar` (thumbY relativ zur Spur), `badge` (x = rechte Kante),
  `tag` (+ `tagWidth`/`tagHeight`: Schild für Tasten-Hinweise, lesbar auf jeder Fläche), `divider`.
- **Schrift:** `heading(…, scale)` / `headingWidth`. Fließtext in den Bildschirmen immer über `TextFit` (`draw`, `line`, Breite mit
  `lineWidth` statt `font.width`): das nimmt die Schrift des Looks (`Skin.ownText`, nur Anschnitt), sonst die Pixelschrift. HUD
  und Tooltips bleiben Pixelschrift; `TextFit.plain` schaltet das kurzzeitig ab (Anruf-Anzeige, Design-Vorschau).
- **Eigene Aufbauten:** `menuView()` (Startmenü) und `modsView()` (Mod-Liste). Model-Records rein,
  `render` und `hit` rechnen mit **derselben** Layout-Methode. `ModsView.Tab.count()` (Extras ohne „an“),
  `ModsView.Tool.kind()` (Symbol), `tooltip`, `scrollArea`, `contentHeight`.
- **HUD unter Leisten:** `SalamiWindow.covers` – HUD-Elemente, die unter einem Salami-Fenster, der Einstellungsleiste
  oder der Knopfleiste der Panel-Ansicht liegen (Wasserzeichen), werden solange nicht gezeichnet; unter den Fenstern in
  der Mitte auch das Fadenkreuz nicht (`compactOpen`, `GuiMixin`).
- **Freiwillige Extras** (Default-Methoden bzw. zusätzliche Record-Felder mit altem Konstruktor – ein
  Look, der sie nicht nutzt, bleibt unverändert):
  - `MenuView.Model.quick()` – Schnellschalter (`MenuView.Quick`: Modul-ID, Name, Beschreibung, an,
    kurze Taste, hat Einstellungen). `SalamiMenuScreen` füllt sie (Zoom, Free Look, Fullbright …).
    `hitQuick` → Index: Linksklick schaltet, Rechtsklick öffnet die Einstellungen.
  - `MenuView.hitClose` – eigener Schließen-Knopf (Werkbank: „Fertig“).
  - `MenuView.tooltip` – Minecraft-Tooltip wie bei `ModsView.tooltip`.
  - `ModsView.Tab.id()` („all“, Kategorie-ID, „extras“) und `ModsView.Item.id()` (Modul-ID bzw.
    „extra:&lt;Mod-ID&gt;“) – für Symbole (Werkbank: Items in Reitern und Slots).
- `TextFit.draw`/`drawCentered` gibt es auch mit Schriftschatten (`shadow`).

Gemeinsame Helfer (für alle Looks):

- `Icons` – Pixel-Symbole (12er für Menü-Einträge, 7er: Zahnrad, Stift, ⏎, Haken, Kreuz, Lupe …).
- `TextFit` – nie mitten im Wort abschneiden: `draw` (verkleinern bis 0,75, dann „…“), `wrap`
  (Umbruch auch nach Bindestrich: „Panel-“/„Ansicht“), `wrapBlock` (Beschreibung ganz zeigen, notfalls
  kleiner, sonst nach dem letzten ganzen Satz + `cut()` → Tooltip).
- `gui/SalamiWindow` – Hintergrund in UI-Koordinaten, Fenster mittig unter `backdropTop()`, Kopfzeile
  (Zurück GHOST, Titel `heading`, Linie in `ink.text`), `hint` (Tasten-Hinweis unten als `tag`,
  bricht an „·“ in mehrere Schilder um).

Kleine Flächen (Menügröße 150 % im Modul „Oberfläche“ ⇒ nur ~285 × 160 UI-Pixel): die Views müssen
selbst schrumpfen. Theke: Startmenü erst knappe Fassung, dann alles verkleinert; Mod-Liste erst
engere Kategorien, dann ohne „Sorte:“, dann ohne Werkzeuge, flacherer Notizzettel; Panel-Ansicht
setzt die rechte Knopfgruppe in eine zweite Reihe.

## Welcher Bildschirm nutzt was

| Bildschirm | Bausteine |
|---|---|
| `SalamiMenuScreen` | backdrop, `menuView()` |
| `ModsScreen` | backdrop, `modsView()` |
| `ModSettingsScreen` | SalamiWindow, toggle (Modul + Bool), row (Hover, `selected` = gerade bearbeitet), slider, button (Modus, Aktion, „Alles zurücksetzen“ GHOST → DANGER zum Bestätigen), input (Suche, Taste, Text, Wortliste, getippte Zahl), heading + divider (aufklappbare Abschnitte: „Darstellung“ und `Setting.group`), surface CARD + tag (Live-Vorschau `Module.renderPreview`), scrollbar (ziehbar), ColorPicker; Marke „geändert“ und Zurücksetzen-Pfeil (`Icons.reset`) in `ink.accent`/`ink.dim`, Tastatur-Fokus als `GuiDraw.roundedOutline` in `ink.accent` |
| `ConfigsScreen` | SalamiWindow, row (Karten), Text in `ink(CARD)` |
| `CosmeticsScreen` | eigenes breites Fenster (`FigureStage`, `gui/wardrobe`), in allen Looks gleich |
| `FriendsScreen` | SalamiWindow, input, iconButton (+, ✔, ✖), row (Freunde, Anfragen), badge, heading, button (Senden, Entfernen DANGER, Einschalten), surface CARD (fremde Nachrichten), divider |
| `ClickGuiScreen` (Panel-Ansicht) | backdrop, button/iconButton (Leiste oben, unter `backdropTop()`; Tests lesen `ClickGuiScreen.barTop()`/`panelTop()`), surface SIDE (Panel-Kopf) + WINDOW (Panel), row, toggle, checkbox, slider, input (Taste), scrollbar, `SalamiWindow.hint`, ColorPicker |
| `HudEditorScreen` | kein backdrop; surface POPUP (Leiste, Liste, Hinweis), button, row, toggle, tag (Name + Größe) |
| `MinigamesScreen` | backdrop, eigenes Fenster (WINDOW, Kopfzeile wie SalamiWindow), row (Spielkarten), surface SIDE + tab senkrecht (Bestenliste), CARD (Tabelle, Infospalte), POPUP + button (Pause/Ergebnis); Spielgrafik bleibt |
| `EmoteWheelScreen` | wie `CosmeticsScreen`: alle Emotes auf einer Seite |
| `ColorPicker` | surface POPUP, input (Hex), Effekt-Kacheln (laufender Streifen des Effekts = Inhalt, Rahmen in `ink.accent`/`line`), button („2. Farbe“ PRIMARY wenn aktiv, Zurücksetzen mit `Icons.reset`), slider (Tempo, DISABLED ohne Effekt); `tooltip()` für den Bildschirm |
| `CrosshairEditorScreen` | SalamiWindow, heading (Abschnitte Werkzeug/Spiegeln/Raster/Farbe/Bild/Vorschau/Gespeichert), button (gewähltes Werkzeug, Spiegeln, Raster SELECTED, Speichern PRIMARY), tag (Statusmeldung), surface CARD (Speicherplätze), `SalamiWindow.hint`; Raster, Farbfelder und Vorschau sind Inhalt (feste Farben) |

## Bewegung

Übergänge über `gui/Anim` (170 ms, wie im Launcher 150–200 ms): Einblenden der Fenster, Auf-/Zuklappen der
Abschnitte, weiches Scrollen, Hover. Abschaltbar im Modul „Oberfläche“ („Animationen in den Menüs“) –
dann springt alles sofort. Neue Bewegung nur darüber, nichts Längeres und keine Dauerschleifen außer bei
Farbeffekten.

## Texturen

GUI-Sprites unter `src/main/resources/assets/salami/textures/gui/sprites/<look>/` – sie landen
automatisch im GUI-Atlas, Aufruf über `g.blitSprite(GuiDraw.TEXTURED,
Identifier.fromNamespaceAndPath("salami", "<look>/<name>"), x, y, w, h, farbe)`. Doppelte Auflösung
(1 UI-Pixel = 2 Bildpixel). Kacheln/Neun-Teilung per `.png.mcmeta`
(`{"gui":{"scaling":{"type":"tile","width":20,"height":16}}}`). Die Theke-Bilder (Markise, Holz,
Kreide, Papier, Stempel, Regler-Griff) erzeugt `mod/tools/skin-textures/theke.py`
(`python -I theke.py <ausgabeordner>`, braucht Pillow).

## Die Salumeria

- `Salumeria.java`: Farben (Etikett #1a1110, Creme #f3e7d6, Salami-Rot #b23a3a, Schrift-Rot #da6a5e) und
  Helfer in **Bildschirmpixeln** (Haarlinie, doppelte Linie, Raute, Punktlinie – bei jeder GUI-Größe fein
  und scharf), römische Ziffern, italienische Zahlwörter („dieci di sessantanove“).
- `Serif.java`: Cormorant Garamond als TTF-Schrift. Minecraft zeichnet TTF-Glyphen ohne Glättung; scharf
  sind sie nur, wenn „oversample“ den Bildschirmpixeln pro gezeichnetem Pixel entspricht. Deshalb gibt
  es jeden Schnitt (`roman`, `italic`, `caps` = kleinere Antiqua für Kapitälchen) in mehreren
  Auflösungen (`assets/salami/font/salumeria/<schnitt>_<oversample×10>.json`), und `Serif` wählt beim
  Zeichnen die passende. Schriftarten als `Serif.Type` (Schnitt, Größe, Kapitälchen); Grundlinie wie bei
  der Pixelschrift 7 unter der Oberkante; `Serif.fit` passt ein wie `TextFit` (Kapitälchen → normal →
  kleiner → „…“). Fließtext der Bildschirme bleibt in der Pixelschrift.
- Die Schriftdateien sind feste Medium-Schnitte (500) der variablen Launcher-Schriften (Light wäre zu
  dünn): `mod/tools/skin-textures/salumeria.py <assets/salami>` rechnet sie aus
  `launcher/public/fonts/` (ohne fontTools), schreibt die Definitionen und das Logo-Sprite. Lizenz:
  `font/cormorant-garamond-OFL.txt`.
- `SalumeriaSkin`: WINDOW/POPUP = Etikett mit doppelter Haarlinie, SIDE = tieferes Feld, Schalter = Raute
  (rot gefüllt = an, Umriss = aus), Knöpfe in Kapitälchen (ohne Buchstaben in der Pixelschrift),
  Reiter = Kapitälchen mit roter Unterstreichung, Überschriften in der Antiqua.
- `SalumeriaMenuView`: Etikett mit Logo, „Salami“, kursivem Stand, Einträgen als Gänge (Ziffer,
  Kapitälchen, Punktlinie, kursive Angabe); knapp ohne Logo, dann enger, zuletzt verkleinert.
- `SalumeriaModsView`: „Carta“ mit Register links (Ziffern, Zähler, rot unterstrichen, Werkzeuge) und
  Einträgen rechts in 1–3 Spalten; unter dem Namen so viele **ganze Sätze** der Beschreibung, wie in
  zwei Zeilen passen (ein langer erster Satz bis vier), Reihen so hoch wie ihr längster Eintrag; der
  ganze Text im Tooltip, wenn nicht alles steht.
- Look-eigene Texte: `salami.salumeria.*`.

## Screenshots pro Look

Aus `mod/`:

```
.\gradlew.bat ":26.3:runClientGameTest" "-PsalamiTests=Client,Mods,Customize,Cosmetics" "-PsalamiLook=theke"
```

Bilder in `mod/versions/26.3/build/run/clientGameTest/screenshots` (werden bei jedem Lauf gelöscht –
vorher wegkopieren). Die wichtigsten: `salami-02-menu`, `salami-07d-menu-german`, `salami-20-mods-menu`,
`salami-07-mods-german`, `salami-22-mod-settings`, `salami-02-clickgui-salami`, `salami-04b-friends`,
`salami-04c-cosmetics`, `salami-05b-configs`, `salami-61-color-picker`, `salami-69-hud-editor-elements`,
`salami-84-emote-wheel`, `salami-92-cosmetics-buddies`; große Menüs (150 %): `salami-07e-menu-large`,
`salami-07f-mods-large`, `salami-07g-panels-large`. Minispiele: `-PsalamiTests=Minigames`
(`salami-minigames-01-menu`, `-02-leaderboard`, `-21-pause`). Vorher alle Versionen bauen:

```
.\gradlew.bat ":1.21.10:compileGametestJava" ":1.21.11:compileGametestJava" ":26.1.2:compileGametestJava" ":26.2:compileGametestJava" ":26.3:compileGametestJava"
```

Neue Zeichenaufrufe nur über `GuiGraphics`-Methoden, die es in allen Versionen gibt (`fill`,
`fillGradient`, `blitSprite`, `blit`, `enableScissor`, `pose()`); Text immer über `render/GuiDraw`.
Muss etwas versionsabhängig sein: Stonecutter-Kommentare wie in `GuiDraw`.

## Die cleanen Looks (Klar, Regal, Panorama, Klassik)

Ein gemeinsamer Baukasten in `gui/skin/clean`, jeder Look ist nur eine `Palette`:

- `Palette`: Farben (Schleier, Fenster, Seite, Karte, Schrift, Linie, Akzent, zweite Akzentfarbe für den
  Verlauf), Radien, Reiterstil (`FILL` Klar, `PILL` Regal, `UNDERLINE` Panorama/Klassik) und Aufbau des
  Startmenüs (`GRID` Klar, `LIST` Regal, `HERO` Panorama/Klassik).
- `CleanSkin`: alle Bausteine – flache Flächen mit runden Ecken (`GuiDraw.rounded`), feine neutrale Ränder
  (der frühere Goldschimmer ist weg: er gab über den dunklen Flächen einen gelblichen Stich),
  Schalter als Pille (17 × 9), Überschriften fett; Akzent bei Klassik als Verlauf.
- `CleanMenuView`: drei Aufbauten in einer natürlichen Größe, die bei kleinen Fenstern als Ganzes
  verkleinert wird (Klicks rechnen zurück); Schnellschalter als Chips darunter.
- `CleanModsView`: Fenster mit Seitenleiste (Titel, Kategorien, Werkzeuge unten), rechts Suche, „Esc“
  und Karten in 1–3 Spalten; die ganze Beschreibung im Tooltip.
- Texte: `salami.clean.*`, `salami.lookchoice.*`, `salami.look.<id>`/`.tagline`.

## Die Theke als Vorbild

- `Theke.java`: Farben (Papier #f4ead9/#fffaf1, Pfeffer #2b1d1a, Tinte #7a5a4a, Salami-Rot #b23a3a,
  Kreide #23302b, Holz #5a3a28) und Zeichenhelfer (Papier, Tafel im Holzrahmen, Schnur, Schiene,
  Markise, gepunktete Linien, Preisschild, fette Überschrift).
- `ThekeSkin.java`: alle Bausteine. WINDOW = Metzgerpapier, SIDE = Kreidetafel im Holzrahmen,
  Schalter = runder Stempel (an: rot mit Haken, aus: gestrichelter Kreis – nichts durchgestrichen).
- `ThekeMenuView.java`: Markise → Kreideschild „Salami“ → Papierkarte Mods mit Stempel und
  „Öffnen ⏎“ → zwei Schienen mit je drei Tafeln → Holztheke mit Preisschild. Knappe Fassung, wenn
  die Höhe nicht reicht.
- `ThekeModsView.java`: Tafel „Sorte:“ links (Kategorien, Werkzeuge), Papier „Zutatenliste · …“
  rechts mit Suchzettel, „Esc“, Einträgen in 1–3 Spalten (Stempel, Name, Punktlinie, Zahnrad) und
  Notizzettel mit der vollen Beschreibung des Eintrags unter der Maus.
- Look-eigene Texte: `salami.theke.*` in beiden Sprachdateien (ein anderer Look bekommt
  `salami.werkbank.*` bzw. `salami.salumeria.*`).

## Die Pixel-Werkbank

Minecrafts Inventar, als hätte Mojang die Salami-Menüs gebaut. Keine eigenen Texturen: die Werkbank
zeichnet Minecrafts GUI-Sprites (folgt so jedem Ressourcenpaket) und sonst die Vanilla-Farben.

- `Werkbank.java`: Inventarfarben (#C6C6C6, Licht #FFFFFF, Schatten #555555, Slot #8B8B8B/#373737,
  Titel #404040) und Helfer: `panel` (Kante samt runden Ecken wie `container/inventory.png`), `inset`
  (Slot), `raised`, `groove`, `stone` (`widget/button*`, eingefärbt: grün = an/Hauptaktion, rot =
  Löschen), `tooltipBox` (`tooltip/background` + `frame`), Reiter `container/creative_inventory/tab_top_*`
  (26 × 32, ragen 4 Pixel ins Panel; 1 = bündig links, 7 = bündig rechts), `slotHoverBack/Front`.
- `WerkbankItems.java`: Item je Menüeintrag, Kategorie und Modul (gefärbte Items wie Wolle/Farbstoff/
  Banner meiden – ab 26.2 sind das Farbsammlungen).
- `WerkbankSkin.java`: WINDOW/POPUP = Inventar-Panel, SIDE = Steinfläche (Panel-Köpfe), CARD = Rille,
  INPUT = schwarzes Textfeld. Schalter = Stein-Schieber auf einer Slot-Schiene (an: grün), Checkbox wie
  `widget/checkbox`, Regler `widget/slider*`, Schild = Tooltip-Kasten, Überschriften ohne Fett und nur
  in ganzen Größen.
- `WerkbankMenuView.java`: Panel „Salami“ mit Stand, Logo im schwarzen Vorschaukasten (wie die
  Spielerfigur), 3 × 2 große Slots (Buch, Kompass, Truhe, Kopf, Lederrüstung, Kuchen), Hotbar mit den
  Schnellschaltern, darunter „Panel-Ansicht“ und „Fertig“. Passt es nicht, wird alles verkleinert.
- `WerkbankModsView.java`: Kreativinventar – Reiter mit Items (Kategorien links, Werkzeuge rechts,
  entfallen, wenn sie nicht nebeneinander passen), Titel „Optik · 4 von 34 an“, Suchfeld, Einträge in
  1–3 Spalten (Slot, Name, „An“/„Aus“), Kreativ-Rollbalken; Beschreibung im Tooltip.

Screenshots: `-PsalamiLook=werkbank`.
