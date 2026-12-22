"""Triceratops: blauviolette Schuppenhaut, Kragen mit orange-gelben Augenflecken, geringelte Elfenbeinhörner."""

# ---- Farben
SKIN = {"d": "#393f68", "s": "#4d5a87", "m": "#5d6f9c", "l": "#7485b1", "h": "#94a4cc"}
WARN = {"a": "#b4491f", "b": "#df7429", "o": "#ee9434", "y": "#ffd15a"}
EYE = {"v": "#5b3a86", "k": "#251c3a", "w": "#fff4cf"}
IVORY = {"1": "#fff4d8", "2": "#efdfba", "3": "#d6bd8d", "4": "#b3935f", "5": "#86673f"}
BEAK = {"1": "#c2ab8a", "2": "#a08a6c", "3": "#806a50", "4": "#5c4a39"}
ALL = {**SKIN, **WARN, **EYE}


def tex(palette, rows, texel=None):
    """Nur benutzte Farben; ohne texel wird das Bild auf die Fläche gezogen."""
    used = set("".join(rows))
    out = {"palette": {k: v for k, v in palette.items() if k in used}, "rows": rows}
    if texel:
        out["texel"] = texel
    else:
        out["fit"] = True
    return out


def flip(rows):
    return [row[::-1] for row in rows]


def mirror(rows):
    """Linke Hälfte → ganzes Bild, gerade Breite."""
    return [row + row[::-1] for row in rows]


# ---- Bilder. Seitenflächen sind für links gezeichnet: Spalte 0 = vorn. Gleiche Nachbarzeilen und -spalten liegen
# unter dem Rand oder einer Nachbarplatte und werden zusammengefasst (spart Flächen).
CHEEK = [  # Backenfleck, vorn und hinten gleich, passt deshalb auf beide Seiten
    "hlmlmlh",
    "lmbobml",
    "mboyobm",
    "smbobms",
    "dsdsdsd",
]
SNOUT = [
    "lhlml",
    "mkkms",
    "sksds",
]
SIDE_EYE = [  # die obere Hälfte steckt unter dem Brauenwulst
    "yykyy",
    "yykyy",
    "bokob",
]
CROWN = mirror([  # Zeile 0 = hinten
    "smls",
    "mlmo",
    "lmoy",
    "mlso",
    "lmls",
    "mlmo",
    "lmoy",
    "mlso",
    "lmls",
    "smlm",
])
BROW_FRONT = mirror([  # Raubtierauge unter dem Brauenwulst, wickelt sich um die Ecke
    "kkkkkkssss",
    "kkkkkkssss",
    "yykyyksssd",
    "bokobksssd",
])
NECK = [  # ruhig: versetzte Schuppen und ein heller Rückenkamm, die Augenflecken daneben sollen wirken
    "lsllhllsl",
    "msmmlmmsm",
    "llslhlsll",
    "mmsmlmsmm",
    "lsllhllsl",
    "msmmlmmsm",
    "mmsmlmsmm",
    "ssdsssdss",
]
SPOT = [  # Augenfleck auf dem Kragen, Zeile 0 = Außenrand
    "abbyyybba",
    "abbyyybba",
    "abyvvvyba",
    "byvkkkvyb",
    "byvkwkvyb",
    "byvkkkvyb",
    "abyvvvyba",
    "aabyyybaa",
    "aabyyybaa",
]
FLAME = [
    "bbyyybb",
    "bbyyybb",
    "bboyobb",
    "bboyobb",
    "aabobaa",
    "aabobaa",
    "aabobaa",
]
SPOT_BACK = [
    "sloools",
    "sloools",
    "moykyom",
    "moyyyom",
    "smbobms",
    "ssmmmss",
    "ssmmmss",
]
FLAME_BACK = [
    "ssmlmss",
    "ssmlmss",
    "sslylss",
    "sslolss",
    "ssmbmss",
    "ssmbmss",
]

TEXTURES = {
    "schuppen": tex(SKIN, ["lmlm", "msms", "mlml", "smsm"], 1),
    "rand": tex(SKIN, ["sm", "ms"], 1.6),
    "wange": tex(ALL, CHEEK),
    "nase_l": tex(ALL, SNOUT),
    "nase_r": tex(ALL, flip(SNOUT)),
    "auge": tex(ALL, SIDE_EYE),
    "blick": tex(ALL, BROW_FRONT),
    "scheitel": tex(ALL, CROWN),
    "nacken": tex(ALL, NECK),
    "fleck": tex(ALL, SPOT),
    "flamme": tex(ALL, FLAME),
    "fleck_h": tex(ALL, SPOT_BACK),
    "flamme_h": tex(ALL, FLAME_BACK),
    "horn": tex(IVORY, ["2", "1", "3", "2", "4"]),
    "schnabel": tex(BEAK, ["121", "232", "343"]),
    "kante": tex(SKIN, ["s"]),
}


def sides(name, **more):
    return {**{side: name for side in ("front", "back", "left", "right")}, **more}


#: ohne Rückseite: dort liegt überall ein anderer Würfel davor
SCALES = {side: "schuppen" for side in ("front", "left", "right", "top")}
PLATE = {side: "kante" for side in ("left", "right", "top", "bottom")}
USE = {
    "braue": SCALES,
    "schirm_ruecken": SCALES,
    "kappe": {"front": "blick", "left": "schuppen", "right": "schuppen"},
    "kappe_oben": {"left": "schuppen", "right": "schuppen", "top": "scheitel"},
    "schlaefe": {"front": "schuppen", "left": "wange", "right": "wange"},
    "schirm": {"top": "schuppen", "left": "nase_l", "right": "nase_r"},
    "auge": {"left": "auge", "right": "auge"},
    "nacken": {"back": "nacken", "left": "kante", "right": "kante", "top": "schuppen"},
    "platte": {**PLATE, "front": "fleck", "back": "flamme_h"},
    "platte_zwischen": {**PLATE, "front": "flamme", "back": "fleck_h"},
    "rand": "rand",
    "schnabel*": {side: "schnabel" for side in ("front", "left", "right")},
    "horn_*": sides("horn"),
    "nasenhorn*": sides("horn"),
    "horn_ende": {},
    "nasenhorn_ende": {},
}

COLORS = {
    "*": SKIN["m"],
    "platte*": WARN["b"],
    "auge": EYE["k"],
    "zacke": IVORY["2"],
    "horn_*": IVORY["2"],
    "nasenhorn*": IVORY["2"],
    "*_ende": IVORY["5"],
    "schnabel*": BEAK["2"],
}
