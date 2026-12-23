"""Matter Technikstoff: weiche Verläufe, gesteppte Nähte, eine helle Kante; die Kapseln kommen ohne Bild aus."""
P = {"k": "#14161b", "d": "#22252c", "s": "#2a2d35", "m": "#30333c", "l": "#3d414c", "h": "#555b69", "n": "#6a7181", "o": "#ff6a2b", "p": "#c9481a"}


def pic(rows, pal=P, **more):
    rows = list(rows)
    return {"palette": {k: v for k, v in pal.items() if any(k in r for r in rows)}, "rows": rows, **({"fit": True} | more)}


TEXTURES = {
    "schale": pic(["hhhhhhhhhhhhhhhhhhhh", "mmmmmmmmmmmmmmmmmmmm", "mmnmnmnmmmmmmnmnmnmm", "smmmmmmmmmmmmmmmmmms", "ssmmmmmmmmmmmmmmmmss", "dsssmmmmmmmmmmmmsssd", "ddddssssssssssssdddd"]),
    "mitte": pic(["hhhhhhhhhhhhhh", "lmmmmmmmmmmmml", "lmmmmmmmmmmmml", "mmmmmmmmmmmmmm", "mmmmmmmmmmmmmm", "smmmmmmmmmmmms", "ssmmmmmmmmmmss", "dsssmmmmmmsssd", "ddddddssdddddd"]),
    "grat": pic(["hnnh", "lhhl", "lhhl", "mllm", "mllm", "smms", "dssd"]),
    "seite": pic(["hhhhhhhhhh", "mmmmmmmmmm", "mmmmmmmmmm", "mnmnmnmnmn", "smmmmmmmms", "dddddddddd"]),
    "platte": pic(["hhhhhh", "hlllld", "hlkkld", "hlkkld", "hlllld", "dddddd"]),
    "riemen": pic(["l", "s", "d"]),
    "schnalle": pic(["wwwa", "wkka", "wkka", "aaab"], {"w": "#d3d8e1", "a": "#a9b0bd", "b": "#767d8b", "k": "#191b21"}),
    "rand": pic(["l", "s", "s", "d"]),
}
S = {"left": "riemen", "right": "riemen", "front": "riemen", "back": "riemen"}
RAND = {f: "rand" for f in ("left", "right", "top", "bottom")}
USE = {
    "schale": {"front": "schale"},
    "schale_mitte": {"front": "mitte"},
    "nase": {"front": "rand", "left": "rand", "right": "rand"},
    "kinn": {"front": "rand"},
    "grat": {"front": "grat"},
    "grat_schmal": {"front": "grat"},
    "seite": {"left": "seite", "right": "seite"},
    "seite_platte": {"left": "platte", "right": "platte"},
    "riemen": S,
    "riemen_hinten": S,
    "schnalle*": {"left": "schnalle", "right": "schnalle"},
    "filter": RAND,
    "filter_innen": RAND,
}
