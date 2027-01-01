"""Axolotl-Kapuze: rosa Plüsch mit gesetzten Tupfen, heller Saum mit Naht, breites Lächeln, pralle Kiemen."""
import math

from malen import Bild, heller, mische, verlauf

LICHT, KANTE, HAUT, SCHATTEN, TIEF = "#badeff", "#dcefff", "#84bfff", "#467be2", "#213aa8"
BAUCH, BAUCH_S, WANGE, AUGE, GLANZ = "#ffe9e0", "#f3bdb9", "#ff6f9f", "#1d0f1c", "#fff4ef"
TUPFEN, HELL = "#62a1fa", "#a0cfff"


def fell(b, h, tupfen=(), helle=(), saum=True, farben=("#badeff", "#93c8ff", "#84bfff", "#7bb8ff", "#629cf3")):
    """Plüsch: Verlauf von oben, Tupfen (x, y, groß?), unten ein heller Saum mit Naht."""
    ton = verlauf(list(farben), h)
    bild = Bild(b, h).je(lambda x, y, _: ton[y // 2 * 2])
    for liste, farbe in ((tupfen, TUPFEN), (helle, HELL)):
        for x, y, gross in liste:
            bild.rechteck(x, y, 2 if gross else 1, 1, farbe)
            if gross:
                bild.rechteck(x, y + 1, 2, 1, farbe)
            if gross > 1:
                bild.punkt(x - 1, y + 1, farbe).punkt(x + 2, y, farbe)
    if saum:
        bild.rechteck(0, h - 3, b, 1, SCHATTEN)
        bild.je(lambda x, y, f: (BAUCH if x % 2 else BAUCH_S) if y == h - 2 else BAUCH_S if y == h - 1 else f)
    return bild


SEITE = fell(12, 12, [(3, 1, 2), (9, 2, 1), (5, 5, 1), (9, 6, 2), (1, 6, 1)], [(7, 2, 0), (3, 7, 1)])
HINTEN = fell(13, 12, [(2, 1, 2), (10, 2, 1), (3, 5, 1), (9, 5, 2), (11, 8, 0), (1, 8, 0)], [(4, 3, 0), (11, 4, 0), (1, 4, 0)])
DACH = Bild(13, 9, "#90c6ff")
for x, y, b, f in ((2, 1, 3, TUPFEN), (3, 2, 1, TUPFEN), (9, 2, 1, LICHT), (6, 5, 2, LICHT), (10, 5, 2, TUPFEN), (11, 6, 2, TUPFEN), (1, 6, 1, LICHT), (5, 7, 1, TUPFEN)):
    DACH.rechteck(x, y, b, 1, f)


def stirn():
    b = Bild(25, 7).je(lambda x, y, _: [KANTE, LICHT, "#9ccdff", HAUT, HAUT, "#7bb8ff", "#629cf3"][y])
    for x, y, f in ((10, 2, TUPFEN), (11, 1, TUPFEN), (14, 3, TUPFEN), (1, 4, TUPFEN), (23, 3, TUPFEN)):
        b.rechteck(x, y, 2 if x == 10 else 1, 1, f)
    return b


def mund():
    """Schnauze: Nasenlöcher, Wangen und ein breites flaches Lächeln, darunter heller Bauchton."""
    b = Bild(22, 5).je(lambda x, y, _: [LICHT, "#9ccdff", HAUT, BAUCH, BAUCH_S][y])
    b.punkt(9, 0, SCHATTEN).punkt(12, 0, SCHATTEN)
    b.rechteck(0, 1, 2, 2, WANGE).rechteck(20, 1, 2, 2, WANGE)
    b.rechteck(0, 3, 4, 1, HAUT).rechteck(18, 3, 4, 1, HAUT)
    b.punkt(3, 1, TIEF).punkt(18, 1, TIEF).punkt(4, 2, TIEF).punkt(17, 2, TIEF)
    b.rechteck(5, 3, 12, 1, TIEF)
    b.rechteck(3, 4, 16, 1, BAUCH)
    return b


def saum():
    """Flosse im Längsschnitt: folgt Scheitel und Hinterkopf, Strahlen und welliger heller Rand."""
    b, h = 18, 25
    bild = Bild(b, h)

    def ton(i, j, _):
        y, z = -1.6 + (i + 0.5) * 9.8 / b, 14.2 - (j + 0.5) * 13.6 / h
        dy, dz = max(0, y - 5.4), max(0, z - 10.7)
        d = math.hypot(dy, dz)
        # Weg entlang der Kante: Scheitel, Bogen, Nacken
        if dy == 0:
            s = y + 1.6
        elif dz == 0:
            s = 7 + 4 + (10.7 - z)
        else:
            s = 7 + 4 * math.atan2(dy, dz) / (math.pi / 2)
        hoch = 2.9 * min(1, 0.25 + s / 4.5) * (1 if s < 11 else max(0, 1 - (s - 11) / 10.5))
        hoch -= 1.0 * abs(math.cos(s * math.pi / 3.4)) ** 4 * min(1, hoch / 2)
        if d == 0:
            return "#62a1fa" if (y > 4.9 and z > 9 or z > 10.4) else None
        if d > hoch:
            return None
        if d > hoch - 0.56:
            return "#badeff"
        strahl = abs(math.cos(s * math.pi / 1.7)) > 0.75
        t = d / hoch
        return mische("#1c65f1", "#3388ff", t) if strahl else mische("#4c9aff", "#79b8ff", t)

    return bild.je(ton)


def salami():
    b = Bild(8, 8).kreis(4, 4, 4.1, "#ffe9e0").kreis(4, 4, 3.3, "#8c1f2a").kreis(4, 4, 2.5, "#c8404a")
    for x, y in ((3, 2), (5, 3), (2, 4), (4, 5)):
        b.punkt(x, y, "#ffd0c4")
    return b


def reihe(farben):
    return Bild(1, len(farben)).je(lambda x, y, _: farben[y]).tex(fit=True)


S = saum()
TEXTURES = {
    "seite": SEITE.tex(fit=True),
    "hinten": HINTEN.tex(fit=True), "dach": DACH.tex(texel=0.75),
    "leer": {"palette": {"a": HAUT}, "rows": ["."], "fit": True},
    "rolle": reihe([LICHT, HAUT, HAUT, "#629cf3"]),
    "stirn": stirn().tex(fit=True), "mund": mund().tex(fit=True),
    "auge": Bild(3, 3, AUGE).punkt(0, 0, GLANZ).punkt(2, 2, "#6b3560").tex(fit=True),
    "futter": Bild(2, 4).je(lambda x, y, _: [["#fff4ef", BAUCH], [BAUCH, "#f9d3cb"], [BAUCH, BAUCH], ["#f9d3cb", BAUCH_S]][y][x]).tex(texel=0.66),
    "pfote": Bild(5, 3).je(lambda x, y, _: ["adada", "bcbcb", "bbbbb"][y][x]).je(lambda x, y, f: {"a": LICHT, "b": HAUT, "c": SCHATTEN, "d": TIEF}[f]).tex(fit=True),
    "saum": S.tex(fit=True), "saum_m": S.spiegel().tex(fit=True), "salami": salami().tex(fit=True),
    "blase": Bild(3, 3).je(lambda x, y, _: ["#f2fff9", "#8ff0d6", "#6fe3c4", "#3fb39b"][(x + y + 1) // 2 if x + y else 0]).tex(fit=True),
    "zottel": reihe(["#9ccdff", "#4696ff", "#1754e2"]),
    "kern": reihe(["#5da5ff", "#2572f8", "#1440cc", "#0e1890"]),
}
W = ("front", "back", "left", "right")
ROLLE = {f: "rolle" for f in ("left", "right", "back", "top")}
STUFE = {**{f: "rolle" for f in W}, "top": "dach"}
USE = {
    "haube_seite_l": {"left": "seite", "back": "rolle"}, "haube_seite_r": {"right": "seite", "back": "rolle"},
    "haube_hinten": {"back": "hinten", "left": "rolle", "right": "rolle"},
    "haube_oben": ROLLE, "haube_kuppe": ROLLE, "wulst": ROLLE, "kopf_dach": STUFE,
    "kopf": {"front": "stirn", "left": "rolle", "right": "rolle", "back": "rolle", "top": "rolle", "bottom": "rolle"},
    "kopf_breit": {"front": "rolle", "left": "dach", "right": "dach", "back": "rolle"},
    "schnauze": {"front": "mund", "left": "rolle", "right": "rolle", "top": "rolle"},
    "auge_*": {"front": "auge", "left": "auge", "right": "auge"},
    "futter_*": {"front": "futter"}, "kinn": {"front": "futter"},
    "pfote_*": {"front": "pfote"},
    "saum": {"left": "saum", "right": "saum_m", "front": "leer", "back": "leer", "top": "leer", "bottom": "leer"},
    "flicken": {"back": "salami", "left": "leer", "right": "leer", "top": "leer", "bottom": "leer"},
    "blase": {f: "blase" for f in (*W, "top")},
    "kern": {**{f: "kern" for f in W}},
    "zottel": {**{f: "zottel" for f in W}},
}
