"""Geschliffenes Eis: helle Kante, eine helle und eine blaue Schlifffläche, zur Spitze hin weiß; dazu Sterne."""

TONES = {"w": "#ffffff", "l": "#dcf3ff", "m": "#b2e0fb", "d": "#82c4f2", "e": "#5aa5e2"}


def tex(rows):
    used = set("".join(rows)) - {"."} or {"w"}
    return {"palette": {k: v for k, v in TONES.items() if k in used}, "rows": rows, "fit": True}


TEXTURES, USE = {"offen": tex(["."])}, {}


def plate(pattern, name, rows):
    """Vorder- und Rückseite gespiegelt, Ränder passend ausgeschnitten, je Flügel spiegelbildlich."""
    m, edge = name + "_m", name + "_r"
    TEXTURES[name], TEXTURES[m] = tex(rows), tex([row[::-1] for row in rows])
    TEXTURES[edge] = tex(["w" if row[0] != "." else "." for row in rows])
    ends = {"left": edge, "right": edge, "top": "offen", "bottom": "offen"}
    USE[pattern + "_l"] = {"front": name, "back": m, **ends}
    USE[pattern + "_r"] = {"front": m, "back": name, **ends}


# oben der schmale Ansatz, unten die Spitze; links die blaue, rechts die helle Schlifffläche
plate("kristall", "kristall", [
    "...m...", "...m...", "..dml..", "..dml..", "..dml..", "..dml..", ".ddmll.", ".ddmll.", ".ddmll.", ".ddmll.", ".ddmll.",
    "dddwlll", "dddwlll", "dddwlll", "dddwlll", ".ddwll.", ".ddwll.", "..dwl..", "..dwl..", "...w...",
])
plate("splitter", "splitter", ["..e..", ".eed.", ".eed.", ".eed.", "eeedd", "eeedd", "eeedd", "eeedd", ".edd.", "..m.."])
TEXTURES["stern"] = tex([
    "....w....", "....w....", "...lwl...", "..lwwwl..", "wwwwwwwww", "..lwwwl..", "...lwl...", "....w....", "....w....",
])
TEXTURES["herz"] = tex(["wwwl", "wmmd", "wmmd", "ldde"])
USE["stern"] = {"all": "offen", "front": "stern", "back": "stern"}
USE["herz"] = {"front": "herz", "back": "herz"}
