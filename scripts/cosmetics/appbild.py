#!/usr/bin/env python3
"""
Bilder für den Punkte-Shop der Handy-App (``app/shop-<id>.webp``), freigestellt und ohne Blender:

    python3 scripts/cosmetics/appbild.py <zielordner> <id> …        Hut, Gürtel, Flügel, Buddy (aus scripts/cosmetics/<id>)
    python3 scripts/cosmetics/appbild.py <zielordner> cape:<id> …   Cape, bewegt (aus server/capes/official-capes/<id>.anim.png)
    python3 scripts/cosmetics/appbild.py <zielordner> emote:<id> …  Emote, bewegt (aus server/capes/emotes.json oder scripts/emotes/<id>.mjs)

Es trägt der Metzger (``metzger.png``, der Beispiel-Skin des Launchers).
"""

import json
import os
import subprocess
import sys
import tempfile

import numpy as np
from PIL import Image

HIER = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HIER, os.path.join(HIER, "..", "emotes")]
import ansicht  # noqa: E402
import tafel  # noqa: E402
import zeichner as z  # noqa: E402

CAPES = os.path.join(HIER, "..", "..", "server", "capes")
GROSS = 360


def frei(malen):
    """Einmal vor Schwarz und einmal vor Weiß gezeichnet ergibt das freigestellte Bild samt weicher Kanten."""
    dunkel, hell = (np.asarray(malen((ton, ton)).convert("RGB"), np.float32) for ton in ("#000000", "#ffffff"))
    deckt = np.clip(1 - (hell - dunkel).mean(-1) / 255, 0, 1)
    farbe = np.where(deckt[..., None] > 0.004, dunkel / np.maximum(deckt[..., None], 0.004), 0)
    return Image.fromarray(np.dstack([np.clip(farbe, 0, 255), deckt * 255]).round().astype(np.uint8), "RGBA")


def modell(cosmetic, skin):
    def malen(grund):
        alt, tafel.KARTE = tafel.KARTE, grund
        try:
            return tafel.heldenbild(cosmetic, skin, GROSS)[0]
        finally:
            tafel.KARTE = alt

    return [frei(malen)], 0


def cape(cosmetic):
    with open(os.path.join(CAPES, "official-capes.json"), encoding="utf-8") as datei:
        anim = next(c for c in json.load(datei)["capes"] if c["id"] == cosmetic)["anim"]
    streifen = Image.open(os.path.join(CAPES, "official-capes", f"{cosmetic}.anim.png")).convert("RGB")
    hoch = streifen.height // anim["frames"]
    b = streifen.width
    # links steht die Rückseite des Capes, also das Motiv (10 × 16 von 22 × 17 Feldern)
    e = b / 22
    kasten = (round(e), round(e), round(11 * e), round(17 * e))
    bilder = [streifen.crop((kasten[0], i * hoch + kasten[1], kasten[2], i * hoch + kasten[3])).resize((226, GROSS), Image.LANCZOS) for i in range(anim["frames"])]
    return bilder, anim["ms"]


def emote(name, skin):
    pfad = os.path.join(HIER, "..", "emotes", f"{name}.mjs")
    if os.path.exists(pfad):
        with tempfile.TemporaryDirectory() as ordner:
            aus = os.path.join(ordner, "e.json")
            subprocess.run(["node", os.path.join(HIER, "..", "emotes", "einzeln.mjs"), pfad, aus], check=True, stdout=subprocess.DEVNULL)
            with open(aus, encoding="utf-8") as datei:
                e = json.load(datei)
        e = e["emotes"][0] if "emotes" in e else e
    else:
        with open(os.path.join(CAPES, "emotes.json"), encoding="utf-8") as datei:
            e = next(x for x in json.load(datei)["emotes"] if x["id"] == name)
    lang = e.get("duration") or max([s.get("cycle", 0) for s in e["tracks"].values()] + [e.get("body", {}).get("cycle", 0)])
    # läuft weiter, ohne sich zu wiederholen (Titanenhand): der Anfang bis kurz nach dem Symbolbild reicht
    lang = lang or min(e.get("icon", 4) + 1.4, max(k["t"] for s in e["tracks"].values() for k in s["keys"]))
    zahl = min(48, max(16, round(lang * 8)))
    zeiten = [lang * i / zahl for i in range(zahl)]
    # Kamera so, dass alles über die ganze Dauer im Bild bleibt
    ecken = np.concatenate([np.concatenate([f.ecken() for f in ansicht.szene(e, t, skin)[0]]) for t in zeiten]) * z.WELT
    unten, oben = np.percentile(ecken, 0.5, 0), np.percentile(ecken, 99.5, 0)
    mitte, weite = (unten + oben) / 2, max(oben[1] - unten[1], (oben[0] - unten[0]) * 1.02)

    def bild(t):
        alle, funken, _ = ansicht.szene(e, t, skin)
        return frei(lambda grund: z.zeichne(alle, z.Blick(mitte, 24, 8, weite * 2.45), GROSS, GROSS, grund=grund, fein=2, funken=funken))

    return [bild(t) for t in zeiten], round(lang * 1000 / zahl)


def main():
    ziel, *was = sys.argv[1:]
    skin = z.skin_laden(os.path.join(HIER, "metzger.png"))
    for eintrag in was:
        art, _, name = eintrag.rpartition(":")
        bilder, ms = cape(name) if art == "cape" else emote(name, skin) if art == "emote" else modell(name, skin)
        aus = os.path.join(ziel, f"shop-{name}.webp")
        if len(bilder) == 1:
            bilder[0].save(aus, quality=88, method=6)
        else:
            bilder[0].save(aus, save_all=True, append_images=bilder[1:], duration=ms, loop=0, quality=72, method=4)
        print(aus, bilder[0].size, len(bilder), "Bilder", os.path.getsize(aus) // 1024, "KB")


if __name__ == "__main__":
    main()
