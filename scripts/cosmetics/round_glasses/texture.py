"""Gebürstetes Gold mit Lichtkante; die Gläser sind klar, nur zwei schräge Lichtstreifen verraten sie."""
G = {"w": "#fff2cf", "h": "#f0cd86", "m": "#d3a95f", "d": "#a67c3c", "k": "#7c5a2a"}


def pic(rows, pal=G):
    return {"palette": {k: v for k, v in pal.items() if any(k in r for r in rows)}, "rows": rows, "fit": True}


GLAS = [
    "..............",
    "..............",
    "..............",
    "..........a...",
    ".........ab...",
    "........ab....",
    ".......ab..a..",
    "...........b..",
    "..............",
    "..............",
    "..a...........",
    "..ba..........",
    "..............",
    "..............",
]
TEXTURES = {
    "quer": pic(["h", "m", "d"]),
    "hoch": pic(["hmd"]),
    "buegel": pic(["hhmmmmhhmm", "mmddddmmdd"]),
    "scharnier": pic(["hmh", "mkm", "dmd"]),
    "glas": pic(GLAS, {"a": "#ffffff", "b": "#dfeefa"}),
    "leer": {"palette": {"a": "#ffffff"}, "rows": ["."], "fit": True},
}
USE = {
    "draht": {"front": "quer", "back": "quer"},
    "draht_hoch": {"front": "hoch", "back": "hoch"},
    "glas": {"all": "leer", "front": "glas"},
    "buegel": {"left": "buegel", "right": "buegel"},
    "scharnier": {"left": "scharnier", "right": "scharnier"},
}
