"""Mini-Drohne: glattes Weiß mit heller Ober- und dunkler Unterkante, Display mit weichem Glanz, Augen von Weiß nach Türkis."""
W = {"h": "#ffffff", "m": "#eef0f4", "d": "#d6dbe4", "s": "#bcc4d1"}
D = {"a": "#262d42", "b": "#1a2031", "c": "#121622"}
E = {"w": "#d9ffff", "h": "#8ef7fa", "m": "#4fe9f0", "d": "#2cc9dc"}


def pic(pal, rows):
    return {"palette": {k: v for k, v in pal.items() if any(k in r for r in rows)}, "rows": rows, "fit": True}


TEXTURES = {
    "schale": pic(W, ["h", "m", "m", "m", "m", "d"]),
    "display": pic(D, ["a", "b", "b", "c", "c", "c"]),
    "auge": pic(E, ["wh", "hh", "mm", "mm", "dd"]),
    "motor": pic({**W, "k": "#3b404d"}, ["h", "m", "m", "k", "d"]),
    "rotor": pic({"a": "#5fdfe8", "b": "#565d6d", "c": "#3b404d"}, ["abbbccbbba"]),
}
R = ("front", "back", "left", "right")
USE = {
    "koerper": {f: "schale" for f in R},
    "koerper_breit": {f: "schale" for f in R},
    "display*": {"front": "display"},
    "auge": {"front": "auge"},
    "motor": {f: "motor" for f in R},
    "rotor": {"top": "rotor", "bottom": "rotor"},
}
