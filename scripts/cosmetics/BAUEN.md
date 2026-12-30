# Ein Cosmetic bauen – Anleitung

Für Hüte, Gürtel/Rücken, Flügel und Buddys. Das genaue Format steht in `FORMAT.md`; hier steht, wie daraus etwas Gutes wird.

## Ablauf

1. Ordner `scripts/cosmetics/<id>/` mit `model.py` (Form) und `texture.py` (Bilder). Nur in diesem Ordner arbeiten.
2. `python3 scripts/cosmetics/schnell.py <id> --ohne-textur` → `bild.png` ansehen: Stimmt der **Umriss**? Erst wenn der sitzt, malen.
3. `python3 scripts/cosmetics/schnell.py <id>` (1–2 Sekunden) nach jeder Änderung, das Bild **wirklich ansehen** und verbessern.
   `--gross` schreibt dazu `nah.png` mit zwei großen Ansichten für Feinheiten, `--mit <id>,<id>` zieht weitere Teile an.
4. Mindestens fünf Runden. Was das Skript meldet:
   - `FLIMMERT`: zwei Farben liegen genau aufeinander → um 0,03 bis 0,05 versetzen. Am Ende darf das nicht mehr dastehen.
   - `EINFARBIG`: Anteil der sichtbaren Fläche ohne Zeichnung. Gute Teile liegen unter 10 %.
   - `NIE ZU SEHEN`: Diese Seiten tragen Textur, obwohl sie niemand sieht (innen, unten) → Textur dort weglassen, spart Flächen.

## Raum

Koordinaten in `model.py`: **x+ = links vom Spieler, y+ = hinten, z+ = oben** (vorn ist −y). Eine Einheit = ein Pixel der Figur,
Nullpunkt = Hals. Kopf: x −4…4, y −4…4, z 0…8. Haare/Hutlage der Skins reichen 0,5 weiter (±4,5 und z 8,5): Was den Kopf
umschließt, braucht innen mindestens 4,55, sonst stecken Haare heraus. Körper: x −4…4, y −2…2, z −12…0 (zweite Lage 0,25 weiter).
Arme: x 4…8, z −12…0, schwingen beim Laufen nach vorn und hinten – dort nichts Festes hinbauen. Beine: z −24…−12, schwingen auch.
Rücken: ab y 2,3. Der Kopf dreht sich und nickt: Was an ihm hinten oder seitlich unter z 1 hängt, sticht dann in Schultern und Rücken.
Über dem Kopf bleibt das Namensschild frei (höchstens etwa z 14, außer schmale Spitzen). Capes hängen von z 0 bis −16 bei y 2–3: Rückenteile
liegen darüber (ab y 3,2), Kragen enden darüber. Flügel dürfen Arme und Beine nur von hinten überlappen.

```python
def build(h):
    c = h.hat("mein_teil", {"en_us": "My Part", "de_de": "Mein Teil"}, anchor="head", slot="top", glow=True, reward="shop_mein_teil")
    h.box(c, "#7a1420", (-1, -1, 8.6), (1, 1, 11), name="stein")              # Ecke unten, Ecke oben
    p = h.pivot(c, (3, 0, 9), (0, 30, 0), name="zacke")                       # Drehpunkt, Grad um x, y, z
    h.box(c, "#b32424", (-0.5, -0.5, 0), (0.5, 0.5, 4), p, name="zacke")      # hängt am Drehpunkt, eigene Koordinaten
    q = h.pivot(c, (0, 0, 4), (0, 20, 0), p, name="spitze")                   # höchstens drei Ebenen tief
```

Drehung: +x kippt nach vorn, +y kippt zur linken Seite des Spielers, +z dreht die linke Seite nach hinten.

| Art | `anchor` | dazu |
|---|---|---|
| Hut | `head` | `slot` `head` (Mütze, Helm), `face` (Brille, Maske), `top` (Ring, Ohren, Hörner); `covers=["face"]`, wenn es diesen Platz mit ausfüllt; `bob` 0–4 schwebt, `sway` 0–45 pendelt |
| Rücken/Körper | `belt` | `slot` `neck`, `back`, `hip` oder `tail`; ein Drehpunkt der obersten Ebene darf schwingen: `p["swing"] = [6, 0, 4]` (Grad 0–45, höchstens 4 Stück) |
| Flügel | `wings` | je Seite ein Drehpunkt der obersten Ebene mit `swing`, rechts y und z mit umgekehrtem Vorzeichen; Ansatz zwischen den Schulterblättern (y 2,5–4, z −2…−6), bis etwa 20 Pixel je Seite |
| Buddy | `shoulder`, `buddy=True` | um `h.SHOULDER_ANCHOR` bauen (Boden unter den Füßen = Nullpunkt), 5–8 Pixel hoch, `scale`, `bob` um 0,4, `sway` um 8; steht auch auf der Hand, dem Kopf oder läuft hinterher: muss von allen Seiten gut aussehen |

