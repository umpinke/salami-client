#!/usr/bin/env python3
"""
Zeigt ein Cape an der Figur – Standbild und Animation:

    python3 scripts/cosmetics/cape_ansicht.py <ordner>/<id>.png [--aus blatt.png] [--film film.mp4] [--ms 70]

Liest <id>.png (Layout 64×32, groß) und, wenn vorhanden, <id>.anim.png (Bilder untereinander, je 22×17 Einheiten). Oben sechs
Bilder der Animation flach, unten die Figur von hinten (schräg, gerade, nachts) und aus 15 Blöcken Entfernung.
Misst außerdem, ob die Schleife am Ende springt.
"""

import os
import subprocess
import sys

import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import zeichner as z  # noqa: E402

#: Seite des Cape-Quaders → Feld im Layout (Einheiten). Die Seite „front“ des Layouts ist außen, also hinten an der Figur.
FELDER = {"top": (1, 0, 10, 1), "bottom": (11, 0, 10, 1), "right": (11, 1, 1, 16), "back": (1, 1, 10, 16), "left": (0, 1, 1, 16), "front": (12, 1, 10, 16)}


def cape(bild, neigung=7):
    """Flächen eines hängenden Capes; bild: Feld des Layouts, mindestens 22×17 Einheiten breit."""
    e = bild.shape[1] / 22
    m = z.matrix((0, 0, 2), (neigung, 0, 0))
    raus = []
    for seite, (x, y, b, h) in FELDER.items():
        stueck = bild[round(y * e) : round((y + h) * e), round(x * e) : round((x + b) * e)]
        raus.append(z.Flaeche(m, (-5, 0, 0.05, 10, 16, 1), seite, stueck, None, False, "cape"))
    return raus


def main():
    args = sys.argv[1:]

    def wert(name, sonst):
        return args[args.index(name) + 1] if name in args else sonst

    datei = args[0]
    ganz = Image.open(datei).convert("RGBA")
    e = ganz.width / 64
    streifen = datei[:-4] + ".anim.png"
    bilder = [ganz.crop((0, 0, round(22 * e), round(17 * e)))]
    if os.path.exists(streifen):
        s = Image.open(streifen).convert("RGBA")
        hoch = round(s.width * 17 / 22)
        bilder = [s.crop((0, i * hoch, s.width, (i + 1) * hoch)) for i in range(s.height // hoch)]
        print(f"{len(bilder)} Bilder je {s.width}×{hoch}, Streifen {os.path.getsize(streifen) / 1048576:.1f} MB (erlaubt 8)")
    print(f"Cape-Bild {ganz.width}×{ganz.height}, {os.path.getsize(datei) / 1048576:.2f} MB (erlaubt 4)")
    felder = [np.array(b) for b in bilder]
    n = len(felder)
    if n > 2:
        sprung = [float(np.abs(felder[i][..., :3].astype(int) - felder[(i + 1) % n][..., :3]).mean()) for i in range(n)]
        print(f"Änderung je Bild: Mitte {np.median(sprung):.2f}, größte {max(sprung):.2f} (Bild {int(np.argmax(sprung))}), Übergang letztes → erstes {sprung[-1]:.2f}" + ("  ← SPRINGT" if sprung[-1] > 2.2 * np.median(sprung) + 0.3 else ""))
    figur = z.figur(z.skin_laden(wert("--skin", None)))
    klein = lambda feld: np.array(Image.fromarray(feld).resize((22 * 24, 17 * 24), Image.LANCZOS))
    blatt = Image.new("RGB", (1590, 424 + 420), "#1a1a20")
    ex = bilder[0].width / 22
    for k in range(6):
        b = bilder[k * n // 6]
        blatt.paste(b.crop((round(ex), round(ex), round(11 * ex), round(17 * ex))).convert("RGB").resize((257, 411), Image.LANCZOS), (4 + k * 265, 6))
    mitte = klein(felder[n // 3])
    alle = figur + cape(mitte)
    for i, (dreh, nacht) in enumerate(((150, False), (180, False), (205, True))):
        blatt.paste(z.zeichne(alle, z.Blick((0, 7, 1), dreh, 7, 78), 397, 420, nacht=nacht, fein=3), (i * 398, 424))
    weit = z.zeichne(alle, z.Blick((0, 7, 1), 160, 6, 78), 116, 122, fein=3).resize((396, 420), Image.NEAREST)
    blatt.paste(weit, (1194, 424))
    stift = ImageDraw.Draw(blatt)
    for i, name in enumerate(("schräg", "hinten", "nachts", "15 Blöcke weit")):
        stift.text((i * 398 + 8, 430), name, fill="#ffffff", font=z.schrift())
    aus = wert("--aus", datei[:-4] + ".blatt.png")
    blatt.save(aus)
    print("BILD", aus)
    film = wert("--film", None)
    if film:
        ms = float(wert("--ms", 70))
        lauf = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", "480x600", "-r", f"{1000 / ms:.4f}", "-i", "-", "-pix_fmt", "yuv420p", "-crf", "18", film], stdin=subprocess.PIPE)
        for feld in felder * 2:
            lauf.stdin.write(z.zeichne(figur + cape(klein(feld)), z.Blick((0, 7, 1), 160, 7, 96), 480, 600).tobytes())
        lauf.stdin.close()
        lauf.wait()
        print("FILM", film)


if __name__ == "__main__":
    main()
