"""Mattes Graphit mit heller Kante, dunkles Polster mit Naht, Ring und Pegelbalken in Mint."""
W = {"h": "#5a6272", "m": "#3d434f", "d": "#2b3039", "r": "#a9b1bf", "R": "#767e8d", "l": "#d8dde6"}
L = {"h": "#343842", "m": "#23262e", "d": "#181a20", "k": "#4a505e"}


def pic(rows, pal=W):
    rows = list(rows)
    return {"palette": {k: v for k, v in pal.items() if any(k in r for r in rows)}, "rows": rows, "fit": True}


TEXTURES = {
    "kante": pic(["h", "m", "m", "d"]),
    "naht": pic(["mhkhm"], L),
    "leder": pic(["hhhhhhhhhhhh", "mmmmmmmmmmmm", "kmkmkmkmkmkm", "mmmmmmmmmmmm", "dddddddddddd"], L),
    "metall": pic(["lrR", "rrR", "rRR"]),
    "buegel": pic(["hhhhhhhh", "mmmmmmmm", "dddddddd"]),
}
S = ("front", "back", "left", "right")
USE = {
    # je ein Aussehen für alle Balken einer Schale, sonst werden es mehr als 32 Teile
    "polster*": {f: "naht" for f in ("left", "right", "top", "bottom")},
    "schale*": {f: "kante" for f in ("left", "right", "top", "bottom")},
    "buegel*": {f: "buegel" for f in S},
    "bogen*": {f: "buegel" for f in S},
    "polster_hinten": {f: "leder" for f in S},
    "gabel": {f: "metall" for f in S},
    "schieber": {f: "metall" for f in S},
}