`reward` ist Pflicht (`shop_<id>` oder `salami_<id>`), sonst hätte es jeder gratis. `glow=True` lässt **das ganze Teil** im Dunkeln
leuchten – nur wenn Licht zum Teil gehört. Namen höchstens 24 Zeichen.

## Grenzen

64 Würfel, 32 Teile (Drehpunkte und Farbgruppen), 16 Texturen, 6000 Bildpunkte – und **höchstens etwa 2000 Flächen** (steht in der
Ausgabe): Jeder Träger kostet Bilder pro Sekunde. Sparen: große Würfel mit Textur statt vieler kleiner; unsichtbare Seiten nicht
texturieren; gleiche Nachbarreihen werden zusammengefasst.

## Texturen

`texture.py`: `TEXTURES` (Bilder) und `USE` (welcher Würfel welches Bild trägt, Muster auf Würfelnamen, das letzte passende zählt):

```python
from malen import Bild, verlauf, heller
klinge = Bild(8, 20).je(lambda x, y, _: verlauf(["#1a1218", "#8c1f2a", "#ff7c50"], 20)[y]).licht(0.2, -0.25)
TEXTURES = {"klinge": klinge.tex(fit=True), "klinge_m": klinge.spiegel().tex(fit=True)}
USE = {"klinge": {"front": "klinge", "back": "klinge_m"}, "griff_*": "leder"}
```

`malen.py` zeichnet Kreise, Vielecke, Linien, Ränder, Licht und Verläufe. `fit=True` zieht das Bild genau auf die Fläche, sonst wird
mit `texel` gekachelt (0,5 = zwei Bildpunkte je Pixel). Durchsichtige Bildpunkte schneiden Umrisse aus: Federn, Flammen, Zacken,
runde Scheiben, Löcher, Membranen – ein flacher Würfel (0,1–0,3 dick) mit ausgeschnittener Textur sieht besser aus als zehn Klötze.
Seiten: `front` (vorn, −y), `back`, `left` (+x), `right`, `top`, `bottom`; `front` und `back` sind zueinander gespiegelt.
Flache Teile brauchen auch an den Schmalseiten eine Farbe, die passt (oder dieselben Lücken).

## Was gut aussieht

- **Umriss zuerst.** Aus 15 Blöcken (Bild unten rechts) muss man erkennen, was es ist. Große, klare Form; Mitte ruhig, Rand spannend.
- **Keine einfarbige Fläche.** Jedes Material hat mindestens vier Töne: Grundton, Schatten, Licht, Kante. Oben hell, unten dunkel, eine
  helle Kante, wo Licht drauf fällt. Schatten gehen Richtung Violett oder Dunkelrot, Lichter Richtung Gelb – nie nur grauer.
- **Rauschen sparsam.** Muster mit Absicht (Maserung, Adern, Platten, Nähte, Schuppen) statt Zufallspunkte.
- **Kontrast.** Dunkler Körper, ein kräftiger Farbton, ein kleiner heller Akzent. Höchstens drei Farbfamilien.
- **Bildpunkte gleich groß** innerhalb eines Teils (üblich 0,5; Gesichter und Schmuck bis 0,25). Keine Striche dünner als ein Bildpunkt.
- **Tiefe.** Kanten, Rillen, Überstände von 0,1 bis 0,4 Pixel werfen im Spiel zwar keinen Schatten, brechen aber die Flächen auf.
- **Schräg stellen.** Leicht gedrehte Teile wirken lebendig; alles im rechten Winkel wirkt wie ein Rohbau.
- **Eine Überraschung** bei näherem Hinsehen: ein Gesicht, eine Rune, ein Salamistück, ein Sticker.
- Nicht: Gold, kalte Grau- und Blauflächen, fremde Marken und Figuren, Schrift, die man nicht lesen kann.

Gute Vorbilder im Ordner: `phoenix_wings`, `firework_wings` (Flügel), `soul_scythe`, `rocket_pack` (Rücken), `ruby_crown`, `demon_horns`,
`lion_dance`, `kabuto` (Kopf), `glasses_2027` (Gesicht), `axolotl_buddy`, `dragon_buddy` (Buddys), `crystal_chain` (Hals), `dino_tail` (Schwanz).

## Eintragen

`python3 scripts/cosmetics/eintragen.py <id> …` schreibt fertige Teile in die Kataloge unter `server/capes`. Danach in `shop.json` (Preis)
oder `bundles.json` (Etappe) eintragen und `node --test server/capes/test.mjs`.
