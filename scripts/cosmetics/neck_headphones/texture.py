"""Mattes Sandweiß, braunes Leder mit Naht, Kupferring um eine gebürstete Scheibe."""
import math

W = {"h": "#f3ebdf", "m": "#ddd2c2", "d": "#c2b5a2", "s": "#a3957f", "r": "#d9986a", "R": "#a5683f", "l": "#eac09c", "k": "#4a3f38", "g": "#5c5048", "f": "#6d6056"}
L = {"h": "#926c56", "m": "#6f5040", "d": "#553b2f", "k": "#3d2a21"}


def pic(rows, pal=W):
    rows = list(rows)
    return {"palette": {k: v for k, v in pal.items() if any(k in r for r in rows)}, "rows": rows, "fit": True}


def scheibe(n=18):
    rows, mid = [], (n - 1) / 2
    for y in range(n):
        row = ""
        for x in range(n):
            dx, dy = x - mid, y - mid
            d = math.hypot(dx, dy)
            if d > 8.9:
                row += "."
            elif d > 7.3:
                row += "h" if dy < -2 else "m" if dy < 4 else "d"
            elif d > 6.1:
                row += "l" if dx - dy > 5 else "R" if dx - dy < -5 else "r"
            elif d > 1.7:
                # Glanzstreifen wie auf gedrehtem Metall
                a = abs(math.sin(math.atan2(dy, dx) - 0.7))
                row += "f" if a < 0.3 else "g" if a < 0.65 else "k"
            else:
                row += "r"
        rows.append(row)
    return rows


TEXTURES = {
    "kante": pic(["h", "m", "m", "d"]),
    "scheibe": pic(scheibe()),
    "leer": {"palette": {"k": "#000000"}, "rows": ["."], "fit": True},
    "naht": pic(["mhkhm"], L),
    "leder": pic(["hhhhhhhhhhhh", "mmmmmmmmmmmm", "kmkmkmkmkmkm", "mmmmmmmmmmmm", "dddddddddddd"], L),
    "kupfer": pic(["lrR", "rrR", "rRR"]),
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
    "gabel": {f: "kupfer" for f in S},
    "schieber": {f: "kupfer" for f in S},
    "scheibe": {"all": "leer", "front": "scheibe"},
}
