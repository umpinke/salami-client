"""Basalteisen mit heller Oberkante und dünnen Glutrissen, warme Knochen, Rachen als Feuer von Dunkelrot nach Hellgelb."""
import math

from malen import Bild, heller, mische, verlauf

NACHT, DUNKEL, EISEN, PLATTE, KANTE, GLANZ = "#120a0d", "#1c1214", "#29181a", "#3a2224", "#5a3532", "#85503f"
ROT, GLUT, ORANGE, KERN = "#c4301c", "#ff4a22", "#ff9a35", "#ffe08a"


def eisen(b, h, *risse, saat=1, grund=EISEN, glut=(ROT, GLUT, ORANGE)):
    """Platte: oben helle Kante, unten Schatten, dazwischen große schräge Bruchflächen; Risse als dünner Linienzug."""
    def ton(x, y, _):
        f = mische(heller(grund, 0.06), DUNKEL, y / max(1, h - 1))
        return heller(f, (0.07, 0.0, -0.22)[((x * 2 + y * 3 + saat * 2) // 7) % 3])
    bild = Bild(b, h).je(ton)
    for x in range(b):
        bild.punkt(x, 0, mische(GLANZ, KANTE, min(1, abs(x - b * 0.4) / (b * 0.45))))
        if h > 3:
            bild.punkt(x, h - 1, NACHT)
    for y in range(1, h):
        bild.punkt(0, y, mische(bild.p[y][0], KANTE, 0.6)).punkt(b - 1, y, NACHT)
    for zug in risse:
        for i, (x, y) in enumerate(zug):
            bild.punkt(x, y, glut[2 if i == len(zug) // 2 else (0 if i in (0, len(zug) - 1) else 1)])
    return bild


FEUER = verlauf(["#5a100f", "#8f1c17", ROT, GLUT, "#ff7029", ORANGE, "#ffb850", KERN], 15)


def feuer(b, h, mitte, heiss):
    """Glutband quer durch den Rachen: am hellsten in Reihe ``heiss``, Flammenzungen nach oben, Decke und Boden dunkler, damit die Zähne davor stehen"""
    def ton(x, y, _):
        seite = abs(x + 0.5 - mitte) / (b * 0.5)
        hoch = max(0, heiss - y) / heiss
        zunge = 0.1 * math.cos(x * 2.1 + 0.4) * hoch
        return FEUER[max(0, min(14, round(14 * (0.95 - 0.4 * seite ** 1.6 - 0.6 * hoch ** 1.1 - 0.26 * max(0, y - heiss) + zunge))))]
    return Bild(b, h).je(ton)


def knochen(farben, licht="#ffedca", ringe=()):
    """drei Spalten: durchgehende Lichtkante, Mitte, Schatten; ein Wachstumsring läuft versetzt herum"""
    bild = Bild(3, len(farben)).je(lambda x, y, _: (mische(farben[y], licht, 0.45), farben[y], mische(farben[y], "#96502c", 0.38))[x])
    for y in ringe:
        for x in (1, 2):
            bild.punkt(x, y, mische(bild.p[y][x], "#a8603c", 0.22))
    return bild


NASE = eisen(8, 3, saat=2, grund=PLATTE)
for x in (1, 6):
    NASE.punkt(x, 1, GLUT).punkt(x, 2, ORANGE)

# Schmiedezeichen am Kinn: eine Flamme, die sich nach links neigt
MARKE = eisen(9, 6, saat=4, grund=PLATTE)
for y, reihe in enumerate(("...o.....", "...oo.o..", "..oooo...", "..oqqoo..", "...qko...")):
    for x, z in enumerate(reihe):
        if z != ".":
            MARKE.punkt(x, y, {"o": GLUT, "q": ORANGE, "k": KERN}[z])

GELENK = eisen(5, 5, saat=3, grund=PLATTE)
GELENK.rechteck(1, 1, 3, 3, ROT).punkt(2, 1, GLUT).punkt(1, 2, GLUT).punkt(3, 2, GLUT).punkt(2, 3, GLUT).punkt(1, 1, GLUT).punkt(2, 2, KERN)

WANGE = Bild(2, 5).je(lambda x, y, _: FEUER[(3, 7, 10, 8, 5)[y] + (x == 1)])

# Leder: Stiche zwei Punkte lang, einer Lücke; läuft in gleich großen Punkten um den ganzen Kopf
RIEMEN = Bild(3, 3)
RIEMEN.p = [["#7d4632", "#7d4632", "#6d3c2b"], ["#a8704a", "#a8704a", "#4c241d"], ["#3c1c1b", "#3c1c1b", "#35181a"]]

RAND = Bild(2, 2)
RAND.p = [["#6b4038", KANTE], [PLATTE, DUNKEL]]


def zahn(wurzel, schatten, mitte, licht, kante):
    """Reißzahn, Spitze unten: ein Keil, links Licht, rechts Schatten und eine dunkle Kante gegen die Glut"""
    bild = Bild(6, 7)
    for y, reihe in enumerate(("rrrrrk", "hhmmsk", "hhmmsk", ".hmsk.", ".hmsk.", "..hsk.", "..hk..")):
        for x, z in enumerate(reihe):
            if z != ".":
                bild.punkt(x, y, {"r": wurzel, "s": schatten, "m": mitte, "h": licht, "k": kante}[z])
    return bild


TEXTURES = {k: v.tex(fit=True) for k, v in {
    "rachen": feuer(12, 6, 6, 4),
    "nase": NASE,
    "kinn": eisen(14, 4, ((2, 1), (1, 2), (1, 3)), ((11, 1), (12, 2), (12, 3)), saat=5, glut=("#7a1a16", ROT, GLUT)),
    "marke": MARKE,
    "rand": RAND,
    "ecke": eisen(6, 3, saat=2),
    "wange": WANGE,
    "platte": eisen(8, 5, ((1, 3), (2, 3), (3, 2), (4, 2), (5, 1)), saat=3, grund=PLATTE, glut=("#7a1a16", GLUT, ORANGE)),
    "gelenk": GELENK,
    "zahn_o": zahn("#a85a3a", "#cf9468", "#f0d4b0", "#fff4e0", "#5a2018"),
    "zahn_u": zahn("#8a4228", "#b87a54", "#e2bd96", "#f6dfc0", "#4a1512").kopfueber(),
    "hauer0": knochen(["#cf9a62", "#b67644", "#a04a28", "#ea4420"]),
    "hauer1": knochen(["#e6bd88", "#d9a870", "#c69058"], ringe=(1,)),
    "hauer2": knochen(["#efcf9c", "#e6bd88", "#d4a46c"]),
}.items()} | {"riemen": RIEMEN.tex(texel=0.37), "leer": {"palette": {"a": KANTE}, "rows": ["."]}}
RUND = ("front", "back", "left", "right")
USE = {
    "rachen": {"front": "rachen"},
    "wange": {"left": "wange", "right": "wange"},
    "eck_glut": {"front": "wange"},
    "nase": {"front": "nase", "top": "rand", "left": "rand", "right": "rand"},
    "kinn": {"front": "kinn", "bottom": "rand", "top": "rand"},
    "kinnplatte": {"front": "marke", "left": "rand", "right": "rand", "bottom": "rand"},
    "ecke": {"front": "ecke", "top": "rand", "bottom": "rand"},
    "fassung": {"front": "ecke", "left": "ecke", "right": "ecke", "top": "rand", "bottom": "rand"},
    "gelenk": {"left": "gelenk", "right": "gelenk", "back": "gelenk", "top": "rand"},
    "riemen": {"left": "riemen", "right": "riemen", "back": "riemen"},
    "zahn_o": {"all": "leer", "front": "zahn_o"},
    "zahn_u": {"all": "leer", "front": "zahn_u"},
    "hauer0": {f: "hauer0" for f in RUND},
    "hauer1": {f: "hauer1" for f in RUND},
    "hauer[23]": {f: "hauer2" for f in RUND},
}
for tag, aussen in (("l", "left"), ("r", "right")):
    USE |= {f"platte_{tag}": {aussen: "platte", "front": "rand", "top": "rand"}, f"ast_{tag}": {aussen: "ecke", "bottom": "rand"}}
