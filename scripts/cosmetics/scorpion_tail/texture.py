"""Nachtgetier: fast schwarzer Panzer mit violetten Facettenkanten, pinke Glut in den Fugen, türkises Gift.

Jedes Bild ist einmal in Laufrichtung gemalt (Zeile 0 = Ansatz, letzte Zeile = zur Spitze) und wird für die vier Seiten gedreht.
"""
from malen import Bild

NACHT, FACETTE, KANTE, LILA = "#17101f", "#35224a", "#6a3a8c", "#9a5cc4"
PINK, TIEFPINK = "#ff4fa3", "#8a2470"
TIEF, PETROL, GIFT, HELL = "#0f4a55", "#22aaa2", "#3fe8d2", "#d6fff5"
FARBEN = {
    "n": NACHT, "f": FACETTE, "k": KANTE, "l": LILA, "p": PINK, "t": TIEFPINK,
    "u": "#2b1b3c", "M": "#b4fff2", "m": "#4dffe2", "T": TIEF, "P": PETROL, "h": "#8cffe9", "G": GIFT, "H": HELL, "g": "#6affe6", "v": "#30d0bf", "b": "#13333f", "q": "#ff78bc", "c": "#25bdb0", "S": "#19e6c8", "W": "#d6fff5",
}


def bild(zeilen):
    b = Bild(len(zeilen[0]), len(zeilen))
    return b.je(lambda x, y, _: FARBEN.get(zeilen[y][x]))


def seitlich(b):
    """Laufrichtung nach rechts statt nach unten."""
    neu = Bild(b.h, b.b)
    return neu.je(lambda x, y, _: b.p[x][y])


def rundum(name, b, flanke):
    s = seitlich(flanke)
    return {f"{name}_b": b.tex(fit=True), f"{name}_t": flanke.kopfueber().tex(fit=True), f"{name}_l": s.tex(fit=True), f"{name}_r": s.spiegel().tex(fit=True)}


def seiten(name, **mehr):
    return {"bottom": f"{name}_b", "top": f"{name}_t", "left": f"{name}_l", "right": f"{name}_r", **mehr}


PANZER = bild([
    "nnn",
    "nnn",
    "uuu",
    "kfk",
    "lkl",
])
FLANKE = bild(["n", "n", "f", "k", "l"])  # schlicht: hält die Flächenzahl klein
# Seitenfacette der Blase, Zeilen in Laufrichtung (unten im Bild = oben an der Blase): Flüssigkeit, Spiegel, Glas mit Glanzpunkt
BLASE = bild([
    "GGGGGG",
    "GSSSSG",
    "GSSSSG",
    "GSShSG",
    "GSSSSG",
    "GSMMSG",
    "GmmmmG",
])
SCHAEDEL = bild([
    "GGGGGGGGG",
    "vvHHHHHvv",
    "vHHHHHHHv",
    "vHbbHbbHv",
    "vHbbHbbHv",
    "vvHHbHHvv",
    "vvHHHHHvv",
    "vvHbHbHvv",
    "GvvvvvvvG",
]).kopfueber()


FUGE = bild(["tppqppt"])  # an den Flanken glüht die Mitte zwischen zwei Platten, außen die Mitte des Rückens


def facette(name, *farben):
    """Facette des Stachels, vom inneren zum äußeren Grat. Satt gemalt: das Spiel dunkelt Seiten ab, helle Töne werden dort grau."""
    b = Bild(len(farben), 1)
    b.je(lambda x, y, _: farben[x])
    hoch = Bild(1, len(farben))
    return {f"{name}_b": b.tex(fit=True), f"{name}_l": hoch.je(lambda x, y, _: farben[y]).tex(fit=True)}


TEXTURES = {
    **rundum("panzer", PANZER, FLANKE), "fuge": FUGE.tex(fit=True),
    "blase_b": BLASE.tex(fit=True), "blase_t": BLASE.kopfueber().tex(fit=True), "schaedel": SCHAEDEL.tex(fit=True),
    **facette("dunkel", "#0f6a70", "#119a94", "#1cc4b4", "#3fe8d2"),
    **facette("mittel", "#12a89a", "#19dcc4", "#33ffe2", "#5cffe6"),
    **facette("hell", "#1ff0d2", "#4dffe2", "#6fffe8", "#8cffe9"),
    **facette("spitze", "#4dffe2", "#7dffea", "#a8fff0", "#d6fff5"),
}
RUND = ("top", "bottom", "left", "right")


def rund(name, **mehr):
    return {"top": f"{name}_b", "bottom": f"{name}_b", "left": f"{name}_l", "right": f"{name}_l", **mehr}


USE = {
    "panzer": seiten("panzer", back="panzer_b"),
    "kern": seiten("panzer"),
    "fuge": {s: "fuge" for s in RUND},
    "platte": {"back": "panzer_b", "left": "fuge", "right": "fuge"},
    "blase_x": {"bottom": "blase_b", "left": "mittel_l", "right": "mittel_l"},
    "blase_y": rund("mittel", back="mittel_b"),
    "blase_z": rund("mittel", back="mittel_b", top="blase_t", bottom="schaedel"),
    # innere Facetten (oben, rechts) eine Stufe dunkler als die äußeren
    "stachel[12]": rund("dunkel"),
    "stachel[34]": rund("mittel", top="dunkel_b", right="dunkel_l"),
    "stachel5": rund("hell", top="mittel_b", right="mittel_l"),
    "stachel6": rund("hell"),
    "stachel7": rund("spitze"),
    "tropfen": {s: "hell_l" for s in ("top", "front", "left")},
}
