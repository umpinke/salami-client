"""Löwentanz: rote Seide mit goldenen Glückswolken, cremefarbenes Fell in Strähnen, hinten eine Tafel mit 吉 (Glück)."""

import math

RED = {"a": "#8f141d", "b": "#b51f25", "r": "#d42a2c", "h": "#ea4d3f"}
GOLD = {"o": "#b06a18", "g": "#d98f1f", "y": "#f6b32e", "l": "#ffdc74"}
TEAL = {"t": "#0f7a77", "T": "#17a398", "c": "#4fd3bf"}
FUR = {"1": "#d9ae68", "2": "#ead3a8", "3": "#f7e8cb", "4": "#fff8ea"}
SILK = {**RED, **GOLD, **TEAL}


def picture(rows, palette, **options):
    used = set("".join(rows))
    return {"palette": {k: v for k, v in palette.items() if k in used}, "rows": rows, **options}


def mirror(rows):
    return [row[::-1] for row in rows]


def mane(size=9, bare=3.2):
    """Mähnenplatte: Strähnen laufen von der Mitte weg, die Ecken werden golden. Die Mitte (verdeckt) bleibt leer."""
    half = (size - 1) / 2
    rows = []
    for r in range(size):
        line = ""
        for c in range(size):
            x, y = c - half, r - half
            far = math.hypot(x, y)
            strand = int(min(abs(x), abs(y))) % 2 == 0
            line += "." if far < bare else "1" if far > half * 1.3 else "2" if far > half * 1.1 else "4" if strand else "3"
        rows.append(line)
    return rows


# Wange von vorn (Spalte 0) nach hinten: Glückswolke, deren Schweif unter die Mähne zieht. Die letzten Spalten
# sind verdeckt und deshalb gleich (das spart Flächen).
CHEEK = [
    "bbbbbbbbbbbb",
    "rrryyyrrrrrr",
    "rrycccyrrrrr",
    "rycTTTcyyyyy",
    "ycTyyyTccccc",
    "yTyTTTyTTTTT",
    "yTyTyyTtTTTT",
    "yttytttttttt",
    "ryyyyyyyyyyy",
    "bbbbbbbbbbbb",
    "lrllrllrllll",
    "yyyyyyyyyyyy",
]

# Rückentafel mit dem Zeichen 吉 (Glück)
PLAQUE = [
    "lllllllllllll",
    "ybbbbbbbbbbby",
    "ybrrrrlrrrrby",
    "ybrlllllllrby",
    "ybrbbbybbbbby",
    "ybrryyyyyrrby",
    "ybrrbbbbbbrby",
    "ybrryyyyyrrby",
    "ybrrybbbybrby",
    "ybrrgggggbrby",
    "ybrrrbbbbbrby",
    "ybbbbbbbbbbby",
    "ggggggggggggg",
]

# Lange Strähnen: gleiche Zeilen untereinander werden im Spiel zu einer Fläche.
STRANDS = ["44344434"] + ["43424342"] * 2 + ["42434243"] * 4 + ["33424324"] * 5

TEXTURES = {
    "wange_l": picture(CHEEK, SILK, fit=True),
    "wange_r": picture(mirror(CHEEK), SILK, fit=True),
    "tafel": picture(PLAQUE, SILK, fit=True),
    "seide": picture(["rrbr", "ybrb", "rrbr", "bryb"], SILK, texel=1.42),
    "borte": picture(["l" * 22, "ryyr" * 5 + "ry", "b" * 22], SILK, fit=True),
    "rachen": picture(["c", "b", "b", "a"], {"a": "#8c2f48", "b": "#b8485f", "c": "#d9687c"}, fit=True),
    "maehne": picture(mane(), FUR, fit=True),
    "fell": picture(STRANDS, FUR, texel=0.6),
    "zottel": picture(["434", "342", "421"], FUR, fit=True),
    "ohr": picture(["43434", "3ppp3", "4pqp4", "3ppp3", "23232"], {**FUR, "p": "#f58fa8", "q": "#e0607f"}, fit=True),
    "pupille": picture(["kkkkk", "kwwkk", "kwwkk", "kkkvk", "kkvvk"], {"k": "#1c1822", "w": "#ffffff", "v": "#3f5f9e"}, fit=True),
    "gold": picture(["l", "y", "y", "g"], GOLD, fit=True),
    "horn": picture(["y", "c", "T", "t", "c", "T", "t"], {**TEAL, **GOLD}, fit=True),
    "tuerkis": picture(["TccT", "TTTT", "tTTt"], TEAL, fit=True),
    "spiegel": picture(["sswws", "swwsm", "wwsmm", "wsmmw", "smmws"], {"s": "#cfe0ea", "w": "#ffffff", "m": "#9fb6c6"}, fit=True),
    "pompon": picture(["hp", "pq"], {"h": "#ff9ab6", "p": "#f0628a", "q": "#d44a76"}, fit=True),
}


def faces(texture, names):
    return {face: texture for face in names.split()}


USE = {
    "haube_seite_l": {"left": "wange_l"},
    "haube_seite_r": {"right": "wange_r"},
    "haube_oben": faces("seide", "left right"),
    "haube_kuppe": {"top": "seide"},
    "oberlippe": {"front": "borte", "bottom": "rachen"},
    "unterkiefer": {"front": "borte", "top": "rachen"},
    "ruecken": {"back": "tafel"},
    "maehne_vorn": {"back": "maehne"},
    "maulfell_l": faces("fell", "front left"),
    "maulfell_r": faces("fell", "front right"),
    "lippenfell": faces("fell", "front left"),
    "horn_sockel": faces("fell", "front left"),
    "braue_*": faces("fell", "front top"),
    "zottel_wange_*": {"front": "zottel"},
    "bart*": {"front": "zottel"},
    "ohr_*": {"front": "ohr"},
    "pupille_*": {"front": "pupille"},
    "augenring_*": faces("gold", "front left right"),
    "nasenfluegel_*": faces("gold", "front left right"),
    "spiegel_rahmen": faces("gold", "front left right"),
    "horn_spitze": faces("gold", "front back left right"),
    "horn_mitte": faces("horn", "front back left right"),
    "nase": {"front": "tuerkis"},
    "nase_breit": {"front": "tuerkis"},
    "lid_*": {"front": "tuerkis"},
    "spiegel": {"front": "spiegel"},
    "pompon_wange*": faces("pompon", "front left right"),
    "pompon_scheitel*": faces("pompon", "back left right top"),
}

COLORS = {
    "maehne_vorn": "#f3dfbb",
    "zottel_wange_*": "#f3dfbb",
    "bart*": "#f3dfbb",
    "braue_*": "#f7e8cb",
    "ohr*": "#f3dfbb",
    "lippenfell": "#f7e8cb",
    "maulfell_*": "#f7e8cb",
    "horn_sockel": "#f7e8cb",
}
