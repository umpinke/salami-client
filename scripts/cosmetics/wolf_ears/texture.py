"""Fell im Verlauf: unten hell, zur Spitze fast schwarz; die Ohrmuschel hinten Fell, vorn altrosa."""


def pic(rows, pal):
    return {"palette": {k: v for k, v in pal.items() if any(k in r for r in rows)}, "rows": rows, "fit": True}


F = {"a": "#22242a", "b": "#2e3138", "c": "#3b3f48", "d": "#4a4e58", "e": "#5b606b", "f": "#6c717d"}
TEXTURES = {
    "fell": pic(["cdc", "ddc", "ded", "eed", "eed", "fee"], F),
    "dunkel": pic(["bbb", "ccb"], F),
    "spitze": pic(["a", "b"], F),
    "hinten": pic(["ddcdd", "deded"], F),
    "flaum": pic(["a", "b", "c", "c"], {"a": "#e6e8ee", "b": "#cfd3dc", "c": "#a9aebb"}),
    "ring": pic(["wmd"], {"w": "#ffffff", "m": "#c9cfda", "d": "#858d9c"}),
}
S = ("front", "back", "left", "right")
USE = {
    "rand": {f: "fell" for f in S},
    "rand_mitte": {f: "dunkel" for f in S},
    "rand_spitze": {f: "spitze" for f in S},
    "muschel": {"back": "hinten"},
    "flaum": {"front": "flaum"},
    "ring": {f: "ring" for f in S},
}
