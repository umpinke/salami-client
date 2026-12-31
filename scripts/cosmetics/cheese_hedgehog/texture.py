"""Käseigel: Stachelfell in V-Strichen, misstrauischer Seitenblick, Käse mit Löchern, Salami mit Fett, glänzende Tomaten, helle Stäbe mit buntem Griff und Resten darunter."""
import math

from malen import Bild

F = {
    # Fell
    "A": "#4e2a24", "B": "#6b3d2a", "C": "#8a5836", "D": "#a87044", "E": "#e2b27a",
    # Gesicht
    "s": "#d9a077", "g": "#f7d9b5", "h": "#fff0d6", "q": "#eac297", "r": "#ff7f9c", "R": "#ff4f8b", "k": "#2c1720", "w": "#fffaf0", "b": "#5a2f26", "n": "#7a4456", "m": "#5a2f2a",
    "i": "#f0b88a", "j": "#dd9f74", "l": "#b8744e",
    # Käse
    "1": "#d9782c", "2": "#f29a36", "3": "#ffb93e", "4": "#ffd25e", "5": "#bd6022",
    # Salami
    "S": "#7a1730", "T": "#a32238", "U": "#cf3a4e", "V": "#ffc0a6", "W": "#e8707a",
    # Olive
    "o": "#466f24", "p": "#669a2e", "u": "#86c040", "v": "#c4e87a",
    # Tomate
    "x": "#a81f2e", "y": "#e03a34", "z": "#ff8a62", "Z": "#ffe2cc",
    # Holz
    "H": "#ffe6b4", "I": "#f7c48c", "J": "#e0a070",
    # Picker
    "P": "#ff4f8b", "Q": "#c22c6c", "K": "#ffd3bd",
}


def tex(zeilen, **mehr):
    b = Bild(len(zeilen[0]), len(zeilen)).je(lambda x, y, _: F.get(zeilen[y][x]))
    return b.tex(**(mehr or {"fit": True}))


GESICHT = [
    "BCCCCCCCCCCCCB",
    "CCCCCCCCbbbbbC",
    "CgggCgCCgggggC",
    "CbbbbbCgwwkkgC",
    "CgwwkkggwwkkgC",
    "CgwwkkggwwkkgC",
    "CqqqqqggqqqqgC",
    "CrrqqggggqrrgC",
    "CrRrggggggrRrC",
    "BCrgggggggggCB",
]


def kranz(x, y, _):
    """Zacken rund ums Gesicht: Spitzen hell, zur Mitte dunkler; innen leer (dort sitzt der Kopf).
    Der äußerste Rand ist leer: So macht dasselbe Bild die Schmalseiten aller Scheiben unsichtbar."""
    x, y = x - 1, y - 1
    px, py = (x + 0.5) / 16 * 5.9 - 2.95, (y + 0.5) / 12 * 4.425 - 2.13
    r, a = math.hypot(px / 2.88, py / 2.08), math.atan2(py, px)
    zacke = abs((a / math.tau * 15) % 1 - 0.5) * 2  # 1 = Spitze
    if r > 0.74 + 0.28 * zacke or (abs(px) < 1.5 and abs(py) < 1.2):
        return None
    return F["E"] if r > 0.9 else F["D"] if r > 0.8 else F["C"] if r > 0.7 else F["B"]


def scheibe(x, y, _):
    """Stachelscheibe: helle Spitzen im Kreis, nach innen dunkler; die Mitte deckt der Kern."""
    px, py = x - 6.5, y - 6.5
    r, a = math.hypot(px, py), (math.atan2(py, px) / math.tau * 16) % 1
    if r > 5.6 + 1.5 * (1 - abs(a - 0.5) * 2) or r < 3.6:
        return None
    return F["E"] if r > 5.9 else F["D"] if r > 5.2 else F["C"] if r > 4.4 else F["A"]


def stab(vorn, rest):
    """Reihe 0 gilt für Stäbe längs der Zeilen, Spalte 0 für stehende – so passt ein Bild auf jede Richtung."""
    aussen = [F["P"], F["P"], F[rest]] + [F["H"]] * 13
    b = Bild(16, 16).je(lambda x, y, _: aussen[y] if x == 0 else (aussen[15 - x] if vorn else aussen[x]) if y == 0 else F["H"])
    return b.tex(texel=0.3)


KAESE = ["44444", "35133", "35133", "33311", "22211"]
KAESE_M = ["44444", "33333", "33351", "33351", "22222"]

TEXTURES = {
    "fell": tex(["DCDCCDCD", "CECCCCEC", "CBCDCDBC", "CCCCECCC", "DCDCBDCD", "CECCCCEC", "BBBBBBBB"]),
    "hand": tex(["jjj", "lll", "mlm"]),
    "scheibe": Bild(14, 14).je(scheibe).tex(fit=True),
    "pelz": tex(["CDD", "BCC"]),
    "gesicht": tex(GESICHT),
    "kranz": Bild(18, 14).je(kranz).tex(texel=5.9 / 16),
    "hell": tex(["h", "g", "q"]),
    "nase": tex(["nk", "kk"]),
    "kaese": tex(KAESE, texel=0.272),
    "kaese_m": tex(KAESE_M, texel=0.272),
    "salami": tex(["WUU", "UVT", "TTS"]),
    "olive": tex(["vu", "up", "pp"]),
    "pimento": tex(["uuuu", "uRRu", "uRRu", "pppp"]),
    "tomate": tex(["zy", "yy", "yx"]),
    "stab": stab(True, "3"),
    "stab_m": stab(False, "U"),
}


def rundum(name, **mehr):
    return {"front": name, "back": name, "left": name, "right": name, **mehr}


USE = {
    "rund": {"back": "pelz", "left": "pelz", "top": "pelz"}, "rund_x": {"left": "fell", "right": "pelz", "top": "pelz", "back": "pelz"}, "rund_h": rundum("pelz", back="fell", top="pelz"),
    "scheibe": {"all": "kranz", "back": "scheibe", "front": "scheibe"},
    "arm": rundum("pelz"),
    "gesicht": {"front": "gesicht", "left": "pelz", "right": "pelz", "top": "pelz"},
    "kranz": {"front": "kranz", "back": "kranz", "left": "kranz", "right": "kranz", "top": "kranz", "bottom": "kranz"},
    **{k: {f: "hell" for f in ("front", "left", "right", "top")} for k in ("bauch", "schnauze", "ohr")},
    "hand": {"front": "hand", "left": "hand"},
    "nase": "nase",
    "kaese": {"front": "kaese", "left": "kaese", "top": "kaese", "back": "kaese_m", "right": "kaese_m"}, "salami": "salami", "tomate": rundum("tomate", top="tomate"),
    "olive": rundum("olive", top="pimento"),
    "stab": {"front": "stab", "left": "stab", "top": "stab", "back": "stab_m", "right": "stab_m"},
}
