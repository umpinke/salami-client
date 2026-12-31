"""Topfhelm: rote Emaille mit Glanz und Abplatzern, Spaghetti als gewellte Stränge, Tomatensoße, Holz, Fleischbällchen."""
from malen import Bild

E = ["#470c19", "#6e141c", "#8c1a24", "#a8232b", "#c5363a", "#e2645a", "#ffc3a8"]   # Emaille dunkel → Glanz
EISEN, ROST, WEISS = "#24161a", "#5a2a1e", "#f3cfae"
N = ["#c46a2c", "#eda04a", "#ffc970", "#ffe6a0"]                                    # Spaghetti: Rille, Schatten, Grund, Licht
W = ["#942f18", "#d05a24", "#f27a34", "#ff9446"]                                    # dieselben auf der Unterseite: rötlich, sonst wird der Schatten oliv
S = ["#7c1418", "#a82119", "#d63a24", "#f0603a", "#ff8a5c"]
F = ["#4a2016", "#6e3820", "#9a5630", "#c07842", "#e8a868"]
H = ["#5a3018", "#8a5430", "#b57c48", "#d29a62", "#f0cc98"]
G = ["#24572a", "#3a7f33", "#4f9a3e", "#86c95a"]


# ------------------------------------------------------------------ Topf
# Wand 9 Reihen hoch, 15 Spalten breit; schräge Seiten zeigen nur die ersten fünf Spalten

def flicken(b, x, y, zeilen):
    for j, zeile in enumerate(zeilen):
        for i, z in enumerate(zeile):
            if z != ".":
                b.punkt(x + i, y + j, {"#": EISEN, "r": ROST, "w": WEISS}[z])
    return b


def emaille(x, y):
    t = 4 if x < 6 else 3 if x < 13 else 2
    return max(0, t - (y >= 6) - (y >= 8) + (y == 0 and x < 13))


wand = Bild(15, 9).je(lambda x, y, _: E[emaille(x, y)])
wand.rechteck(1, 1, 2, 5, E[5]).rechteck(1, 1, 1, 2, E[6])
flicken(wand, 11, 5, (".ww", "w#r", "w##"))
# Seiten und hinten: eine Stufe heller, damit sich die dunklen Henkel abheben; der Abplatzer sitzt unten an der Ecke, weit neben ihnen
wand_b = Bild(15, 9).je(lambda x, y, _: ("#e4524a" if y == 0 else "#ba2d33" if y < 6 else "#a8232b" if y < 8 else "#8c1a24"))
wand_b.rechteck(1, 1, 1, 5, E[5])
flicken(wand_b, 13, 6, ("w#", "w#", ".w"))
schulter = Bild(4, 8).je(lambda x, y, _: E[5 if y in (0, 7) else 4 if x == 1 else 3])
rand = Bild(1, 3).je(lambda x, y, _: ("#8a5f54", "#46292a", "#1e1214")[y])


# ------------------------------------------------------------------ Spaghetti

# Je Seite eines Bündels zwei Nudeln (Licht, Grund) mit Rille dazwischen; sie schlingern um einen Bildpunkt
nudeln = Bild(6, 14, N[0])
for y in range(14):
    for x, ab in ((0, 8), (3, 3)):
        x += y >= ab
        nudeln.punkt(x, y, N[3]).punkt(x + 1, y, N[2])
    if 3 <= y < 8:
        nudeln.punkt(2, y, N[1])      # wo die Rille zwei breit würde, wölbt sich die Nudel
nudeln_u = Bild(3, 1).je(lambda x, y, _: W[(3, 0, 2)[x]])      # Unterseite, gestreckt: spart Flächen
# Strähne: unten verschieden lang ausgefranst
ende = Bild(6, 18).je(lambda x, y, _: nudeln.p[min(y, 13)][x])
for x, y0 in enumerate((18, 18, 18, 16, 16, 16)):
    ende.loeschen(lambda a, b, x=x, y0=y0: a == x and b >= y0)
schlinge = Bild(7, 9)
for y, zeile in enumerate(("321.321",) * 7 + ("3322221", ".12211.")):
    for x, z in enumerate(zeile):
        if z != ".":
            schlinge.punkt(x, y, (0, "#c8702a", "#ffb455", "#ffdf98")[int(z)])


# ------------------------------------------------------------------ Belag

def lauf(b, laenge, grund):
    """Soße läuft von oben herunter: je Spalte ``laenge`` Bildpunkte, dunkler Saum, Glanz"""
    for x, n in enumerate(laenge):
        for y in range(n):
            glanz = x in (1, 4) and y < 3
            saum = y == n - 1 or (x and laenge[x - 1] <= y) or (x + 1 < len(laenge) and laenge[x + 1] <= y and y == n - 1)
            b.punkt(x, y, S[1] if saum else S[3] if glanz else grund)
    return b


