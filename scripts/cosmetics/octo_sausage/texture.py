"""Pralle, feucht glänzende Wursthaut: oben hell, unten dunkelrot, schräge Grillstreifen. An den Beinen platzt innen das Brät auf."""
from malen import Bild

GLANZ, HELL, ROT, TIEF, SCHATTEN = "#ff8a5c", "#ee5f3f", "#d9452f", "#b4302a", "#8c1f24"
LICHT, GRILL, GLUT = "#fff0e0", "#2a0f12", "#5e1719"
STREIF = "#45131a"
BRAET, BRAET_L, BRAET_D = "#ffd2b8", "#ffe6d2", "#c9553f"
BACKE, BACKE_L = "#ff98a8", "#ffc4ca"

# ---- Bauch: 16 Spalten, 7 Reihen
BAUCH = [HELL, HELL, ROT, ROT, "#c63a2c", TIEF, SCHATTEN]


def haut():
    b = Bild(16, 7)
    b.je(lambda x, y, _: BAUCH[y])
    return b


gesicht = haut()
for x0 in (2, 9):                                          # große feuchte Augen
    gesicht.rechteck(x0, 0, 5, 6, GRILL)
    gesicht.rechteck(x0 + 1, 1, 2, 2, "#fffaf0").punkt(x0 + 3, 3, "#ffc9b0")
    gesicht.rechteck(x0 + 1, 4, 2, 1, "#c4553c")            # Spiegelung unten, darunter schließt die Pupille rund
    for x, y in ((0, 0), (4, 0), (0, 5), (4, 5)):
        gesicht.punkt(x0 + x, y, BAUCH[y])
for x in (0, 13):                                          # Bäckchen
    gesicht.rechteck(x, 5, 3, 2, BACKE).punkt(x + 1, 5, BACKE_L)
gesicht.punkt(0, 0, "#ffb48e").punkt(0, 1, GLANZ).punkt(1, 0, GLANZ)   # Ausläufer des Glanzlichts

# Seiten liegen im Schatten: eine Stufe heller. Unter jeder Spaghetti sitzt ein dunkler Rand, dahinter ein weiches Glanzlicht.
SEITE = ["#ff8054", "#ff7a4e", "#ff7046", "#f8623c", "#ee5636", "#dc4630", TIEF]


def streifen(b, spalten):
    """Grillstreifen, die von der Schulter herunterlaufen und auf dem Bauch weich enden."""
    for x in spalten:
        b.rechteck(x, 0, 2, 1, STREIF).punkt(x + 1, 1, STREIF).punkt(x + 2, 1, GLUT)
    return b


def flanke(loecher):
    b = streifen(Bild(16, 7).je(lambda x, y, _: SEITE[y]), (5, 11))
    for x, y in loecher:
        b.punkt(x, y, GLUT).punkt(x, y + 1, GLUT)
    b.rechteck(1, 1, 2, 1, "#ff9a6a").punkt(1, 2, "#ff8a5c")
    return b


seite, seite_r = flanke(((5, 1), (7, 3), (9, 5))), flanke(((10, 1), (8, 3), (6, 5)))
ruecken = streifen(haut(), (5, 11))

# ---- Schulter: schräge Flächen, 16 Spalten, 7 Reihen (Reihe 0 oben), an den Graten zugeschnitten
HANG = ["#ff7a52", "#fb6c48", "#fb6c48", "#f4633f", HELL, "#e6543a", ROT]
SCHNITT = (2, 1, 1, 1, 1, 0, 0)


def zuschnitt(b):
    return b.loeschen(lambda x, y: x < SCHNITT[int(y)] or x >= 16 - SCHNITT[int(y)])


hang_v = Bild(16, 7).je(lambda x, y, _: HANG[y])
# ein zusammenhängendes Glanzlicht links oben, das zum Bauch hin schmaler wird und nach außen wandert
for y, (x, b) in enumerate(((3, 6), (2, 6), (1, 6), (1, 5), (0, 4), (0, 2))):
    hang_v.rechteck(x, y, b, 1, GLANZ)
for y, (x, b) in enumerate(((4, 4), (3, 4), (2, 4), (1, 3), (1, 2), (0, 1))):
    hang_v.rechteck(x, y, b, 1, LICHT)
hang_v.punkt(9, 1, LICHT)
for x, y in ((4, 5), (5, 5), (6, 5), (7, 5), (9, 4), (10, 4), (11, 4), (12, 4)):  # Brauen: eine ruhig, eine hochgezogen
    hang_v.punkt(x, y, GRILL)

# Seiten und hinten: zwei schräge Grillstreifen, die oben über den Deckel laufen; dazwischen glänzt es
STUFE = (0, 0, 1, 1, 1, 2, 2)                              # wenige Stufen sparen Flächen
hang_s = Bild(16, 7).je(lambda x, y, _: ("#ff7a52", "#f4633f", "#e6543a")[STUFE[y]])
hang_s.rechteck(6, 0, 4, 2, "#ffb48e").rechteck(7, 0, 2, 2, LICHT)
for m in (3, 9):
    for y in range(7):
        hang_s.rechteck(m + STUFE[y], y, 2, 1, STREIF)
