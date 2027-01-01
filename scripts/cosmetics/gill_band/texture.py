"""Kiemen: ein geschwungener Stiel mit einzeln stehenden Fiedern, am Ansatz dunkel, zur Spitze leuchtend."""
import math

from malen import Bild, heller, mische, verlauf

LICHT, KANTE, HAUT, SCHATTEN, TIEF = "#badeff", "#dcefff", "#84bfff", "#467be2", "#213aa8"
WANGE, AUGE, GLANZ = "#ff6f9f", "#1d0f1c", "#fff4ef"
TON = ["#68adff", "#4c9aff", "#3388ff", "#1c65f1", "#1547d4", "#1129af"]


def kieme(b, h, biegung, weite, abstand=3):
    """Spitze oben, biegt sich zur Spalte 0 hin; Fiedern steigen zur Spitze an und enden hell."""
    bild, ton = Bild(b, h), verlauf(TON, h)

    def mitte(y):
        t = 1 - y / (h - 1)
        return int(b / 2 - biegung * t ** 2)

    for y in range(h - 2, 0, -abstand):
        t = 1 - y / (h - 1)
        lang = max(1, round(weite * math.sin(math.pi * (0.2 + 0.72 * t)) ** 0.7))
        for s in (-1, 1):
            for u in range(1, lang + 1):
                zeile = y - u // 2
                if zeile < 0:
                    break
                f = ton[zeile]
                bild.punkt(mitte(y) + s * u, zeile, mische(f, "#b0d8ff", 0.5) if u == lang else mische(f, "#0e1890", 0.3) if u == 1 else f)
    stiel = verlauf(["#b0d8ff", "#68adff", "#2a77fa", "#164dda", "#1332bc"], h)
    for y in range(h):
        bild.punkt(mitte(y), y, stiel[y])
        if y > h * 0.35:
            bild.punkt(mitte(y) - 1, y, heller(stiel[y], -0.15))
    return bild


def haut(b, h, saat=1):
    ton = verlauf([KANTE, LICHT, HAUT, HAUT, "#72adfc", SCHATTEN], h)
    return Bild(b, h).je(lambda x, y, _: ton[y])


def polster():
    b = Bild(6, 11).je(lambda x, y, _: verlauf([LICHT, HAUT, HAUT, "#72adfc", SCHATTEN], 11)[y])
    for x, y in ((1, 2), (4, 4), (2, 7), (4, 9)):
        b.punkt(x, y, "#639bf0")
    return b


def gesicht():
    b = Bild(14, 7).je(lambda x, y, _: [KANTE, LICHT, "#9ccdff", HAUT, HAUT, "#ffc2cf", "#f3bdb9"][y])
    for x in (2, 10):
        b.rechteck(x, 1, 2, 3, AUGE).punkt(x, 1, GLANZ)
    b.rechteck(1, 4, 2, 1, WANGE).rechteck(11, 4, 2, 1, WANGE)
    b.punkt(4, 4, TIEF).punkt(9, 4, TIEF).rechteck(5, 5, 4, 1, TIEF)
    return b


def quer():
    """Zweite Fiederreihe quer zur ersten, gibt der Kieme Volumen; der Stiel selbst ist ein Würfel."""
    b, ton = Bild(6, 15), verlauf(TON, 15)
    for i, y in enumerate((13, 10, 7, 4)):
        for u in range(3 if i < 3 else 2):
            f = mische(ton[y - u // 2], "#b0d8ff", 0.45) if u == 2 else ton[y - u // 2]
            b.punkt(3 + u, y - (u + 1) // 2, f).punkt(2 - u, y - (u + 1) // 2, f)
    return b


K, Q = kieme(13, 21, 2.6, 5.4), quer()
TEXTURES = {
    "kieme": K.tex(fit=True), "kieme_m": K.spiegel().tex(fit=True), "quer": Q.tex(fit=True),
    "leer": {"palette": {"a": "#3388ff"}, "rows": ["."], "fit": True},
    "gesicht": gesicht().tex(fit=True),
    "haut": haut(1, 6).tex(fit=True),
    "reif": Bild(1, 3).je(lambda x, y, _: [LICHT, HAUT, SCHATTEN][y]).tex(fit=True),
    "reif_auf": Bild(1, 4).je(lambda x, y, _: [HAUT, KANTE, LICHT, HAUT][y]).tex(fit=True),
    "polster": polster().tex(fit=True),
    "stiel": Bild(1, 4).je(lambda x, y, _: ["#5aa4ff", "#1c65f1", "#1440cc", "#0e1890"][y]).tex(fit=True),
    "blase": Bild(3, 3).je(lambda x, y, _: ["wab", "aab", "bbc"][y][x]).je(lambda x, y, f: {"w": "#f2fff9", "a": "#8ff0d6", "b": "#6fe3c4", "c": "#3fb39b"}[f]).tex(fit=True),
    "kamm": Bild(7, 4).je(lambda x, y, _: None if ".a.....|aba.a..|bcbabab|ccccccc".split("|")[y][x] == "." else {"a": "#badeff", "b": "#70b2ff", "c": "#3388ff"}[".a.....|aba.a..|bcbabab|ccccccc".split("|")[y][x]]).tex(fit=True),
}
S = ("front", "back", "left", "right")
SCHMAL = {"left": "leer", "right": "leer", "top": "leer", "bottom": "leer"}
USE = {
    "feder_l": {"front": "kieme", "back": "kieme_m", **SCHMAL},
    "feder_r": {"front": "kieme_m", "back": "kieme", **SCHMAL},
    "quer": {"left": "quer", "right": "quer", "front": "leer", "back": "leer", "top": "leer", "bottom": "leer"},
    "stiel": {f: "stiel" for f in S},
    "gesicht": {"front": "gesicht", "back": "haut", "left": "haut", "right": "haut", "top": "reif_auf"},
    "stirn": {"front": "reif", "back": "reif", "left": "reif", "right": "reif", "top": "reif_auf"},
    "reif_oben": {"front": "reif", "back": "reif", "top": "reif_auf"},
    "reif_ecke": {"front": "reif", "back": "reif", "top": "reif_auf"},
    "reif_seite": {"front": "haut", "back": "haut"},
    "polster_l": {"front": "haut", "back": "haut"}, "polster_r": {"front": "haut", "back": "haut"},
    "polster_aussen_l": {"front": "haut", "back": "haut", "left": "polster"},
    "polster_aussen_r": {"front": "haut", "back": "haut", "right": "polster"},
    "blase": {f: "blase" for f in ("front", "left", "right", "top")},
    "kamm": {"left": "kamm", "right": "kamm", "front": "leer", "back": "leer", "top": "leer"},
}
