"""
Kabuto – Texturen: schwarzer Lack mit Goldnieten und roten Fugen, rote Schnürung (Odoshi) auf den Lamellen,
Gold mit Lichtkante, dazu eine erfundene fünfblättrige Blüte als Wappen (Stirnscheibe und Seitenflügel).
"""

# --- Farben: je Material von dunkel nach hell -----------------------------------------------------------------
LACK = {"0": "#14151f", "1": "#232538", "2": "#33364f", "3": "#4b5072", "4": "#7078a0"}
ROT = {"a": "#4e0f1a", "b": "#7a1822", "c": "#a32430", "d": "#c9363a", "e": "#e8604a"}
GOLD = {"v": "#7d4f16", "w": "#b57c22", "x": "#dba834", "y": "#f3cd58", "z": "#fff0a8"}
BLUETE = {"s": "#e39590", "t": "#f2b3a6", "u": "#ffdccf"}
SEIL = {"p": "#8e2218", "q": "#c93f2a", "r": "#ee6a45"}

# --- Schale: gespiegelt, je Fläche einmal aufgezogen ---------------------


def spiegel(halb):
    """'abcd' → 'abcdcba' (Mitte einmal)"""
    return halb + halb[-2::-1]


def texel(rows, palette, size):
    return {"palette": palette, "rows": rows, "texel": size}


def fit(rows, palette):
    return {"palette": palette, "rows": rows, "fit": True}


def benutzt(rows, *paletten):
    """Nur die Farben, die wirklich vorkommen."""
    alle = {k: v for p in paletten for k, v in p.items()}
    return {k: alle[k] for k in sorted(set("".join(rows)) - {"."})}


# breite Seiten: helle Stege (Suji) über glattem Lack, am Fuß jeder Stufe ein rotes Band mit Goldnieten;
# die Mitte liegt unter der Goldrippe, das unterste Viertel hinter dem Reif bzw. in der Stufe darunter
schale = [
    spiegel("222422242"),
    spiegel("222422242"),
    spiegel("bbbybbbyb"),
    spiegel("bbbybbbyb"),
]
oben = [spiegel("3343343"), spiegel("bbybbyb")]
kern = ["3", "2", "2", "b", "b"]
# --- Lamellen: Schnüre in Reihen. Zeile 0 = Lackplatte, letzte Zeile = Goldsaum (schaut nur unten ganz heraus) ---
lamelle = [
    "111",
    "ycc",
    "dbb",
    "xxx",
]
# --- Wappen: Kirschblüte mit vier hellen und vier dunkleren Blättern und Goldmitte, frei erfunden -------
mon = [
    "yyyyyyyyy",
    "ybbbbbbby",
    "ybbuuubby",
    "ybsuuusby",
    "yuuyyyuuy",
    "yuuyeyuuy",
    "xttyyyttx",
    "xbstttsbx",
    "xbbtttbbx",
    "xbbbbbbbx",
    "wwwwwwwww",
]
# auf dem Flügel ist der aufgesetzte Goldwürfel (Spalten 3–5, Zeilen 4–6) die Blütenmitte
fluegel = [
    "ddddddddd",
    "cccuuuccc",
    "cssuuussc",
    "cssuuussc",
    "uuuyyyuuu",
    "uuuyyyuuu",
    "uuuyyyuuu",
    "csstttssc",
    "csstttssc",
    "ccctttccc",
    "bbbbbbbbb",
]

TEXTURES = {
    "schale": fit(schale, benutzt(schale, LACK, ROT, GOLD)),
    "oben": fit(oben, benutzt(oben, LACK, ROT, GOLD)),
    "lack": fit(kern, benutzt(kern, LACK, ROT)),
    "lack_oben": fit(["3"], benutzt(["3"], LACK)),
    "schirm": fit([spiegel("111111111"), spiegel("2x222x222"), spiegel("333333333")], benutzt(["123x"], LACK, GOLD)),
    "dunkel": fit(["a"], benutzt(["a"], ROT)),
    "lamelle": texel(lamelle, benutzt(lamelle, LACK, ROT, GOLD), 0.5625),
    "goldkante": fit(["w"], benutzt(["w"], GOLD)),
    "gold": fit(["y", "x"], benutzt(["yx"], GOLD)),
    "gold_oben": fit(["y"], benutzt(["y"], GOLD)),
    "horn": fit(["yzy", "xyx", "xyx", "wxw"], benutzt(["wxyz"], GOLD)),
    "horn_hinten": fit(["wxw"], benutzt(["wx"], GOLD)),
    "mon": fit(mon, benutzt(mon, ROT, GOLD, BLUETE)),
    "fluegel": fit(fluegel, benutzt(fluegel, ROT, GOLD, BLUETE)),
    "wappen": fit(["yyy", "yey", "yyy"], benutzt(["ye"], ROT, GOLD)),
    "kordel": texel(["rq", "qr"], benutzt(["qr"], SEIL), 0.62),
}

GOLDTEIL = {"all": "gold", "top": "gold_oben", "bottom": "goldkante"}
HORN = {"front": "horn", "back": "horn_hinten", "left": "goldkante", "right": "goldkante", "top": "gold_oben"}

USE = {
    "schale_*": {"all": "oben", "top": "lack_oben", "bottom": "dunkel"},
    "schale_kern": {"all": "lack", "top": "lack_oben", "bottom": "dunkel"},
    "schale_x": {"all": "lack", "left": "schale", "right": "schale", "top": "lack_oben", "bottom": "dunkel"},
    "schale_y": {"all": "lack", "front": "schale", "back": "schale", "top": "lack_oben", "bottom": "dunkel"},
    "reif": GOLDTEIL,
    "rippe": GOLDTEIL,
    "knauf": GOLDTEIL,
    "schirm": {"top": "schirm", "bottom": "dunkel"},
    "schirm_kante": GOLDTEIL,
    "lamelle_*": {"back": "lamelle", "front": "dunkel", "left": "dunkel", "right": "dunkel", "bottom": "goldkante"},
    "fluegel": {"front": "fluegel", "back": "dunkel", "top": "dunkel", "bottom": "dunkel"},
    "fluegel_rand": GOLDTEIL,
    "fluegel_wappen": {"all": "gold", "front": "wappen"},
    "horn_*": HORN,
    "scheibe": {"all": "gold", "front": "mon", "back": "goldkante"},
    "kordel": {"front": "kordel", "left": "kordel", "right": "kordel", "bottom": "kordel"},
    "knoten": {"front": "kordel", "left": "kordel", "right": "kordel", "bottom": "kordel"},
    "quaste": {"front": "kordel", "left": "kordel", "right": "kordel", "bottom": "kordel"},
}

COLORS = {
    "schale_*": "#33364f",
    "schirm": "#33364f",
    "schirm_kante": "#dba834",
    "lamelle_*": "#a32430",
    "fluegel": "#a32430",
    "horn_*": "#dba834",
    "scheibe": "#dba834",
    "kordel": "#c93f2a",
    "knoten": "#c93f2a",
    "quaste": "#c93f2a",
}
