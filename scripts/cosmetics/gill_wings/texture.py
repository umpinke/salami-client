"""Federn, Stiele und Gesicht. Die Federn folgen der Kurve aus model.py: Je Zeile sitzt der Stiel an einer anderen Spalte,
von dort laufen die Fäden schräg zur Spitze. Ansatz dunkel, Enden glühen."""
import importlib.util
import math
import os

from malen import Bild, verlauf

spec = importlib.util.spec_from_file_location("gill_wings_model", os.path.join(os.path.dirname(os.path.abspath(__file__)), "model.py"))
M = importlib.util.module_from_spec(spec)
spec.loader.exec_module(M)

TIEF, ANSATZ, SPITZE, LICHT, KANTE, MINZE = "#0b0c72", "#1332bc", "#3388ff", "#badeff", "#dcefff", "#6fe3c4"


def fahne(form, q):
    """Ansatz dunkel, Fadenenden hell; jeder zweite Faden eine Stufe tiefer, zur Spitze der Kieme wird alles heller."""
    _, _, spalten, n, felder = M.fahne(form, q)
    toene = verlauf([TIEF, ANSATZ, "#1c65f1", SPITZE, "#65abff", "#9ccdff"], 11)
    b = Bild(spalten, n)
    for (x, y), (t, j, lang, kurz) in felder.items():
        b.punkt(x, y, toene[round(j * 1.2 + t * 2.5)] if kurz else toene[min(10, round(2 + (j + 1) / lang * 5.5 + t * 2.8))])
    return b


def zeilen(reihen, **farben):
    return Bild(len(reihen[0]), len(reihen)).je(lambda x, y, _: farben.get(reihen[y][x]))


S = dict(a=TIEF, b=ANSATZ, c="#1c65f1", d=SPITZE, e="#73b4ff", f="#a1d0ff", g="#b8ffe9", m=MINZE)
STIEL1 = zeilen(["cdc", "bdc", "ceb", "bcb", "aba"], **S)
STIEL2 = zeilen(["ded", "cdc", "ced", "bdc"], **S)
STIEL3 = zeilen(["g", "m", "f", "d"], **S)
RAND = zeilen(["d", "c", "b"], **S)

G = dict(h="#84bfff", l="#badeff", k="#dcefff", s="#467be2", t="#213aa8", b="#ffe9e0", B="#f3bdb9", w="#ff6f9f", m="#0b0c72", n="#67a4fa", c="#1c65f1")
#        16 breit, Lächeln quer über das ganze Gesicht
BREIT = zeilen([
    "klllllllllllllllhk",
    "lhhhhhhchhchhhhhhl",
    "hhhhhhhcccchhhhhhh",
    "hhhhhhhhcchhhhhhhh",
    "hhhhhhhhhhhhhhhhhh",
    "hwwmhhhhhhhhhhmwwh",
    "nwwbmmhhhhhhmmbwwn",
    "nnbbbbmmmmmmbbbbnn",
    "snnbbbbbbbbbbbbnns",
    "snBBBBBBBBBBBBBBns",
], **G)
HOCH = zeilen(["k", "h", "h", "n", "s", "B"], **G)  # Mitte verdeckt, dient auch den Seiten
OBEN = zeilen(["hlhhlh", "lhhlhh"], **G)
AUGE = zeilen(["ow", "oo", "op"], o="#1d0f1c", w="#fff4ef", p="#0b0c72")

TEXTURES = {"leer": {"palette": {"a": ANSATZ}, "rows": ["...", "...", "..a"], "texel": 8}}
USE = {
    "stiel1": {"front": "stiel1", "back": "stiel1", "left": "rand", "right": "rand"}, "stiel2": {"front": "stiel2", "back": "stiel2", "left": "rand", "right": "rand"}, "stiel_ende": {f: "stiel3" for f in ("front", "back", "left", "right")},
    "kopf_*": {"back": "breit", "left": "hoch", "right": "hoch"},  # vom hohen Quader sieht man nur die oberste und die unterste Zeile
    "auge": {"back": "auge"},
}
for name, b in dict(stiel1=STIEL1, stiel2=STIEL2, stiel3=STIEL3, rand=RAND, breit=BREIT, hoch=HOCH, auge=AUGE).items():
    TEXTURES[name] = b.tex(fit=True)
for form in M.FORM:
    for seite, q in (("o", -1), ("u", 1)):
        b, name = fahne(form, q), f"{form}_{seite}"
        TEXTURES[name], TEXTURES[name + "m"] = b.tex(fit=True), b.spiegel().tex(fit=True)
        USE[name + "l"] = {"all": "leer", "front": name, "back": name + "m"}
        USE[name + "r"] = {"all": "leer", "front": name + "m", "back": name}
