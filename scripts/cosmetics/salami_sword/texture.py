"""Dunkelrote Pelle mit feinen Einschlüssen, gedrehte Schnur, Schnittflächen mit Fettstückchen."""
import importlib.util, os
_s = importlib.util.spec_from_file_location("wurst", os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "salami_cap", "wurst.py"))
w = importlib.util.module_from_spec(_s)
_s.loader.exec_module(w)

HAUT = {"r": "#64241f", "R": "#7c2f2a", "L": "#8f3e36", "o": "#b06a5a"}
TEXTURES = {
    "pelle": w.PELLE_GLATT,
    "gross1": w.bild(w.BILDER["gross1"]),
    "klein": w.bild(w.BILDER["klein"]),
    "wurst": w.bild(["LLLLLLLLLLLLLLLLLLLLLL", "RRoRRRRRRRRRoRRRRRRRRR", "RRRRRRRoRRRRRRRRRoRRRR", "rrrrrrrrrrrrrrrrrrrrrr"], HAUT),
    "wurst_oben": w.bild(["R", "R", "o", "R", "R", "R", "L", "R", "R", "o", "R", "R", "R", "R", "L", "R", "R", "o", "R", "R"], HAUT),
    "wicklung": w.bild(["sSt" * 5, "Sts" * 5, "tsS" * 5]),
    "wicklung_oben": w.bild(["s", "S", "t"] * 5),
    "schnur": w.bild(["s", "S"], texel=0.35),
    "riemen": w.bild(["s", "R", "R", "R", "r", "S"]),
}
_RUND = {"left": "wicklung", "right": "wicklung", "top": "wicklung_oben", "bottom": "wicklung_oben"}
USE = {
    "riemen": {"front": "riemen", "back": "riemen", "left": "riemen", "right": "riemen"},
    "schnalle": w.nutze("klein"),
    "blatt": w.nutze("gross1"),
    "schnitt": w.nutze("gross1"),
    "wurst": {"left": "wurst", "right": "wurst", "top": "wurst_oben", "bottom": "wurst_oben"},
    "griff": _RUND,
    "ring": {"left": "schnur", "top": "schnur"},
    "laengs": "schnur",
    "halter": "schnur",
    "knoten": "schnur",
}
COLORS = {"schnalle": "#b8564c", "blatt": "#b8564c", "schnitt": "#b8564c", "griff": "#cdb88c"}
