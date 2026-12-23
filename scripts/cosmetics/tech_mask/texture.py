"""Matter Technikstoff: weiche Verläufe, gesteppte Nähte, eine helle Kante; Kapseln mit Schlitzen und orangem Ring."""
import math

P = {"k": "#14161b", "d": "#22252c", "s": "#2a2d35", "m": "#30333c", "l": "#3d414c", "h": "#555b69", "n": "#6a7181", "o": "#ff6a2b", "p": "#c9481a"}


def pic(rows, pal=P, **more):
    rows = list(rows)
    return {"palette": {k: v for k, v in pal.items() if any(k in r for r in rows)}, "rows": rows, **({"fit": True} | more)}


def scheibe(n=15):
    rows, mid = [], (n - 1) / 2
    for y in range(n):
        row = ""
        for x in range(n):
            d = math.hypot(x - mid, y - mid)
            if d > 7.4:
                row += "."
            elif d > 6.2:
                row += "h" if y < mid else "l"
            elif d > 5.2:
                row += "o" if y < mid + 2 else "p"
            elif d > 4.5:
                row += "k"
            else:
                row += "l" if y % 2 else "k"
        rows.append(row)
    return rows


TEXTURES = {
    "schale": pic(["hhhhhhhhhhhhhhhhhhhh", "mmmmmmmmmmmmmmmmmmmm", "mmnmnmnmmmmmmnmnmnmm", "smmmmmmmmmmmmmmmmmms", "ssmmmmmmmmmmmmmmmmss", "dsssmmmmmmmmmmmmsssd", "ddddssssssssssssdddd"]),
    "mitte": pic(["hhhhhhhhhhhhhh", "lmmmmmmmmmmmml", "lmmmmmmmmmmmml", "mmmmmmmmmmmmmm", "mmmmmmmmmmmmmm", "smmmmmmmmmmmms", "ssmmmmmmmmmmss", "dsssmmmmmmsssd", "ddddddssdddddd"]),
    "grat": pic(["hnnh", "lhhl", "lhhl", "mllm", "mllm", "smms", "dssd"]),
    "seite": pic(["hhhhhhhhhh", "mmmmmmmmmm", "mmmmmmmmmm", "mnmnmnmnmn", "smmmmmmmms", "dddddddddd"]),
    "platte": pic(["hhhhhh", "hlllld", "hlkkld", "hlkkld", "hlllld", "dddddd"]),
    "riemen": pic(["l", "s", "d"]),
    "schnalle": pic(["wwwa", "wkka", "wkka", "aaab"], {"w": "#d3d8e1", "a": "#a9b0bd", "b": "#767d8b", "k": "#191b21"}),
    "rand": pic(["l", "s", "s", "d"]),
    "scheibe": pic(scheibe()),
    "leer": {"palette": {"k": "#000000"}, "rows": ["."], "fit": True},
}
S = {"left": "riemen", "right": "riemen", "front": "riemen", "back": "riemen"}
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
    "filter": {f: "rand" for f in ("left", "right", "top", "bottom")},
    "filter_scheibe": {"all": "leer", "front": "scheibe"},
}
