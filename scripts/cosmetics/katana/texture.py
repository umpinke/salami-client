"""Texturen der Katana: Rautenwicklung, Lack mit Kirschblütenzweig, Eisen mit Gold, gewebter Obi."""

LACK = {"k": "#4d0c18", "d": "#6e1322", "m": "#8e1c2a", "l": "#ab2b38", "g": "#e88a80",
        "z": "#c8963c", "p": "#f2a9bd", "w": "#ffe2ea", "c": "#f4cf5a"}
GOLD = {"k": "#7a551c", "d": "#a87a2c", "m": "#cfa349", "l": "#edcb6b", "h": "#fff1b8"}
EISEN = {"k": "#26242d", "m": "#3c3a44", "l": "#5a5766", "d": "#a87a2c", "g": "#dcb04f", "h": "#fbe08c"}
INDIGO = {"k": "#1d2044", "m": "#2d3158", "b": "#5464b0", "w": "#dfe3f2", "g": "#d9ae52", "r": "#c23b3f"}


def leinwand(breite, zeilen):
    """Waagrechte Streifen, ein Zeichen je Zeile."""
    return [[z] * breite for z in zeilen]


def setze(bild, x, y, muster):
    """Muster (Leerzeichen = lassen) mit der linken oberen Ecke auf x, y setzen."""
    for j, zeile in enumerate(muster):
        for i, zeichen in enumerate(zeile):
            if zeichen != " ":
                bild[y + j][x + i] = zeichen


def fertig(bild):
    return ["".join(z) for z in bild]


BLUETE = [" w w ", "wwpww", "wpcpw", " ppp ", "  w  "]
KNOSPE = ["wp"]

LACK_ZEILEN = "lgmmmmk"  # Kante, Glanzstreifen, Lack, Schatten


def saya_mitte():
    b = leinwand(32, LACK_ZEILEN)
    for x, y in [(4, 6), (5, 6), (6, 5), (7, 5), (12, 5), (13, 5), (14, 4), (15, 4), (16, 4), (17, 5), (18, 5), (24, 4), (25, 4), (26, 3), (16, 3), (17, 2)]:
        b[y][x] = "z"
    setze(b, 8, 2, BLUETE)
    setze(b, 19, 2, BLUETE)
    setze(b, 14, 6, KNOSPE)
    setze(b, 26, 2, KNOSPE)
    return fertig(b)


def saya_vorn():
    b = leinwand(20, LACK_ZEILEN)  # sichtbar etwa Spalte 3–16
    for x, y in [(3, 6), (4, 6), (5, 5), (11, 5), (12, 4), (13, 4), (14, 3)]:
        b[y][x] = "z"
    setze(b, 6, 2, BLUETE)
    setze(b, 13, 5, KNOSPE)
    return fertig(b)


def saya_hinten():
    b = leinwand(32, LACK_ZEILEN)  # Ring über Spalte 15–16, Endkappe ab 28
    for x, y in [(4, 4), (5, 4), (6, 5), (12, 4), (13, 3)]:
        b[y][x] = "z"
    setze(b, 7, 2, BLUETE)
    setze(b, 19, 3, KNOSPE)
    return fertig(b)


def rauten():
    """Vier Rauten Rochenhaut zwischen gekreuzten Bändern, spiegelgleich für beide Seiten."""
    raute = ["bbwbb", "bwwwb", "wwwww", "bwwwb", "bbhbb"]
    trenner = "aabkk"  # Band: oben im Licht, unten im Schatten
    return [trenner[j].join([raute[j]] * 4) for j in range(5)]


def rauten_oben():
    """Gleiche Teilung quer: hier sitzen die Rauten zwischen denen der Seiten."""
    return [{4: "bwb", 5: "www", 0: "bwb"}.get(j % 6, "aba") for j in range(23)]


def obi():
    """Schuppenmuster (Uroko) mit Goldkante, um die rote Kordel (über Zeile 3–4) gespiegelt; Spalte 10 ist die Mitte."""
    muster = ["gggg", "mmbm", "mbbb", "mbbb", "mbbb", "mbbb", "mmbm", "gggg"]
    return [(z * 6)[:21] for z in muster]


