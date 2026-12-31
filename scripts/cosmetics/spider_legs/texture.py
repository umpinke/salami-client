"""Chitin in Platten mit heller Oberkante und pinkem Lichtschein an den Knien, Borsten als ausgeschnittene Haare,
Krallen von Dunkelviolett nach Türkis, auf dem Hinterleib die Sanduhr, am Kopf acht Augen."""
from malen import Bild, mische

NACHT, CHITIN, PLATTE, KANTE, GRAT = "#120d18", "#2a1b3a", "#3b2650", "#5b2f7a", "#8d4fae"
SCHEIN, PINK, ROSA, HELL = "#a02a78", "#ff3fa8", "#ff74c0", "#ffe0f0"
PETROL, GIFT, GLANZ = "#1f7f86", "#47f0dc", "#d9fff6"
SEITEN = ("front", "back", "left", "right")


def aus(zeilen, farben):
    b = Bild(len(zeilen[0]), len(zeilen))
    return b.je(lambda x, y, _: farben.get(zeilen[y][x]))


F = {"n": NACHT, "c": CHITIN, "p": PLATTE, "k": KANTE, "g": GRAT, "s": SCHEIN, "P": PINK, "r": ROSA, "h": HELL,
     "t": PETROL, "G": GIFT, "w": GLANZ, "m": mische(PETROL, NACHT, 0.5), "u": mische(PETROL, GIFT, 0.5),
     "e": mische(SCHEIN, NACHT, 0.45), "a": "#a868c8"}

# Zeile 0 = Knieende, Spalte 0 = Oberkante des Beins. Durchgehend Licht, Fläche, Schatten; nur an den Plattenfugen eine
# dunkle Zeile und darunter eine hellere. Kachelt mit TEXEL, damit lange und kurze Glieder gleich große Bildpunkte haben.
TEXEL = 0.65
PLATTE_LANG = ["akp"] + ["gpn"] * 4 + ["kcn", "nnn"]
SCHIENEN = ["sss", "see", "gpn", "gpn", "gpn", "kcn", "nnn"] + PLATTE_LANG * 2
GLIED = aus(SCHIENEN, F)
OBEN = aus([z[0] for z in SCHIENEN], F)
UNTEN = aus(["e", "e", "c", "c", "c", "n", "n"] + ["p", "c", "c", "c", "c", "n", "n"] * 2, F)
HUEFTE = aus(["gpn"] * 3 + ["nnn", "akp"] + ["gpn"] * 4, F)
# Zeile 0 = Spitze; das obere Fünftel ist Gift, der Rest Chitin
KRALLE = aus(["GGu", "wGu", "tmm"] + ["kcn"] * 7, F)
KRALLE_S = aus(["G", "G", "t"] + ["c"] * 7, F)
# Haare: Spalten 0–1 über, 6–7 unter dem Bein, 2 und 5 Wurzeln; Stacheln stehen schräg zur Kralle (nach oben im Bild).
# Nur auf einer Seite der dünnen Platte: Flächen sind im Spiel und im Launcher beidseitig zu sehen, das spart die Hälfte.
HAAR = aus([
    "........",
    "........",
    "........",
    "g.......",
    "kkk.....",
    "........",
    "......g.",
    ".....kk.",
    ".gk.....",
    "........",
    "g.......",
    "kkk.....",
    "........",
    "........",
    ".gk.....",
    "......g.",
    ".....kk.",
    "g.......",
    "kkk.....",
    "........",
    "........",
], F)
KNIE = aus(["cssc", "srPs", "sPPs", "cssc"], F)
KNIE_S = aus(["rP", "Ps"], F)
PANZER = aus(["kgk", "cpc", "ncn"], F)
LEIB = aus([
    "nkggggggkn",
    "knnnnnnnnk",
    "nPrPPPPPPn",
    "nnPPPPPPnn",
    "pnnPPPPnnp",
    "pnnnPPnnnp",
    "pnnPPPPnnp",
    "nnPPPPPPnn",
    "nPPPPPPPPn",
    "kcnnnnnnck",
], F)
KOPF = aus(["kggkkggk", "PnPnnPnP", "nnnnnnnn", "nPhnnhPn", "nPPnnPPn", "cncccckc"], F)
ZAHN = aus(["g", "k", "c", "c", "G"], F)

TEXTURES = {
    "glied": GLIED.tex(TEXEL), "glied_m": GLIED.spiegel().tex(TEXEL), "oben": OBEN.tex(TEXEL), "unten": UNTEN.tex(TEXEL),
    "huefte": HUEFTE.tex(TEXEL), "leer": {"palette": {"a": NACHT}, "rows": ["."], "fit": True},
    "kralle": KRALLE.tex(fit=True), "kralle_m": KRALLE.spiegel().tex(fit=True), "kralle_s": KRALLE_S.tex(fit=True),
    "haar": HAAR.tex(0.5), "knie": KNIE.tex(fit=True), "knie_s": KNIE_S.tex(fit=True),
    "panzer": PANZER.tex(fit=True), "leib": LEIB.tex(fit=True), "kopf": KOPF.tex(fit=True), "zahn": ZAHN.tex(fit=True),
}
USE = {
    "huefte_*": {f: "huefte" for f in ("front", "back")},
}
for n in ("schenkel", "schiene"):
    USE[n + "_l"] = {"front": "glied", "back": "glied_m", "right": "oben", "left": "unten"}
    USE[n + "_r"] = {"front": "glied_m", "back": "glied", "left": "oben", "right": "unten"}
USE |= {
    "kralle_l": {"front": "kralle", "back": "kralle_m", "left": "kralle_s", "right": "kralle_s"},
    "kralle_r": {"front": "kralle_m", "back": "kralle", "left": "kralle_s", "right": "kralle_s"},
    "borste_*_l": {"all": "leer", "front": "haar"},
    "borste_*_r": {"all": "leer", "back": "haar"},
    "knie": {"all": "knie_s", "front": "knie", "back": "knie"},
    "panzer": {f: "panzer" for f in ("left", "right", "top", "back")},
    "leib": {**{f: "panzer" for f in ("left", "right", "top", "bottom")}, "back": "leib"},
    "kopf": {**{f: "panzer" for f in ("left", "right", "top")}, "back": "kopf"},
    "zahn": {f: "zahn" for f in SEITEN},
}
