"""Sattroter Rippenstrick, dessen Rippen den Zipfel entlanglaufen, cremeweißer Rippenbund, weicher Bommel, grünes Etikett."""
ROT = {"h": "#ca303c", "m": "#b32330", "d": "#8c1622"}
WEISS = {"h": "#fdf8ee", "l": "#f6eee0", "m": "#ece2d1", "d": "#d9ccb7", "k": "#b0a08a"}


def bild(farben, rows, **mehr):
    return {"palette": {k: v for k, v in farben.items() if any(k in r for r in rows)}, "rows": rows, **(mehr or {"fit": True})}


def rippen(n):
    """n Rippen nebeneinander, dazwischen eine schmale Rille."""
    return bild(ROT, ["d" + "mhmd" * n])


TEXTURES = {
    **{f"rippen_{n}": rippen(n) for n in (2, 3, 4, 5, 6, 7)},
    "strick": bild(ROT, ["m"]),
    "bundrippe": bild(WEISS, ["lhl"] * 7 + ["mlm"]),
    "bund_oben": bild(WEISS, ["d"]),
    "rille": bild(WEISS, ["k"]),
    "bommel": bild(WEISS, ["hhlhl", "hlhhl", "lhhlh", "hhlhl", "lllml"]),
    "etikett": bild({"g": "#e2b954", "t": "#1f4d38"}, ["ttttttt", "tttgttt", "ttgggtt", "ttgggtt", "tgggggt", "tgggggt", "tttgttt", "ttttttt"]),
}


def seiten(x, y):
    """Rippen je Fläche: x vorn und hinten, y links und rechts."""
    return {"all": "strick", "front": f"rippen_{x}", "back": f"rippen_{x}", "left": f"rippen_{y}", "right": f"rippen_{y}"}


def kreuz(name, breit, schmal):
    return {name + "_x": seiten(breit, schmal), name + "_y": seiten(schmal, breit)}


USE = {
    "bund": {"all": "rille", "top": "bund_oben"},
    "bundrippe_y": {"front": "bundrippe", "back": "bundrippe"},
    "bundrippe_x": {"left": "bundrippe", "right": "bundrippe"},
    "muetze": seiten(7, 7),
    **kreuz("kuppe", 7, 5), **kreuz("zipfel0", 6, 4), **kreuz("zipfel1", 5, 4), **kreuz("zipfel2", 4, 3),
    **kreuz("zipfel3", 3, 2), **kreuz("zipfel4", 3, 2), **kreuz("zipfel5", 2, 2),
    "bommel": "bommel",
    "etikett": {"front": "etikett"},
}
