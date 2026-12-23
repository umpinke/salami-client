"""Warmes Holz mit ruhiger Maserung und Gesicht, Glas nur als Rand mit Glanzstreifen, Tanne mit Schnee und Kugeln."""


def bild(farben, rows, **mehr):
    return {"palette": {k: v for k, v in farben.items() if any(k in r for r in rows)}, "rows": rows, **(mehr or {"fit": True})}


HOLZ = {"h": "#a87048", "m": "#94623d", "d": "#7f5132", "k": "#6b4228", "p": "#d9786a", "s": "#3a211a"}
GLAS = {"r": "#e3f1f7", "h": "#ffffff", "b": "#b9d5e3"}
BAUM = {"m": "#235c42", "l": "#2f7354", "d": "#184330", "w": "#f7f3ea", "r": "#d9303b", "g": "#e8bf57"}

def glanz():
    """Scheibe außen: durchsichtig, oben links ein kurzer Glanzstreifen."""
    b = [["."] * 12 for _ in range(12)]
    for x, y in ((1, 1), (2, 1), (1, 2), (1, 3), (1, 5)):
        b[y][x] = "h"
    return ["".join(z) for z in b]


STUFE = "hr" + "." * 16 + "rh"  # Längsfläche: nur die Stufen an beiden Enden, außen eine helle Kante
RING = ["r" * 12] * 2 + ["rr" + "." * 8 + "rr"] * 8 + ["r" * 12] * 2

TEXTURES = {
    "gesicht": bild(HOLZ, [
        "hhhhhhhhhhhhhhhhhhhh",
        "mmmmmmmmmmmmmmmmmmmm",
        "mmmmmmmmmmmmmmmmmmmm",
        "mmmmmmmmmmmmmmmmmmmm",
        "mppmmmmmsmmsmmmmmppm",
        "mppmmmmmmssmmmmmmppm",
        "dddddddddddddddddddd"]),
    "holz": bild(HOLZ, ["h", "m", "m", "d", "m", "m", "d"]),
    "scheibe": bild(GLAS, glanz()),
    "rand_quer": bild(GLAS, [STUFE]),
    "rand_hoch": bild(GLAS, list(STUFE)),
    "ring": bild(GLAS, RING),
    "kuppe": bild(GLAS, ["hhhhhhhh", "h......h", "h.h....h", "h......h", "h......h", "h......h", "h......h", "hhhhhhhh"]),
    "leer": bild(GLAS, ["r"]) | {"rows": ["."]},
    "baum": bild(BAUM, ["mmmmmmm", "mrmmmgm", "lllllll"]),
    "schneehaube": bild(BAUM, ["w"]),
    "stiefel": bild({"w": "#f7f3ea", "r": "#c3202e", "d": "#9d1824"}, ["w", "r", "r", "d"]),
    "gold": bild({"h": "#f6dc8c", "m": "#d9ae4a"}, ["h", "m"]),
}
RUNDUM = ("front", "back", "left", "right")
USE = {
    "sockel": {"front": "gesicht", **{k: "holz" for k in RUNDUM[1:]}},
    "sockel_ring": {k: "gold" for k in RUNDUM},
    "stiefel": {k: "stiefel" for k in RUNDUM},
    "baum*": {"top": "schneehaube", **{k: "baum" for k in RUNDUM}},
    # Enden: Scheibe; Längsflächen: nur die Streifen an beiden Enden
    "glas_x": {"left": "scheibe", "right": "leer", "front": "rand_quer", "back": "rand_quer", "top": "rand_quer", "bottom": "rand_quer"},
    "glas_y": {"front": "scheibe", "back": "leer", "left": "rand_quer", "right": "rand_quer", "top": "rand_hoch", "bottom": "rand_hoch"},
    "kuppe": {"top": "kuppe", "bottom": "leer"},
    "glas_z": {"top": "ring", "bottom": "leer", "front": "rand_hoch", "back": "rand_hoch", "left": "rand_hoch", "right": "rand_hoch"},
}