belag = Bild(6, 11).je(lambda x, y, _: N[(3, 2, 0)[x % 3]])
lauf(belag, (4, 6, 6, 4, 6, 4), S[2])
kamm = Bild(6, 11).je(lambda x, y, _: N[(3, 2, 0)[x % 3]])
lauf(kamm, (6, 9, 9, 6, 9, 6), S[2])
voll = Bild(3, 2).je(lambda x, y, _: S[int(("243", "211")[y][x])])

kloss = Bild(3, 2).je(lambda x, y, _: F[int(("342", "231")[y][x])])
# Mulde: Schatten oben links, Licht unten rechts, Ecken in der Farbe des Randes
mulde = Bild(5, 6).je(lambda x, y, _: H[int(("41124", "11222", "12222", "22223", "22233", "42344")[y][x])])
stiel = Bild(2, 6).je(lambda x, y, _: H[int(("43", "43", "43", "32", "32", "44")[y][x])])

blatt = Bild(5, 6).vieleck([(2.5, -0.4), (4.6, 1.8), (4.8, 3.4), (3.2, 5.6), (2.5, 6.5), (1.8, 5.6), (0.2, 3.4), (0.4, 1.8)], G[2])
blatt.je(lambda x, y, f: f and (G[3] if x == 2 else G[1] if (x > 2 and (x + y) % 2) else G[2])).punkt(2, 5, G[0])

TEXTURES = {
    "wand": wand.tex(texel=0.5), "wand_b": wand_b.tex(texel=0.5), "schulter": schulter.tex(fit=True), "rand": rand.tex(fit=True),
    "nudeln": nudeln.tex(texel=0.4), "nudeln_u": nudeln_u.tex(fit=True), "ende": ende.tex(fit=True), "schlinge": schlinge.tex(texel=0.4),
    "belag": belag.tex(fit=True), "kamm": kamm.tex(fit=True), "voll": voll.tex(fit=True),
    "kloss": kloss.tex(fit=True), "mulde": mulde.tex(fit=True), "holz": stiel.tex(fit=True), "blatt": blatt.tex(fit=True),
    "nichts": {"palette": {"n": N[2]}, "rows": ["."], "fit": True},
}


def seiten(rest=None, **je):
    """Jede Fläche nennen: ohne Angabe ``rest`` (Voreinstellung: nichts zeichnen)"""
    return {f: je.get(f, rest or "nichts") for f in ("front", "back", "left", "right", "top", "bottom") if je.get(f, 1)}


RUND = seiten("rand", top=0)
USE = {
    "wand_gy": seiten(front="wand", back="wand_b", top="schulter"), "wand_gx": seiten(left="wand_b", right="wand_b", top="schulter"),
    "wand_sy": seiten(front="wand", back="wand_b", top="schulter"), "wand_sx": seiten(left="wand_b", right="wand_b", top="schulter"),
    "schulter_*": seiten("wand_b", top="schulter", bottom="nichts"),
    "rand_*": RUND, "loch": RUND, "griff": {"front": "rand", "back": "rand", "left": "rand", "right": "rand", "top": "rand", "bottom": "nichts"},
    "nudeln": seiten(front="nudeln", right="nudeln", left="nudeln_u", back="nudeln_u"), "belag": seiten(front="belag", right="belag", left="nudeln_u", back="nudeln_u"),
    "kamm": seiten(front="kamm", right="kamm"), "straehne": seiten("nudeln_u", front="ende", right="ende", top="nichts", bottom="nichts"),
    "schlaufe": seiten("schlinge", back="nichts", bottom="nichts"), "schlinge": seiten(top="schlinge", back="schlinge"),
    "kloss": seiten("kloss", bottom="nichts"), "kloss_quer": seiten("kloss", bottom="nichts", top="nichts"), "kappe": seiten("voll", bottom="nichts"),
    "laffe": {"front": "holz", "back": "nichts"}, "mulde": seiten(front="mulde"), "blatt": seiten(front="blatt", back="blatt"),
}
COLORS = {"nudeln": "#f0b868", "belag": "#e8904c", "schlaufe": "#ffc668", "schlinge": "#ffc668", "straehne": "#f0b868", "wand_*": "#c5363a", "schulter_*": "#c5363a", "kloss*": "#8a5834", "kamm": "#d8542c", "laffe": "#d29a62", "griff": "#6b4a42"}
