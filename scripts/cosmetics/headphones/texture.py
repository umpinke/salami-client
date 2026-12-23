"""Kopfhörer: mattes Weiß mit weicher Kante, Polster mit Naht, eisblauer Ring."""
import math

W = {"h": "#fbfcfd", "m": "#eceef2", "d": "#d9dde4", "s": "#c3c9d3"}
P = {"h": "#949bab", "m": "#7d8492", "d": "#666d7b", "k": "#525865"}


def pic(pal, rows):
    return {"palette": {k: v for k, v in pal.items() if any(k in r for r in rows)}, "rows": rows, "fit": True}


def disc(size=22):
    """Runde Außenscheibe: weißer Rand, feiner Leuchtring, leicht vertiefte graue Mitte, durchsichtige Ecken."""
    rows, mid = [], (size - 1) / 2
    for y in range(size):
        row = ""
        for x in range(size):
            d = math.hypot(x - mid, y - mid)
            row += "." if d > 10.6 else "m" if d > 8.1 else "r" if d > 6.9 else "s" if d > 5.9 else "d"
        rows.append(row)
    return rows


TEXTURES = {
    "kante": pic(W, ["dmmmd"]),
    "scheibe": pic({**W, "r": "#35dcf0", "s": "#bcc3ce", "d": "#d3d8e0"}, disc()),
    "leer": pic(W, ["m"]) | {"rows": ["."]},
    "naht": pic(P, ["mhkhm"]),
    "buegel": pic(W, ["d", "h", "h", "h", "d"]),
    "buegel_quer": pic(W, ["h", "m", "d"]),
    "polster": pic(P, ["h", "m", "k", "m", "d"]),
    "schieber": pic({"h": "#c3c8d1", "m": "#a6adb9", "d": "#848b98"}, ["mhm", "mhm", "ddd", "mhm", "ddd", "mhm"]),
}
S = ("front", "back", "left", "right")
USE = {
    "polster": {"top": "naht", "bottom": "naht"},
    "schale": {"top": "kante", "bottom": "kante"},
    "scheibe": {"all": "leer", "left": "scheibe", "right": "scheibe"},
    "buegel*": {"top": "buegel"},
    "buegel_oben": {"top": "buegel", "front": "buegel_quer", "back": "buegel_quer"},
    "kopfpolster": {"front": "polster", "back": "polster"},
    "schieber": {f: "schieber" for f in S},
}