for b in (hang_v, hang_s):
    zuschnitt(b).p[:0] = [[None] * 16 for _ in range(2)]    # zwei leere Reihen obendrauf (siehe HANG in model.py)
    b.h = 9

oben = Bild(12, 12).je(lambda x, y, _: "#fb6c48")
for x in range(12):                                        # verbindet die Streifen der rechten mit denen der linken Seite
    for m in (1, 7):
        oben.rechteck(x, m + (x + 2) // 6, 1, 2, STREIF)
oben.rechteck(2, 11, 4, 1, LICHT)

# Ecken: Dreieck, fängt das Licht. Oben zwei leere Reihen (siehe ECK in model.py)
ECK = ("#ff7a52", "#ff7a52", "#f86a46", "#f86a46", "#ec5c3f", "#ec5c3f")
eck = Bild(3, 8)
for y, halb in enumerate((0, 0, 1, 1, 1, 1)):
    eck.rechteck(1 - halb, y + 2, 2 * halb + 1, 1, ECK[y])

# Fasen (Reihe 0 bis 6) und Rand unter dem Bauch (Reihe 7 bis 9)
kante = Bild(1, 10).je(lambda x, y, _: (HELL, HELL, "#e6543a", ROT, "#c63a2c", TIEF, "#9c2628", "#9c2628", SCHATTEN, "#6d181d")[y])

mund = Bild(4, 4, "#ffb0a8")                               # Kussmund: rosige Lippen, dunkles Loch
mund.rechteck(1, 0, 2, 1, "#ffd6cc").punkt(0, 1, "#ffd6cc").rechteck(1, 1, 2, 2, GRILL)
mund.punkt(3, 2, "#ff7f86").rechteck(1, 3, 2, 1, "#ff7f86")
for x, y in ((0, 0), (3, 0)):
    mund.punkt(x, y, "#ff7f86").punkt(x, 3, "#d9475a")

# ---- Beine: außen glänzende Haut, innen platzt sie auf und zeigt das Brät; auch seitlich sieht man die helle Schnittkante.
# Die Schnittkante läuft als Winkel (oben und an einer Seite): so passt dasselbe Bild auf stehende und liegende Glieder.
b_haut = Bild(4, 1).je(lambda x, y, _: (ROT, GLANZ, HELL, TIEF)[x])
b_braet = Bild(4, 1).je(lambda x, y, _: ("#ffb892", "#ffd2b8", "#ffd2b8", "#f0a078")[x])
b_schnitt = Bild(5, 5).je(lambda x, y, _: ("#ffc3a0", "#ee5f3f", "#e6553a", "#e04e35", "#d9452f")[y])

# ---- Spaghetti 
NUDEL, NUDEL_L, NUDEL_D = "#ffbc74", "#ffd6a0", "#ff9a54"
nudel = Bild(3, 1).je(lambda x, y, _: (NUDEL_L, NUDEL, NUDEL_D)[x])

RASTER = {"hang_v": 0.495, "hang_s": 0.495, "eck": 0.6, "kante": 0.5}
TEXTURES = {k: b.tex(**({"texel": RASTER[k]} if k in RASTER else {"fit": True})) for k, b in {
    "gesicht": gesicht, "seite": seite, "seite_m": seite_r, "ruecken": ruecken, "hang_v": hang_v, "hang_s": hang_s, "oben": oben, "kante": kante, "eck": eck,
    "mund": mund, "b_haut": b_haut, "b_braet": b_braet, "b_schnitt": b_schnitt, "b_schnitt_m": b_schnitt.spiegel(), "nudel": nudel,
}.items()}

TEXTURES["leer"] = {"palette": {"a": "#ff7a52"}, "rows": ["."]}  # für Seiten, die niemand sehen soll: kostet keine Fläche


def seiten(bild, namen="front back left right"):
    return {n: bild for n in namen.split()}


USE = {
    "bauch_x": {"left": "seite", "right": "seite_m"},
    "bauch_y": {"front": "gesicht", "back": "ruecken"},
    "fase": seiten("kante"), "rand": seiten("kante"), "eck": {**seiten("leer", "left right front bottom"), "top": "eck", "back": "eck"},
    "hangx": {"top": "hang_v", "back": "hang_s", **seiten("leer", "left right front bottom")},
    "hangy": {"top": "hang_s", "back": "hang_s", **seiten("leer", "left right front bottom")},
    "kappe": {"top": "oben"}, "mund": {"front": "mund"},
    "glieda": {"front": "b_braet", "top": "b_braet", "bottom": "b_haut", "left": "b_schnitt", "right": "b_schnitt_m"},
    "gliedb": {"front": "b_haut", "top": "b_braet", "back": "b_braet", "bottom": "b_haut", "left": "b_schnitt_m", "right": "b_schnitt"},
    "vorna": {"front": "b_haut", "top": "b_braet", "bottom": "b_haut", "left": "b_schnitt", "right": "b_schnitt_m"},
    "vornb": {"front": "b_haut", "top": "b_braet", "back": "b_braet", "bottom": "b_haut", "left": "b_schnitt_m", "right": "b_schnitt"},
    "nudel*": seiten("nudel"),
}
