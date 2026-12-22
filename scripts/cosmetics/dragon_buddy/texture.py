"""Glücksdrachen-Kumpel: rote Rautenschuppen, gerippter Goldbauch, Mähne und Flammen mit Verlauf, Perle in Weißgold."""

RED = {
    "h": "#f47a50",  # Lichtkante
    "l": "#e65238",  # Licht
    "g": "#d63c2e",  # Grundton
    "n": "#b92b2a",  # Schuppenrand
    "m": "#9c2029",  # Schatten
    "d": "#7c1826",  # tiefe Unterkante
    "r": "#ee7356",  # Bäckchen
    "o": "#ffb52e",  # Goldzeichen
    "y": "#ffe07a",
}
GOLD = {
    "a": "#d0641a",
    "b": "#e67f1c",
    "c": "#f69c22",
    "e": "#ffb936",
    "f": "#ffd45c",
    "i": "#ffeb98",
}
CREAM = {"a": "#bd7c34", "b": "#f0cd78", "c": "#fde9ac", "e": "#fff7d6"}
PEARL = {"a": "#dda23c", "b": "#f4cb68", "c": "#ffe8a4", "e": "#fff6d8", "w": "#ffffff"}
EYE = {"k": "#1d1a24", "v": "#3a2230", "o": "#c8641c", "y": "#ffbe3c", "w": "#fffaf0"}
HORN = {"a": "#b98a58", "b": "#d9b985", "c": "#efdcb4", "e": "#fdf5dd"}


def picture(rows, palette, **options):
    used = set("".join(rows))
    return {"palette": {k: v for k, v in palette.items() if k in used}, "rows": rows, **options}


def mirror(rows):
    return [row[::-1] for row in rows]


# Kopfseite, Spalten von vorn nach hinten: vorn oben sitzt das Auge, hinten die Mähne.
CHEEK = [
    "llllll",
    "gggggn",
    "ggggng",
    "gggggn",
    "grrgng",
    "nnnnmn",
]

# Spalte 0 zur Nase bzw. nach vorn; der Glanz vorn liegt unter dem weißen Würfelchen.
EYE_L = [
    "kkkkkk",
    "kwwkkk",
    "kwwkkk",
    "kkkkok",
    "vooyyk",
    "kooyyk",
]

# Raute (um 45° gedreht): Fuß unten rechts, Flammenspitze in der Ecke oben links.
FLAME = ["ifc", "fcb", "cba"]

TEXTURES = {
    # Material: Rautenschuppen
    "schuppen": picture(["nglg", "gngn", "lgng", "gngn"], RED, texel=0.44),
    # Windungen: Lichtkante, Körperringe, dunkle Unterkante
    "ring": picture(["lll", "ggm", "mmd"], RED, texel=0.4),
    "rot": picture(list("hlgn"), RED, fit=True),
    "wange_l": picture(CHEEK, RED, fit=True),
    "wange_r": picture(mirror(CHEEK), RED, fit=True),
    # Goldenes Stirnjuwel; unten steht die Schnauze davor
    "stirn": picture(["lllllllllll", "ggggoyogggg", "ggggnongggg", "gggggnggggg", "ggggggggggg", "ggggggggggg", "ggggggggggg"], RED, fit=True),
    "pfote": picture(["ehe", "gng", "nmn"], {**RED, "e": "#fffaf0"}, fit=True),
    "bauch": picture(["ceeec", "bcccb", "abbba"] * 3, CREAM, fit=True),
    "auge_l": picture(EYE_L, EYE, fit=True),
    "auge_r": picture(mirror(EYE_L), EYE, fit=True),
    "perle": picture(["bccb", "cwea", "ceca", "baaa"], PEARL, fit=True),
    "flamme_l": picture(mirror(FLAME), GOLD, fit=True),
    "flamme_r": picture(FLAME, GOLD, fit=True),
    # Haarsträhnen: Zeile 0 liegt in der Falte, unten sind die Spitzen
    "haar": picture(["abb", "bce", "bef"], GOLD, texel=0.4),
    "gold": picture(list("fcb"), GOLD, fit=True),
    "horn": picture(list("ecb"), HORN, fit=True),
}

FLAMES = {"left": "flamme_l", "right": "flamme_r", "back": "haar", "bottom": "haar", "top": "gold"}


def sides(name, **more):
    return {"front": name, "back": name, "left": name, "right": name, **more}


def shown(name, **more):
    return {"front": name, "left": name, "right": name, "top": name, **more}


USE = {
    "kopf": {"left": "wange_l", "right": "wange_r", "front": "stirn"},
    "schnauze": shown("rot"),
    "nuester": shown("rot"),
    "fuss_*": shown("rot"),
    "ring_*": sides("ring"),
    "ring_ecke": {"left": "rot", "back": "rot"},
    "windung": sides("ring"),
    "rumpf?": {"left": "schuppen", "right": "schuppen", "back": "schuppen"},
    "rumpf3": {"left": "schuppen", "right": "schuppen", "back": "schuppen", "front": "bauch"},
    "schwanz*": sides("schuppen"),
    "arm_*": sides("pfote", top="pfote"),
    "bauch*": {"front": "bauch"},
    "kiefer": {"front": "horn", "left": "horn", "right": "horn"},
    "auge_l": {"front": "auge_l", "left": "auge_l"},
    "auge_r": {"front": "auge_r", "right": "auge_r"},
    "perle": shown("perle"),
    "geweih_*": sides("horn"),
    "maehne": {"back": "haar", "left": "haar", "right": "haar"},
    "flamme": FLAMES,
    "maehne_*": FLAMES,
    "braue_*": shown("gold"),
    "bart*": shown("gold"),
    "quaste*": {"front": "flamme_r", "back": "flamme_l", "top": "gold", "right": "gold"},
}

COLORS = {
    "kopf": "#d63c2e", "schnauze": "#d63c2e", "nuester": "#d63c2e", "fuss_*": "#d63c2e", "ring_*": "#d63c2e",
    "windung": "#d63c2e", "rumpf*": "#d63c2e", "schwanz*": "#d63c2e", "arm_*": "#d63c2e",
    "bauch*": "#f0cd78", "kiefer": "#efdcb4", "perle": "#ffe8a4", "geweih_*": "#efdcb4",
    "maehne*": "#f69c22", "flamme": "#f69c22", "braue_*": "#f69c22", "bart*": "#f69c22", "quaste*": "#f69c22",
}
