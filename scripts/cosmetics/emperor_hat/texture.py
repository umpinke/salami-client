"""Texturen der Kaiserkrone: Lackbrett mit Golddrachen, Kappe mit Goldrippen, Reif mit Steinen, Perlenschnüre."""

GOLD = {"k": "#7d5218", "d": "#ab7726", "g": "#d9a63a", "l": "#f0ca62", "h": "#fff0b0"}
LACK = {"s": "#211c2a", "b": "#2e2838", "a": "#453c54"}  # Schatten, Grund, Glanzkante
ROT = {"n": "#6f1220", "r": "#a31d2b", "o": "#c93340", "p": "#f0807a"}
JADE = {"t": "#256e56", "j": "#46ad83", "i": "#7fd8ae", "e": "#d6ffe8"}
PERLE = {"w": "#fff8e6", "v": "#d3c4a4"}
ALLE = {**GOLD, **LACK, **ROT, **JADE, **PERLE}


def bild(rows, **optionen):
    """Textur mit genau den Farben, die im Bild vorkommen; ohne texel wird sie auf die Fläche gezogen."""
    benutzt = set("".join(rows)) - {"."}
    if "texel" not in optionen:
        optionen["fit"] = True
    return {"palette": {z: ALLE[z] for z in ALLE if z in benutzt} or {"b": LACK["b"]}, "rows": rows, **optionen}


# Brett von oben, unterste Zeile = vorn. Punkte sind Lack: schmaler Golddrache mit roter Mähne, Kopf und Perle vorn.
DRACHE = [
    "....o....",
    "....lo...",
    ".....go..",
    ".....lg..",
    ".....lgd.",
    "...lllgd.",
    ".olggggd.",
    ".lgdddd..",
    "olg......",
    ".lgg.....",
    ".dlgglll.",
    "..dddggg.",
    ".....dlgd",
    "h.....lgd",
    ".h...lgdh",
    ".hhlggdh.",
    "oglggglgo",
    ".ogsgsgo.",
    "d.lgggl.d",
    ".d.lgl.d.",
    "....i....",
]
# Rahmenstreifen: rote Linie im Lack, goldene Ecken
BRETT = ["b" * 13, "bgg" + "r" * 7 + "ggb", *["b" + rand + z.replace(".", "s") + rand + "b" for z, rand in zip(DRACHE, "g" + "r" * 19 + "g")],
         "bgg" + "r" * 7 + "ggb", "b" * 13]

TEXTURES = {
    "brett": bild(BRETT),
    "brett_unten": bild(["nnnnnnn", "nrrgrrn", "nrglgrn", "nrrgrrn", *["nrrrrrn"] * 6, "nrrgrrn", "nrglgrn", "nrrgrrn", "nnnnnnn"]),
    # Perlen mit Lücke; die oberste Zeile steckt im Rahmen
    "schnur": bild(["g", "g", ".", "w", ".", "j", "j", ".", "w", ".", "o", "o", "."], texel=0.5),
    "leer": bild(["."]),
    "endperle": bild(["l", "d"]),
    "jadeperle": bild(["ei", "jt"]),
    "gold": bild(["h", "g", "d"]),
    "rahmen": bild(["l" * 19, "ggkggkggoooggkggkgg", "d" * 19]),
    "reif": bild(["l" * 13, "ggogggjgggogg", "d" * 13]),
    "kappe": bild(["aaaaaaaaaaaaaaaaa", "gbbbgbbbgbbbgbbbg", "gbbbgbbbgbbbgbbbg", "gbbbgbbbgbbbgbbbg", "dsssdsssdsssdsssd"]),
    "kappe_oben": bild(["l", "b", "s"]),
    "blume": bild(["dgggd", "glolg", "gohog", "dgogd", "kdddk"]),
    "stirn": bild(["dllllld", "lgdddgd", "ldgggdd", "ldgggdd", "ldgggdd", "lgdddgd", "ddkkkdd"]),
    "juwel": bild(["pon", "orn", "rnn"]),
    "faeden": bild(["lgl", "oro", "oro", "oro"]),
    "kordel": bild(["o", "n"], texel=0.75),
}
RUNDUM = ("front", "back", "left", "right")


def seiten(name, **rest):
    return {**{f: name for f in RUNDUM}, **rest}


USE = {
    "brett": seiten("leer", top="brett"),
    "brett_unten": {"bottom": "brett_unten", "top": "leer"},
    "rahmen_vorn": {"front": "rahmen", "back": "gold", "left": "leer", "right": "leer"},
    "rahmen_hinten": {"back": "rahmen", "front": "gold", "left": "leer", "right": "leer"},
    "rahmen_seite_*": seiten("gold", front="leer", back="leer"),
    "brettecke": seiten("gold"),
    "perlenschnur_*": seiten("schnur", top="leer", bottom="leer"),
    "endperle_*": seiten("endperle"),
    "reif": seiten("reif"),
    "kappe": seiten("kappe", bottom="leer"),
    "kappe_oben": seiten("kappe_oben", bottom="leer"),
    "stuetze": seiten("gold", top="leer", bottom="leer"),
    "stirnplatte": {"front": "stirn", "back": "leer"},
    "stirnjuwel": {"front": "juwel", "back": "leer"},
    "haarnadel": seiten("gold", left="leer", right="leer"),
    "rosette_l": {"left": "blume", "right": "leer"},
    "rosette_r": {"right": "blume", "left": "leer"},
    "nadelknauf_l": seiten("gold", left="juwel"),
    "nadelknauf_r": seiten("gold", right="juwel"),
    "kordel_*": seiten("kordel", top="leer", bottom="leer"),
    "jadeperle_*": seiten("jadeperle"),
    "quaste_*": seiten("faeden"),
}

COLORS = {
    "brett": "#3a2430",
    "brett_unten": "#a31d2b",
    "kappe": "#2e2838",
    "kappe_oben": "#2e2838",
    "reif": "#d9a63a",
    "rahmen_*": "#d9a63a",
    "brettecke": "#d9a63a",
    "stuetze": "#ab7726",
    "haarnadel": "#e4b84e",
    "nadelknauf_*": "#d9a63a",
    "quastenkopf_*": "#d9a63a",
    "rosette_*": "#ab7726",
    "stirnplatte": "#d9a63a",
    "stirnjuwel": "#c93340",
    "perlenschnur_*": "#e2d8be",
    "endperle_*": "#d9a63a",
    "jadeperle_*": "#46ad83",
    "kordel_*": "#a31d2b",
    "quaste_*": "#b82836",
}
