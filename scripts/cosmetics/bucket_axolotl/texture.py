"""Eimer-Axolotl: rosige Haut mit Sommersprossen, gefiederte Kiemen, warme Dauben mit Pflaumenreifen, seegrasgrünes Wasser."""
import math

from malen import Bild, verlauf

HAUT, LICHT, KANTE, SCHATTEN, TIEF = "#84bfff", "#badeff", "#dcefff", "#467be2", "#213aa8"
MITTEL = "#67a4fa"
BAUCH, BAUCH_S = "#ffe9e0", "#f3bdb9"
KIEME = "#1c65f1"
WANGE, AUGE, GLANZ = "#ff6f9f", "#1d0f1c", "#fff4ef"
W = ["#4a2030", "#6b3436", "#854a3c", "#9c5a3f", "#b9744c", "#d99a68"]
MINT, MINT_H, MINT_D = "#6fe3c4", "#d6fff0", "#35a98f"


def aus(zeilen, farben):
    return Bild(len(zeilen[0]), len(zeilen)).je(lambda x, y, _: farben.get(zeilen[y][x]))


def haut(b, h, saat=0):
    """Oben hell, unten Schatten, dazwischen vereinzelte Sommersprossen im festen Abstand."""
    def ton(x, y, _):
        t = y / max(1, h - 1)
        if t == 0:
            return LICHT if (x + saat) % 4 else KANTE
        if t > 0.86:
            return SCHATTEN
        if (x * 5 + y * 3 + saat) % 17 == 0:
            return MITTEL
        if t < 0.3 and (x + y + saat) % 3 == 0:
            return LICHT
        return MITTEL if t > 0.66 and (x + y) % 2 else HAUT
    return Bild(b, h).je(ton)


P = {"h": HAUT, "l": LICHT, "k": KANTE, "s": SCHATTEN, "t": TIEF, "m": MITTEL, "b": BAUCH, "c": BAUCH_S, "w": WANGE, "d": "#0d137f"}
gesicht = aus(["lllklllllkll",
               "hkkkhmhhkkkh",
               "hhhhhhmhhhhh",
               "hhhhhhhhhhhh",
               "mhhhhhhhhhhm"], P)
maul = aus(["lhhhhhhhhhhhhhhhl",
            "hwwdhhhhhhhhhdwwh",
            "hwwhdhhhhhhhdhwwh",
            "mhhbbdddddddbbhhm",
            "cbbbbbbbbbbbbbbbc",
            "scccbbbbbbbbbcccs"], P)
kiefer = aus(["lhlhh", "hhhmh", "bbcbb", "ccscc"], P)
oben = aus(["hhmh", "hlhh", "mllh", "lkkl"], P)

G = verlauf(["#6db0ff", "#3388ff", "#1c65f1", "#1332bc", "#0b0c72"], 8)

# Kiemenast wie ein Farnwedel: Fiedern (Ziffer = Ton) mit Luft dazwischen, Spitzen hell, Ansatz dunkel
feder = aus(["..010..",
             "0012100",
             "..121..",
             "0123210",
             "..232..",
             "1234321",
             "..454..",
             "3456543",
             "..676.."], {str(i): f for i, f in enumerate(G)})
saum = aus(["....k....",
            "...klk...",
            "..klmlk..",
            ".klmwmlk.",
            "..lmwml..",
            "klmlwlmlk",
            ".lmlwlml.",
            "klmwwwmlk",
            ".klmwmlk.",
            "..kmwmk..",
            "...lml..."], {"k": "#a8d3ff", "l": "#5fa7ff", "m": "#1753e2", "w": "#4797ff"})

daube = aus(["5425", "4324", "3213", "2102"], {str(i): f for i, f in enumerate(W)})
rand = aus(["453"], {"3": W[3], "4": W[4], "5": W[5]})
reif = aus(["bc", "ad"], {"a": "#4a1f4f", "b": "#7a3a72", "c": "#c07aa4", "d": "#2c1136"})


def welle(x, y, _):
    u, v = x - 4.5, y - 4.5
    if abs(u) + abs(v) > 6.5:
        return None
    r = math.hypot(u, v)
    if r > 4.3 and (x * 5 + y * 3) % 3 == 0:
        return MINT_H
    return (MINT_D, "#4fcfae", MINT, "#4fcfae")[int(r * 1.2 + x / 5) % 4]


S = {"s": "#7a1626", "t": "#b8323a", "u": "#d2504c", "v": "#ffd9c8"}
salami = aus([".ssss.", "suvtus", "stuuvs", "svutus", "suutvs", ".ssss."], S)
blase = aus([".mm.", "mw.m", "m..d", ".dd."], {"m": "#8cf0d6", "w": "#ffffff", "d": MINT})
pfote = aus(["lkllk", "hhhhh", "sksks"], P)
auge = aus(["ga", "ab"], {"g": GLANZ, "a": AUGE, "b": "#4a2040"})

TEXTURES = {n: b.tex(fit=True) for n, b in {
    "gesicht": gesicht, "maul": maul, "kiefer": kiefer, "haut": haut(4, 4), "oben": oben, "feder": feder, "saum": saum, "daube": daube, "rand": rand,
    "reif": reif, "wasser": Bild(10, 10).je(welle), "salami": salami, "blase": blase, "pfote": pfote, "auge": auge}.items()}
TEXTURES["leer"] = {"palette": {"r": KIEME}, "rows": ["."], "fit": True}


def seiten(t, *welche):
    return {f: t for f in welche}


RUND = ("front", "back", "left", "right")
KANTEN = seiten("leer", "left", "right", "top", "bottom")
USE = {
    "kopf": {"front": "gesicht", **seiten("haut", "left", "right", "back"), "top": "oben"},
    "scheitel": {**seiten("haut", *RUND), "top": "oben"},
    "kiefer": {"front": "maul", **seiten("kiefer", "left", "right", "back")},
    "auge": seiten("auge", "front"), "pfote": seiten("pfote", "front", "left", "right", "top"),
    "feder": {**seiten("feder", "front", "back"), **KANTEN},
    "saum": {**seiten("saum", "left", "right"), **seiten("leer", "front", "back", "top", "bottom")},
    "schwanz": seiten("haut", *RUND),
    "daube": {"front": "daube", "top": "rand"}, "boden": {"bottom": "rand"},
    "reif": seiten("reif", *RUND), "buegel": seiten("reif", *RUND), "griff": seiten("rand", *RUND, "top"),
    "wasser": {"top": "wasser", **seiten("leer", *RUND, "bottom")}, "salami": {**seiten("salami", "front", "back"), **KANTEN}, "blase": seiten("blase", *RUND, "top"),
}
