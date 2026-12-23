"""Pelle mit feinen Einschlüssen, Schnittfläche oben als Salamischeibe."""
import importlib.util, os
_s = importlib.util.spec_from_file_location("wurst", os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "salami_cap", "wurst.py"))
w = importlib.util.module_from_spec(_s)
_s.loader.exec_module(w)

HAUT = {"p": "#a83d36", "P": "#b84a41", "q": "#8d302a", "f": "#f4dfcc"}
TEXTURES = {
    "pelle": w.PELLE_GLATT,
    "schnitt": w.bild(w.BILDER["gross2"]),
    "haut": w.bild(["PPPPPPPP", "pfpppppp", "pppppffp", "pppfpppp", "pppfpppp", "fppppppf", "ppppfppp", "pffppppp", "ppppppfp", "qqqqqqqq"], HAUT),
    "bauch": w.bild(["PPPPPP", "ppfppp", "ppppfp", "pppppp", "pppppp", "pppppp", "pppppp", "pppppp", "pppppp", "qqqqqq"], HAUT),
    "fuss": w.bild(["R", "r"]),
}
USE = {
    "rumpf": {"front": "bauch", "back": "haut", "left": "haut", "right": "haut"},
    "schnitt": {"all": "pelle", "top": "schnitt"},
    "fuss": {"front": "fuss", "left": "fuss", "right": "fuss", "back": "fuss"},
}
COLORS = {"schnitt": "#b8564c"}
