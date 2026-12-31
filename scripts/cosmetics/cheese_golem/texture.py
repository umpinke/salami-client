"""Käsegolem-Kumpel: Käse mit runden Löchern (heller Rand unten), glänzendes rotes Wachs mit Tropfen, Maus im Cockpit."""
import math

from malen import Bild, verlauf

HELL, GRUND, MITTEL, SCHATTEN, TIEF, DUNKEL = "#ffd469", "#ffc24c", "#faa840", "#e8942f", "#c8702a", "#6a2a18"
LOCH = "#4a1c14"


def kaese(b, h, loecher=()):
    """Ruhiger Käse: helle Oberkante, nach unten satter; darin runde Löcher (Spalte, Zeile, Größe)."""
    def grund(x, y, _):
        if y == 0:
            return HELL
        if y == h - 1:
            return SCHATTEN
        return GRUND if y < h * 0.6 else MITTEL
    p = Bild(b, h).je(grund)
    for x, y, g in loecher:
        loch(p, x, y, g)
    return p


STEMPEL = {
    4: (".dd.", "dkkd", "dktd", ".tt.", ".hh."),
}


def loch(p, x, y, g):
    """Rundes Loch: oben tief dunkel, unten heller Rand, auf den Licht fällt."""
    for j, zeile in enumerate(STEMPEL[g]):
        for i, z in enumerate(zeile):
            if z != ".":
                p.punkt(x + i, y + j, {"k": DUNKEL, "d": TIEF, "t": SCHATTEN, "h": HELL}[z])
    return p


# ---- Brust: kreisrundes Loch (11 Bildpunkte), rundum ein Rand: oben im Schatten, unten eine helle Lippe
def kreis(x, y, r):
    return math.hypot(x - 6, y - 6) < r


brust = kaese(13, 13)
brust.je(lambda x, y, f: ("#ffe07e" if y > 9 else HELL if y > 7 else SCHATTEN if y > 2 else "#dc8630") if kreis(x, y, 6.4) else f)
brust.loeschen(lambda x, y: kreis(x, y, 5.2))

# ---- Rücken: Loch für den Schwanz, Wachssiegel mit Salamischeibe
ruecken = kaese(13, 12, [(9, 7, 4)])
SIEGEL = ("..aaaaa..", ".asrrrra.", "asrrwrrra", "arwrrrwra", "arrrwrrra", "arrrrrrra", ".awrrwra.", "..aaaaa..", "..bbbbb..")
for j, zeile in enumerate(SIEGEL):
    for i, z in enumerate(zeile):
        if z != ".":
            ruecken.punkt(2 + i, j, {"a": "#8c1f2a", "r": "#c8353a", "s": "#ff9a80", "w": "#ffe0c4", "b": SCHATTEN}[z])

# Ein Tropfen läuft vom Siegel herunter
ruecken.rechteck(6, 8, 1, 2, "#b02a30").punkt(6, 8, "#ff9a80").punkt(6, 10, "#e05048")

# ---- Rumpfseite: helle Oberkante, ein rundes Loch, dunkle Unterkante; vorn (am Arm) im Schatten
seite = kaese(9, 13, [(3, 6, 4)])
seite.je(lambda x, y, f: "#c8702a" if y == 12 else SCHATTEN if y == 11 else f)

# ---- Wachs: drei ruhige Töne, ein schräger Glanz, unten verschieden lange Tropfen über dem Käse
schulter = Bild(9, 6)
for x, lang in enumerate((4, 6, 4, 4, 5, 5, 4, 6, 4)):
    for y in range(6):
        ton = "#e05048" if y == 0 or (y == lang - 1 and lang > 4) else "#b02a30" if y < 3 else "#8a1f2c"
        schulter.punkt(x, y, ton if y < lang else SCHATTEN if y == lang else GRUND)
for x, y, f in ((3, 0, "#ffc4a8"), (2, 1, "#ffc4a8"), (1, 2, "#ff9a80"), (7, 2, "#e8685a")):
    schulter.punkt(x, y, f)
deckel = Bild(4, 4).je(lambda x, y, _: "#dc4c46" if y < 3 else "#cc3f3f")
deckel.punkt(1, 2, "#ffc4a8").punkt(2, 1, "#ff9a80")
faust = Bild(5, 4).je(lambda x, y, _: "#6e1828" if x in (1, 3) and y > 1 else ["#e05048", "#c0343a", "#a82a31", "#82202c"][y])
faust.punkt(1, 0, "#ffc4a8").punkt(2, 0, "#ff9a80").punkt(1, 1, "#ff9a80")

# ---- Kopf des Golems: in zwei Löchern glühen die Augen, ihr Schein fällt auf den Käse darunter
kopf = kaese(13, 8)
AUGE = {"d": LOCH, "b": DUNKEL, "1": "#ffc850", "2": "#ff8a3a", "3": "#ff6a2a", "s": "#ff8a3a"}
for j, zeile in enumerate(("dddb..", "d33ddb", "d113dd", "d2223d", "dddddd", ".ssss.")):
    for i, z in enumerate(zeile):
        if z != ".":
            kopf.punkt(i, 1 + j, AUGE[z]).punkt(12 - i, 1 + j, AUGE[z])

