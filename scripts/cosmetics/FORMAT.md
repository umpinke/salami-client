# Texturen und Gürtel-Cosmetics – verbindliches Format

Erweitert das Würfel-Format aus `server/capes/hats.mjs`. Gilt gleich für Server, Mod und Launcher;
`scripts/cosmetics/baker.py` ist die Referenz-Umsetzung (bei Zweifeln dort nachsehen).

## 1. Texturen (Hüte, Buddys, Gürtel, Flügel – nicht Emotes)

Am Eintrag (neben `parts`):

    "textures": {
      "lack": {
        "palette": { "a": "#7a1420", "b": "#96202c" },   1–24 Zeichen (ein druckbares ASCII-Zeichen, nicht "." und nicht Leerzeichen)
        "rows": ["aab", "aba"],                          1–32 Zeilen, alle gleich lang, 1–32 Zeichen; "." = durchsichtig
        "texel": 0.5,                                    optional: Kantenlänge eines Bildpunkts in Spieler-Pixeln (0.25–8, Standard 1)
        "fit": true                                      optional: Bild einmal genau auf die Fläche gezogen (texel zählt dann nicht)
      }
    }

Höchstens 16 Texturen, Name `[a-z0-9_]{1,24}`. An einem Teil mit `boxes`:

    "texture": "lack"                                    alle sechs Flächen
    "texture": { "all": "lack", "front": "gesicht" }     je Fläche; Schlüssel all, front, back, left, right, top, bottom

Flächen ohne Textur haben die Farbe `color` (bleibt Pflicht und soll der mittlere Farbton sein: ältere
Spiele kennen `texture` nicht und zeigen nur `color`; ebenso das Spiel aus der Ferne). Ein unbekannter
Texturname ist ein Fehler des Eintrags.

Seiten aus Sicht des Spielers im Modellraum (x+ = links vom Spieler, y+ = unten, z− = vorn). Zeile 0 ist
oben, Spalte 0 links, von außen betrachtet:

| Fläche | Ebene | Spalten laufen | Zeilen laufen | Ursprung (Spalte 0, Zeile 0) |
|---|---|---|---|---|
| front  | z0 | +x | +y | (x0, y0, z0) |
| back   | z1 | −x | +y | (x1, y0, z1) |
| left   | x1 | +z | +y | (x1, y0, z0) |
| right  | x0 | −z | +y | (x0, y0, z1) |
| top    | y0 | +x | −z | (x0, y0, z1) |
| bottom | y1 | +x | +z | (x0, y1, z0) |

Ohne `fit` wird ab dem Ursprung gekachelt: Spalten = ceil(Breite/texel − 0.001), die letzte ist schmaler, wenn
es nicht aufgeht; Zeichen = rows[zeile % h][spalte % w]. Mit `fit`: w Spalten, h Zeilen, gleich breit.
Alle texturierten Flächen eines Modells zusammen höchstens **6000** Bildpunkte (Spalten × Zeilen, vor dem
Zusammenfassen), sonst ist der Eintrag ungültig.

Gezeichnet wird ohne Bild-Textur: jede Zelle ist eine farbige Fläche. Benachbarte **ganze** Spalten und Zeilen mit
gleichem Inhalt werden zusammengefasst (Raster bleibt durchgehend – keine T-Stöße, sonst blitzen Ritzen).

## 2. Gürtel (`belts.json`, `{"belts":[…]}`)

Eigene Art Cosmetic mit eigenem Platz: mit Hut und Buddy zugleich tragbar. Eintrag wie ein Hut
(`id`, `names`, `scale`, `glow`, `textures`, `parts`), aber ohne `anchor`, `bob`, `sway`. Fest am Oberkörper:
Nullpunkt mitten im Hals, der Körper reicht von x −4 bis 4, y 0 (Schultern) bis 12 (Hüfte), z −2 bis 2.
Beine darunter bis y 24. Er folgt dem Körperteil `body` (Schleichen, Drehen).

Ein Teil der **obersten** Ebene darf schwingen: `"swing": [x, y, z]` (Grad, je 0–45, höchstens 4 solche Teile).
Es dreht sich um seinen Drehpunkt `at` zusätzlich zu seinem `rot` (Reihenfolge: at, rot, dann Schwingen im
gedrehten Teil, ZYX wie `rot`), Winkel je Achse:

    amplitude · (0.35 · sin(ticks · 0.07) + 0.65 · gehen · sin(ticks · 0.35))

`gehen` = Laufbewegung 0…1 (Mod: `walkAnimationSpeed` auf 0…1 begrenzt; Launcher: 0). `swing` außerhalb von
Gürteln und Flügeln oder tiefer als Ebene 1 ist ein Fehler.

Auf dem Server heißt die Auswahl `"belt": "<id>"` genau wie `hat` (PUT /v1/capes/me, lookup, Ereignisse),
Katalog `GET /v1/belts/catalog` → `{"version","belts":[…]}`, Ereignis-`kind` `"belts"`, Datei `belts.json`
(`BELTS_FILE`), höchstens 128. Launcher ↔ Mod (`LauncherCosmetics`): Feld `belt` neben `hat`; fehlt es (alte
Datei), bleibt der Gürtel, wie er ist. Anzeigename der Art: de „Gürtel“, en „Belt“.

## 3. Flügel (`wings.json`, `{"wings":[…]}`)

Eigene Art Cosmetic mit eigenem Platz: mit Hut, Gürtel, Buddy und Cape zugleich tragbar. Eintrag und Lage genau wie
beim Gürtel (Nullpunkt mitten im Hals, folgt dem Körperteil `body`), nur sitzen die Teile am Rücken: Die Rückseite des
Oberkörpers liegt bei z 2, mit zweiter Skin-Schicht bei 2,25. Ein Cape hängt dahinter von der Schulter; die Flügel
setzen deshalb zwischen den Schulterblättern an (y 2 bis 6) und gehen nach außen und hinten.

`swing` wie beim Gürtel (oberste Ebene, höchstens 4 Teile, dreht um `at` nach `rot`), aber je Achse **−45 bis 45** –
der rechte Flügel bekommt die Werte des linken mit umgekehrtem Vorzeichen bei y und z – und mit eigenem Takt:

    amplitude · (0.6 · sin(ticks · 0.09) + 0.4 · gehen · sin(ticks · 0.3))

Beim echten Elytra-Tragen (Elytra im Brust-Platz) zeichnet die Mod keine Flügel. In der Ich-Sicht ebenfalls nicht.

Auf dem Server heißt die Auswahl `"wings": "<id>"` genau wie `belt` (PUT /v1/capes/me, lookup, Ereignisse), Katalog
`GET /v1/wings/catalog` → `{"version","wings":[…]}`, Ereignis-`kind` `"wings"`, Datei `wings.json` (`WINGS_FILE`),
höchstens 128. In Bundles heißt der Typ `"wings"`. Launcher ↔ Mod (`LauncherCosmetics`): Feld `wings` neben `belt`;
fehlt es (alte Datei), bleiben die Flügel, wie sie sind. Anzeigename der Art: de „Flügel“, en „Wings“.
