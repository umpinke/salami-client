"""Glatte weiße Federn: helle Vorderkante, zarter Schatten hinten, Spitzen leicht hellblau."""

TONES = {"w": "#ffffff", "l": "#f3f7fc", "k": "#dde7f3", "s": "#cbd9ea", "b": "#dcecfd", "B": "#bcdcfa"}


def feather(length, tip):
    """5 Spalten (hinten → Vorderkante), oben Ansatz, unten die Spitze aus ``tip``."""
    return ["klllw"] * (length - len(tip)) + tip


def scallop(width, step):
    """Armkante: Lichtkante, glatte Fläche, unten eine Reihe runder Federspitzen."""
    row = lambda pattern: (pattern * width)[:width]
    return ["w" * width] + ["l" * width] * 4 + [row("." + "k" * (step - 2) + ".")]


def side(rows, col):
    return [row[col] for row in rows]


def tex(rows, fit=True):
    used = set("".join(rows)) - {"."} or {"w"}
    return {"palette": {k: v for k, v in TONES.items() if k in used}, "rows": rows, "fit": fit}


TEXTURES, USE = {}, {}


def plate(pattern, name, rows, symmetric=False):
    """Vorder- und Rückseite gespiegelt, Ränder passend ausgeschnitten, je Flügel spiegelbildlich."""
    mirrored = [row[::-1] for row in rows]
    TEXTURES[name] = tex(rows)
    if mirrored != rows:
        TEXTURES[name + "_m"] = tex(mirrored)
    m = name + "_m" if mirrored != rows else name
    TEXTURES[name + "_v"] = tex(side(rows, -1))
    TEXTURES[name + "_h"] = tex(side(rows, 0))
    TEXTURES.setdefault("offen", tex(["."]))
    USE[pattern + "_l"] = {"front": name, "back": m, "left": name + "_v", "right": name + "_h", "bottom": "offen"}
    USE[pattern + "_r"] = {"front": m, "back": name, "left": name + "_h", "right": name + "_v", "bottom": "offen"}


plate("schwung", "schwung", feather(14, ["bbbbb", "bbbbb", "BBBBB", ".BBB."]))
plate("deck", "deck", feather(9, ["kkkkk", ".sss."]))
plate("arm", "arm", scallop(16, 4))
plate("hand", "hand", scallop(8, 4))