# ---- Maus
F = {"h": "#f0c096", "g": "#d09670", "m": "#98604a", "d": "#4a2c28", "b": "#6b3a2e", "k": "#1e1016", "w": "#fff6ea", "r": "#ffadba", "c": "#ffe9cf", "s": "#dcae88", "t": "#ff7f98", "o": "#7c3a34", "G": "#6aa860", "J": "#2f6e42"}


def bild(zeilen):
    p = Bild(len(zeilen[0]), len(zeilen))
    return p.je(lambda x, y, _: F.get(zeilen[y][x]))


gesicht = bild(["hhhhhhhh",
                "ggbggbgg",
                "gwkggwkg",
                "gkkggkkg",
                "gggccggg",
                "rgccccgr",
                "mmccccmm"])
schnauze = bild(["cccc", "cccc", "skks", "swws"])
ohr = bild(["..hhh..", ".hrrrg.", "hrttrrg", "hrttrrg", "grttrrm", ".grrrm.", "..mmm.."])

# ---- Kräuter
G = verlauf(["#a5d86a", "#5fae4a", "#2f6e38"], 4)
F |= {"1": G[0], "2": G[1], "3": G[2], "4": G[3]}
basilikum = bild(["..1..", ".213.", "22134", "22133", ".214.", "..4.."])
rosmarin = bild(["...G...", ".G.G.J.", "..GGJ..", "G..G..J", ".GGGJJ.", "...J...", "...J..."])
rand = Bild(5, 5).punkt(2, 2, "#5a4a30")  # unsichtbare Schmalseiten dünner Blätter

# Beine und Bauch: ruhiger Käse ohne Löcher
bein = Bild(3, 4).je(lambda x, y, _: (HELL, GRUND, MITTEL, SCHATTEN)[y])
# Kopfseiten: ein kleines ganzes Loch mit heller Unterkante
wange = kaese(5, 5)
wange.rechteck(2, 1, 2, 2, DUNKEL).rechteck(2, 3, 2, 1, "#ffe07e")

# Arm: vertiefte runde Löcher, das obere beißt um die Kante herum (durchsichtig, dahinter liegt dunkler Käse)
arm = Bild(7, 21).je(lambda x, y, _: GRUND if y < 13 else MITTEL if y < 17 else SCHATTEN)
for ox, oy, zeilen in ((0, 10, (".ddd.", "d   d", "d   d", "d   d", ".ttt.", ".hhh.")), (4, 4, (".dd", "d  ", "d  ", ".hh")), (0, 4, ("d.", " d", " d", "h."))):
    for j, zeile in enumerate(zeilen):
        for i, z in enumerate(zeile):
            if z != ".":
                arm.punkt(ox + i, oy + j, {"d": TIEF, "t": SCHATTEN, "h": "#ffe07e", " ": None}[z])

TEXTURES = {
    "brust": brust.tex(fit=True), "ruecken": ruecken.tex(fit=True), "seite": seite.tex(fit=True),
    "bein": bein.tex(fit=True), "wange": wange.tex(fit=True),
    "arm": arm.tex(fit=True),
    "schulter": schulter.tex(texel=0.46), "deckel": deckel.tex(fit=True), "faust": faust.tex(texel=0.45),
    "kopf": kopf.tex(fit=True), "rand": rand.tex(fit=True),
    "gesicht": gesicht.tex(fit=True), "schnauze": schnauze.tex(fit=True),
    "ohr": ohr.tex(fit=True),
    "basilikum": basilikum.tex(fit=True), "rosmarin": rosmarin.tex(fit=True),
}


def rundum(name, **mehr):
    return {"front": name, "back": name, "left": name, "right": name, **mehr}


USE = {
    "bein": rundum("bein"), "bauch": rundum("bein"),
    "rumpf": {"front": "brust", "back": "ruecken", "left": "seite", "right": "seite"},
    "kopf": {"front": "kopf", "left": "wange", "right": "wange", "back": "wange"},
    "kappe": rundum("schulter", top="deckel"),
    "schulter_l": {"front": "schulter", "back": "schulter", "left": "schulter", "top": "deckel"},
    "schulter_r": {"front": "schulter", "back": "schulter", "left": "schulter", "right": "schulter", "top": "deckel"},
    "arm_l": {"front": "arm", "back": "arm", "left": "arm"},
    "arm_r": {"front": "arm", "back": "arm", "right": "arm"},
    "kragen": {"front": "schulter", "back": "schulter", "top": "deckel"},
    "faust": rundum("faust", top="deckel"),
    "maus_kopf": {"front": "gesicht"},
    "schnauze": {"front": "schnauze"},
    "ohr": {"all": "rand", "front": "ohr"},
    "pult": {"front": "schulter", "back": "schulter", "top": "deckel"},
    "basilikum": {f: "rand" for f in ("left", "right", "top", "bottom")} | {"front": "basilikum", "back": "basilikum"},
    "rosmarin": {f: "rand" for f in ("left", "right", "top", "bottom")} | {"front": "rosmarin", "back": "rosmarin"},
}
