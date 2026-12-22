"""Texturen der Kitsune-Maske: weißer Lack mit roten Kabuki-Linien, Goldaugen, Holz innen, gedrehte Kordel."""

WEISS = {"h": "#fffaf0", "w": "#f1ebe0", "s": "#d9cfc1",
         "r": "#c4282c", "g": "#e8b23e", "k": "#1f171c"}
ROT = {"h": "#e0574a", "l": "#cf3a36", "m": "#b82a2d", "d": "#8f1d26", "k": "#6a141f"}
GOLD = {"h": "#fff0b0", "l": "#f0c654", "m": "#d99f34", "d": "#a87024", "k": "#6e4418"}
HOLZ = {"l": "#a5764c", "m": "#8f633f", "d": "#7a5133", "k": "#5e3c26"}


def gespiegelt(zeilen):
    return [z[::-1] for z in zeilen]


def symmetrisch(halb):
    """Linke Bildhälfte (außen → Mitte) → ganzes Bild."""
    return [z + z[::-1] for z in halb]


# Spalte 0 = außen, Spalte 9 = Mitte; ab Spalte 6 liegt der Stirnwulst bzw. die Schnauze davor
STIRN = [
    "hhhhhhhhhh",
    "wwwwwwssss",
    "wwwwwwssss",
    "wwwwwwssss",
    "wwwwwwssss",
    "rwwwwwssss",
    "rrrwwwssss",
    "rrrrrwssss",
    "wwrrrrssss",
    "wwwwwrssss",
    "wwwwwwssss",
]
GESICHT = [
    "wwwwwwssss",
    "wwwwwwssss",
    "wwwwwrssss",
    "wwwwwrrsss",
    "wwwwwrrsss",
    "wwwwwwssss",
    "rrrwwsssss",
    "wwrrwsssss",
    "wwwwwsssss",
    "wwwwwsssss",
    "ssssssssss",
]
# ab hier linke Seite des Spielers: Spalte 0 = innen
SCHLAEFE = [
    "hhhhhh",
    "wwwwww",
    "wwwwww",
    "wrrrrw",
    "rrrwww",
    "wwwwww",
    "wwwwww",
]
WANGE = [
    "wwwwwwwww",
    "wwwwwwrrr",
    "wwwrrrrww",
    "wrrrwwwww",
    "wwwwwwwww",
    "wwwwwwrrw",
    "wwwrrrrww",
    "rrrrwwwww",
]
AUGE = [
    "rrrrrrrr",
    "gkkkkkkg",
    "rgkkkkgr",
    "rrggggrr",
]
WULST = [
    "hhhhrhhhh",
    "wwwrrrwww",
    "wrwrgrwrw",
    "wrrrgrrrw",
    "wwrrrrrww",
    "wwwrrrwww",
    "ssssrssss",
]

TEXTURES = {
    "weiss": {"palette": WEISS, "fit": True, "rows": ["h", "w", "w", "s"]},
    "stirn": {"palette": WEISS, "fit": True, "rows": symmetrisch(STIRN)},
    "gesicht": {"palette": WEISS, "fit": True, "rows": symmetrisch(GESICHT)},
    "wulst": {"palette": WEISS, "fit": True, "rows": WULST},
    "schlaefe_l": {"palette": WEISS, "texel": 0.26, "rows": SCHLAEFE},
    "schlaefe_r": {"palette": WEISS, "texel": 0.26, "rows": gespiegelt(SCHLAEFE)},
    "wange_l": {"palette": WEISS, "fit": True, "rows": WANGE},
    "wange_r": {"palette": WEISS, "fit": True, "rows": gespiegelt(WANGE)},
    "auge_l": {"palette": WEISS, "fit": True, "rows": AUGE},
    "auge_r": {"palette": WEISS, "fit": True, "rows": gespiegelt(AUGE)},
    # Mundlinie: an der Spitze eine Zeile tiefer als an der Schnauze, das ergibt ein Lächeln
    "mund": {"palette": WEISS, "texel": 0.25, "rows": ["h", "w", "r", "w", "s", "s"]},
    "innenohr": {"palette": ROT, "fit": True, "rows": ["mlllm", "mlhlm", "dmmmd"]},
    "holz": {"palette": HOLZ, "texel": 0.4, "rows": [
        "mlmmdmllmd",
        "mlmmdmllmd",
        "mlmmdmllmd",
        "mmmkdmmlmd",
        "mmlmdmmlmd",
        "mmlmdmmlmd",
        "mmlmdlmmmd",
        "mmlmdlmmmd",
    ]},
    "kordel": {"palette": ROT, "texel": 0.35, "rows": ["llmm", "mmdd", "ddmm"]},
    "troddel": {"palette": ROT, "texel": 0.275, "rows": [
        "kkkk", "lmhd", "lmhd", "lmhd", "lmld", "mdlk", "mdlk", "dkmk"]},
    "gold": {"palette": GOLD, "texel": 0.275, "rows": ["lhmm", "lhmm", "kddk", "lhmm"]},
}



def rundum(name, seiten=("front", "back", "left", "right")):
    """Nur die Seiten; Deckel und Boden bleiben einfarbig (spart Flächen)."""
    return {seite: name for seite in seiten}


def lack(vorn="weiss"):
    """Schale der Maske: vorn das Bild, seitlich Lack mit Licht und Schatten, hinten rohes Holz."""
    return {"left": "weiss", "right": "weiss", "front": vorn, "back": "holz"}


USE = {
    "stirn": {"front": "stirn"},
    "gesicht": {"front": "gesicht"},
    "scheitel": lack(),
    "kinn": lack(),
    "innenseite": {"back": "holz"},
    "stirnwulst": {"left": "weiss", "right": "weiss", "front": "wulst"},
    "nasenruecken": rundum("weiss", ("front", "left", "right")),
    "schnauze": rundum("mund", ("front", "left", "right")),
    "schnauzenspitze": rundum("mund", ("front", "left", "right")),
    "auge_links": {"front": "auge_l"},
    "auge_rechts": {"front": "auge_r"},
    "schlaefe_links": lack("schlaefe_l"),
    "schlaefe_rechts": lack("schlaefe_r"),
    "backe_links": lack("schlaefe_l"),  # trifft nur die weiße Ecke oben
    "backe_rechts": lack("schlaefe_r"),
    "wange_links": lack("wange_l"),
    "wange_rechts": lack("wange_r"),
    "ohr_fuss_*": lack(),
    "ohr_mitte_*": lack(),
    "ohr_spitze_*": {"front": "innenohr"},
    "innenohr_*": {"front": "innenohr"},
    "kordel": rundum("kordel"),
    "knoten": rundum("kordel"),
    "schlaufe": rundum("kordel"),
    "band": rundum("kordel"),
    "schnur": rundum("kordel"),
    "troddel": rundum("troddel"),
    "gloeckchen": rundum("gold"),
    "troddelkappe": rundum("gold"),
}

COLORS = {
    "auge_*": "#c4282c",
    "ohr_spitze_*": "#c22f2f",
    "kordel": "#b82a2d",
    "knoten": "#b82a2d",
    "schlaufe": "#b82a2d",
    "band": "#b82a2d",
    "schnur": "#b82a2d",
    "troddel": "#b82a2d",
    "gloeckchen": "#d99f34",
    "troddelkappe": "#d99f34",
}
