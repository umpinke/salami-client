"""Texturen der Glückslaterne: leuchtendes Papier mit dem Zeichen 福, Seidenbrokat mit Wolken, Jade, Gold, Quasten."""

ROT = {"k": "#6e0f1c", "d": "#8f1723", "m": "#b3202c", "l": "#cf3338", "h": "#e4584f"}
SEIDE = {**ROT, "g": "#e6b84a", "b": "#b98330"}
GOLD = {"k": "#7d5216", "d": "#ae7a26", "m": "#d9a93f", "l": "#f0cb62", "h": "#fff0ac"}
JADE = {"k": "#1f6a55", "d": "#358f70", "m": "#4fae86", "l": "#85d3a9", "h": "#dcf8e4"}
PAPIER = {"r": "#8c1420", "d": "#b31f24", "m": "#d8362f", "o": "#ec4c2c", "g": "#ff8a35", "y": "#ffbe4d", "z": "#ffd05c", "w": "#fff0ae"}


def gespiegelt(haelfte):
    """Rechte Hälfte → ganze Breite, damit links und rechts gleich aussehen."""
    return [z[::-1] + z for z in haelfte]


def glueck():
    """福 (Glück) aus Gold auf rotem Papier, oben hell, unten satter."""
    zeichen = [
        ".#..#####",
        "###......",
        "..#.#####",
        ".#..#...#",
        "###.#####",
        ".#.......",
        ".#..#####",
        ".#..#.#.#",
        ".#..#####",
        ".#..#.#.#",
        ".#..#####",
    ]
    schein = "dmmoooooomd"  # Papier: in der Mitte glüht das Licht durch
    return ["".join(("w" if j < 5 else "z") if z == "#" else schein[j] for z in zeile) for j, zeile in enumerate(zeichen)]


def rippen():
    """Leuchtendes Papier an den Kanten, dunkle Bambusrippen neben dem Zeichen (Spalte 2–9 liegt dahinter)."""
    return [p + "r" + m * 8 + "r" + p for p, m in zip("mogyyygom", "mrrrrrrrm")]


TEXTURES = {
    # Gürtel: Spalte 6–7 liegt neben der Schnalle, 8–10 unter dem Beschlag, unter Zeile 0 und 6 sitzen die Borten
    "seide_vorn": {"palette": SEIDE, "rows": gespiegelt([
        "dddddddddddddddd",
        "mmmmmmmmmmmmggmm",
        "mmmmmmmgmmmgmmgm",
        "mmmmmmggmmmgmgmm",
        "mmmmmmmgmmmgmmmm",
        "mmmmmmmmmmmmbbbb",
        "kkkkkkkkkkkkkkkk"]), "fit": True},
    # hinten verdeckt die Schleife etwa bis Spalte 9 (oben) und 5 (unten)
    "seide_hinten": {"palette": SEIDE, "rows": gespiegelt([
        "dddddddddddddddd",
        "mmmmmmmmmmmgggmm",
        "mmmmmmmmmmgmmmgm",
        "mmmmmmmggmgmgmgm",
        "mmmmmmgmmgmmggmm",
        "mmmmmbbbbbbbbbbb",
        "kkkkkkkkkkkkkkkk"]), "fit": True},
    "borte": {"palette": GOLD, "rows": ["hhllmm", "dddkkk"], "texel": 0.29},
    "gold": {"palette": GOLD, "rows": ["hhhl", "lmmd", "lmmd", "dddk"], "fit": True},
    "muenze": {"palette": {**GOLD, "r": "#8f1723"}, "rows": ["lhhhl", "hmdml", "ldrdm", "mmdmd", "dmddk"], "fit": True},
    "jade": {"palette": JADE, "rows": ["lhl", "lmd", "ddk"], "fit": True},
    "jade_scheibe": {"palette": JADE, "rows": ["lhhll", "hlmmm", "lmmld", "mlmmd", "ddddk"], "fit": True},
    "laterne_zeichen": {"palette": PAPIER, "rows": glueck(), "fit": True},
    "laterne_rippen": {"palette": PAPIER, "rows": rippen(), "fit": True},
    "laterne_rand": {"palette": PAPIER, "rows": ["rddrddrddr"], "fit": True},
    "kordel": {"palette": GOLD, "rows": ["l", "m", "k"], "texel": 0.3},
    "quaste": {"palette": ROT, "rows": ["kdkdk", "lmhml", "mdlmd", "mdlmd"], "fit": True},
    "quaste_unten": {"palette": SEIDE, "rows": ["ggggg", "lmhml", "mdmdm", "mdmdm", "lkmkl"], "fit": True},
    "knoten": {"palette": ROT, "rows": ["hl", "lm", "dk"], "fit": True},
    "schlaufe": {"palette": SEIDE, "rows": ["gggggggg", "lhllllhl", "mlmmmmlm", "mddmmddm", "bbbbbbbb"], "fit": True},
    "schleife_ende": {"palette": SEIDE, "rows": ["kkkkk", "dmdmd"] + ["mlmmd"] * 6 + ["mmgmd", "mgmgd", "mmgmd", "mlmmd", "ggggg", "mlmmd", "ggggg"], "fit": True},
}


def seiten(name, *flaechen):
    return {f: name for f in flaechen or ("front", "back", "left", "right")}


# Verdeckte Flächen bleiben einfarbig, das spart Flächen im Spiel.
USE = {
    "guertel": {"front": "seide_vorn", "back": "seide_hinten"},
    "borte_*": seiten("borte", "front", "back"),
    "schnalle_rahmen": seiten("gold", "front"),
    "schnalle_jade": seiten("jade_scheibe", "front"),
    "schnalle_mitte": seiten("muenze", "front"),
    "beschlag": seiten("muenze", "front"),
    "knebel": seiten("gold", "front"),
    "knebel_perle": seiten("jade", "front", "left", "right"),
    "schleife_knoten": seiten("schlaufe", "back"),
    "schleife_schlaufe": seiten("schlaufe", "back"),
    "schleife_ende": seiten("schleife_ende", "back"),
    "kordel": seiten("kordel", "front", "back", "left"),
    "laterne_knauf": seiten("gold", "front", "left", "back"),
    "laterne_kappe_*": seiten("borte"),
    "laterne_x": seiten("laterne_zeichen", "left", "right"),
    "laterne_y": seiten("laterne_zeichen", "front", "back"),
    "laterne_mitte": seiten("laterne_rippen"),
    "laterne_hoch": seiten("laterne_rand"),
    "quaste_kopf*": seiten("gold"),
    "quaste_oben": seiten("quaste"),
    "quaste_unten": seiten("quaste_unten"),
    "quaste_klein_oben": seiten("quaste", "front", "back", "right"),
    "quaste_klein_unten": seiten("quaste_unten", "front", "back", "right"),
    "knoten_*": seiten("knoten", "front", "back"),
    "ring_*": seiten("jade", "front", "back"),
}
COLORS = {"guertel": "#b3202c", "schleife_*": "#b3202c", "quaste_*oben": "#b3202c", "quaste_*unten": "#a41c28", "knoten_*": "#b3202c",
          "kordel": "#d9a93f", "laterne_x": "#a31a22", "laterne_y": "#a31a22", "laterne_mitte": "#c62a2a", "laterne_hoch": "#a31a22"}