TEXTURES = {
    "tsuka": {"palette": {"b": "#2c2a3c", "a": "#454160", "k": "#1b1a27", "w": "#f3ead2", "h": "#cdbd98"}, "rows": rauten(), "fit": True},
    "tsuka_oben": {"palette": {"b": "#2c2a3c", "a": "#454160", "w": "#e6dabb"}, "rows": rauten_oben(), "fit": True},
    "saya_mitte": {"palette": LACK, "rows": saya_mitte(), "fit": True},
    "saya_vorn": {"palette": LACK, "rows": saya_vorn(), "fit": True},
    "saya_hinten": {"palette": LACK, "rows": saya_hinten(), "fit": True},
    "saya_glatt": {"palette": LACK, "rows": list(LACK_ZEILEN), "fit": True},
    "saya_oben": {"palette": LACK, "rows": ["mlglm"], "fit": True},
    "gold": {"palette": GOLD, "rows": ["hhhl", "lmmd", "lmmd", "dddk"], "fit": True},
    "gold_mon": {"palette": {**GOLD, "r": "#8e1c2a", "p": "#f2a9bd", "w": "#ffe2ea", "c": "#f4cf5a"}, "rows": [
        "hhhhhhl", "lrwrwrd", "lwwpwwd", "lwpcpwd", "lrppprd", "lrrwrrd", "dddddkk"], "fit": True},
    "tsuba": {"palette": EISEN, "rows": ["dhhhd", "glmlg", "gmhmg"] + ["lmmmm"] * 8 + ["gmdmg", "gkmkg", "ddgdd"], "fit": True},
    "obi": {"palette": INDIGO, "rows": obi(), "fit": True},
    "obi_seite": {"palette": INDIGO, "rows": ["g", "b", "m", "m", "m", "m", "k", "g"], "fit": True},
    "obi_ende": {"palette": INDIGO, "rows": ["kkkkk", "mmmmm", "mmmmm", "mmbmm", "mbwbm", "mbwbm", "mmbmm", "mmmmm", "rrrrr", "ggggg", "ggggg"], "fit": True},
    "kordel": {"palette": {"l": "#f2e0ab", "m": "#dfc78a", "d": "#a88b50"}, "rows": ["l", "d"], "texel": 0.4},
    "straehnen": {"palette": {"l": "#f7e8b9", "m": "#dfc78a", "d": "#a88b50"}, "rows": ["lllll", "mdmdm", "mdmdm", "dmdmd"], "fit": True},
    "kordel_rot": {"palette": {"l": "#e0605c", "m": "#c23b3f", "d": "#8a2230"}, "rows": ["l", "m", "d"], "fit": True},
}

SAYA = {"top": "saya_oben", "right": "saya_glatt"}
RUNDUM = {"left": "gold", "right": "gold", "top": "gold"}
USE = {
    "obi": {"front": "obi", "back": "obi", "left": "obi_seite", "right": "obi_seite"},
    "obi_knoten": {"front": "obi_seite", "left": "obi_seite", "right": "obi_seite"},
    "obi_ende": {"front": "obi_ende"},
    "obi_kordel": {"front": "kordel_rot", "back": "kordel_rot"},
    "obi_knoten_band": {"front": "kordel_rot"},
    "sageo": "kordel",
    "sageo_knoten": "kordel",
    "sageo_wicklung": {"left": "straehnen", "right": "kordel", "top": "kordel", "bottom": "kordel"},
    "quaste_knoten": "kordel",
    "quaste_kordel": "kordel",
    "quaste": {"front": "straehnen", "back": "straehnen", "left": "straehnen", "right": "straehnen"},
    "saya_vorn": {"left": "saya_vorn", **SAYA},
    "saya_mitte": {"left": "saya_mitte", **SAYA},
    "saya_hinten": {"left": "saya_hinten", **SAYA},
    "koiguchi": RUNDUM,
    "saya_ring": RUNDUM,
    "kojiri": {**RUNDUM, "back": "gold_mon"},
    "fuchi": RUNDUM,
    "kashira": {**RUNDUM, "front": "gold_mon"},
    "tsuba_*": {"front": "tsuba", "back": "tsuba"},
    "tsuka": {"left": "tsuka", "right": "tsuka", "top": "tsuka_oben"},
}
COLORS = {"tsuka": "#3a3748", "saya_*": "#8e1c2a", "sageo*": "#dfc78a", "quaste*": "#dfc78a"}
