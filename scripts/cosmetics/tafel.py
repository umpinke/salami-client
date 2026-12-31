#!/usr/bin/env python3
"""
Sammelbild: viele Cosmetics als Karten mit Name und Zusatz, jedes an der Figur.

    python3 scripts/cosmetics/tafel.py <ausgabe.png> [--titel "Text"] [--spalten 5] [--skin skin.png] [--karte 380] <id>[=Zusatz] …

Zusatz ist zum Beispiel der Preis („1200 Punkte“) oder die Etappe („nach 25 Stunden“). Emotes und Capes als Bild:
``bild:<datei.png>:<Name>[=Zusatz]``. Ohne Skin steht die neutrale Testfigur da.
"""

import json
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import schnell  # noqa: E402
import zeichner as z  # noqa: E402

GRUND, KARTE, SCHRIFT, LEISE, AKZENT = "#17110f", ("#3a2a28", "#241a19"), "#f6ebe2", "#c9b3a6", "#e2503c"


def fett(groesse):
    for name in ("DejaVuSans-Bold.ttf", "arialbd.ttf"):
        try:
            return ImageFont.truetype(name, groesse)
        except OSError:
            continue
    return z.schrift(groesse)


def heldenbild(cosmetic, skin, gross, fein=3):
    """Die beste Ansicht je Art: Hüte und Buddys nah, Rücken und Flügel schräg von hinten."""
    ordner = schnell.ordner_von(cosmetic)
    try:
        art, e, _ = schnell.bauen(ordner)
    except ImportError:  # ältere Modelle rechnen mit mathutils: dann das fertige Ergebnis nehmen
        with open(os.path.join(ordner, "entry.json"), encoding="utf-8") as datei:
            fertig = json.load(datei)
        art, e = fertig["kind"], fertig["entry"]
    teile = schnell.anlegen(e, art)
    ecken = np.concatenate([f.ecken() for f in teile]) * z.WELT
    unten, oben = ecken.min(0), ecken.max(0)
    mitte, weite = (unten + oben) / 2, float(np.linalg.norm(oben - unten))
    alle = teile + z.figur(skin)
    if art == "buddies":
        blick = z.Blick(mitte + (-1.2, 0.3, 0), -24, 9, max(weite, 9) * 2.9)
    elif art == "hats":
        blick = z.Blick((mitte + np.array((0, -3.5, 0))) / 2, 27, 9, max(weite, 15) * 2.65)
    elif art == "wings":
        blick = z.Blick((0, 5, 2), 152, 11, max(weite * 1.9, 78))
    elif e.get("slot") == "back" or mitte[2] > 1.4:
        blick = z.Blick(((mitte[0]) / 2, (mitte[1] + 6) / 2, 1), 150, 10, max(weite * 2.35, 58))
    else:
        blick = z.Blick(((mitte[0]) / 2, (mitte[1] + 5) / 2, 0), 26 if mitte[0] <= 0.5 else -26, 9, max(weite * 2.6, 46))
    return z.zeichne(alle, blick, gross, gross, grund=KARTE, fein=fein), e["names"]["de_de"]


def tafel(eintraege, aus, titel=None, spalten=5, skin=None, karte=380):
    skin = z.skin_laden(skin)
    zeilen = -(-len(eintraege) // spalten)
    rand, kopf, fuss = 22, 96 if titel else 22, 78
    blatt = Image.new("RGB", (rand + spalten * (karte + rand), kopf + zeilen * (karte + fuss + rand)), GRUND)
    stift = ImageDraw.Draw(blatt)
    if titel:
        stift.text((rand + 4, 26), titel, fill=SCHRIFT, font=fett(40))
    for i, eintrag in enumerate(eintraege):
        was, _, zusatz = eintrag.partition("=")
        x, y = rand + i % spalten * (karte + rand), kopf + i // spalten * (karte + fuss + rand)
        if was.startswith("bild:"):
            _, datei, name = was.split(":", 2)
            bild = Image.open(datei).convert("RGB")
            mass = max(karte / bild.width, karte / bild.height)
            bild = bild.resize((round(bild.width * mass), round(bild.height * mass)), Image.LANCZOS)
            bild = bild.crop(((bild.width - karte) // 2, (bild.height - karte) // 2, (bild.width - karte) // 2 + karte, (bild.height - karte) // 2 + karte))
        else:
            bild, name = heldenbild(was, skin, karte)
        maske = Image.new("L", (karte * 2, (karte + fuss) * 2), 0)
        ImageDraw.Draw(maske).rounded_rectangle((0, 0, karte * 2 - 1, (karte + fuss) * 2 - 1), 36, fill=255)
        ganz = Image.new("RGB", (karte, karte + fuss), "#2c201f")
        ganz.paste(bild, (0, 0))
        k = ImageDraw.Draw(ganz)
        k.text((16, karte + 11), name, fill=SCHRIFT, font=fett(22))
        k.text((16, karte + 42), zusatz, fill=LEISE, font=z.schrift(18))
        blatt.paste(ganz, (x, y), maske.resize((karte, karte + fuss), Image.LANCZOS))
    blatt.save(aus)
    print("BILD", aus, blatt.size)


def main():
    args, optionen, i = sys.argv[1:], {}, 0
    rest = []
    while i < len(args):
        if args[i].startswith("--"):
            optionen[args[i][2:]] = args[i + 1]
            i += 1
        else:
            rest.append(args[i])
        i += 1
    tafel(rest[1:], rest[0], optionen.get("titel"), int(optionen.get("spalten", 5)), optionen.get("skin"), int(optionen.get("karte", 380)))


if __name__ == "__main__":
    main()
