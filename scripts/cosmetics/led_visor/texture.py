"""LED-Visier: Glas mit dunklem Verlauf, die Linie läuft von Cyan (rechts) über Blau nach Violett (links)."""
LINE = ["#35ecf2", "#3fdcf6", "#4bc9f9", "#58b5fb", "#669ffc", "#7689fc", "#8674fc", "#9563fb", "#a356f8", "#b04cf2"]
P = {str(i): v for i, v in enumerate(LINE)}
G = {"a": "#2f3447", "b": "#1c1f2c", "c": "#12141d", "d": "#0b0c12"}
S = {"h": "#3a3e4c", "m": "#23252e", "d": "#181a21"}


def pic(pal, rows):
    return {"palette": {k: v for k, v in pal.items() if any(k in r for r in rows)}, "rows": rows, "fit": True}


TEXTURES = {
    "glas": pic(G, ["a", "b", "b", "c", "c", "d"]),
    "band": pic(S, ["h", "m", "m", "m", "d"]),
    "licht_mitte": pic(P, ["22334455667"]),
    "licht_r": pic(P, ["0012"]), "licht_l": pic(P, ["7899"]),
    "hinten": pic(P, ["9876543210"]),
    "seite_l": pic(P, ["9"]), "seite_r": pic(P, ["0"]),
}
R = ("front", "back", "left", "right")
USE = {
    "band": {f: "band" for f in R},
    "scheibe": {"front": "glas"}, "seite_l": {"front": "glas", "left": "glas"}, "seite_r": {"front": "glas", "right": "glas"},
    "licht_mitte": {"front": "licht_mitte"}, "licht_l": {"front": "licht_l", "left": "seite_l"}, "licht_r": {"front": "licht_r", "right": "seite_r"},
    "linie_hinten": {"back": "hinten", "left": "seite_l", "right": "seite_r"},
}
