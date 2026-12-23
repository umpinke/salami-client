"""Pastell von Rosa zu Hellblau, weiche Verläufe in waagrechten Bändern; die Tentakel laufen in Türkis aus."""


def band(*colors):
    return {"palette": dict(zip("abcdef", colors)), "rows": list("abcdef"[: len(colors)]), "fit": True}


S = ("front", "back", "left", "right")
TEXTURES = {
    "rosa": band("#d9a0ee", "#e6a2e6", "#f2a6de", "#fab6e0", "#ffc9e8"),
    "lila": band("#aeaafc", "#b9a2fa", "#c49cf6", "#d09df2"),
    "blau": band("#b5d3ff", "#a6c2ff", "#a5b2fe"),
    "tentakel": band("#f7b3e4", "#dba9f0", "#c0a8f8"),
    "ende": band("#c0a8f8", "#9fbcfb", "#86dcf2", "#a8f5ec"),
    "arm": band("#ffc4ea", "#ffd8f2", "#fff0fa"),
}
USE = {
    "rosa": {f: "rosa" for f in S},
    "lila": {f: "lila" for f in S},
    "blau": {f: "blau" for f in S},
    "tentakel": {f: "tentakel" for f in S},
    "tentakel_ende": {f: "ende" for f in S},
    "mundarm": {f: "arm" for f in S},
}
