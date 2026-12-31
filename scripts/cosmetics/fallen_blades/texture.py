"""Klingen fast schwarz mit zwei langen Facetten, nur die Schneiden glühen: je Paar eine Farbe von Orange bis Türkis."""
import math

from malen import Bild, mische

RUECKEN, HELL, DUNKEL, GLANZ, KANTE = "#17121c", "#4a3650", "#241a2a", "#6a4f70", "#6a4a68"
# dunkel (Wurzel), satt (Spitze), hell (nur Glanzpunkte)
FARBEN = {"o": ("#e25a1c", "#ff8a3c", "#ffd2a0"), "p": ("#cf1f62", "#ff3d7f", "#ffb0c8"), "v": ("#7430dc", "#a24dff", "#dcb4ff"), "t": ("#1fb0b0", "#3fe6d8", "#c4fff2")}
SCHEIN = {"o": "#a8321c", "p": "#8c1c4c", "v": "#5a2a9c", "t": "#1c6c6e"}  # Widerschein der Schneide auf der Klinge


def klinge(b, h, spanne, art, grat=None, rand=(1, 1), glimm=0.42, streif=(0.36, 0.62), glanz=None):
    """``spanne(y)`` → (links, rechts) in Bildpunkten, y = 0 ist die Spitze. ``rand``: glüht links, rechts.
    ``grat(y)``: Kante zwischen heller und dunkler Facette. ``streif``: Lichtstreifen von … bis (Anteil der Länge)."""
    form = Bild(b, h)
    form.je(lambda x, y, _: "#000000" if spanne(y) and spanne(y)[0] <= x + 0.5 < spanne(y)[1] else None)
    wurzel, satt, hell = FARBEN[art]

    def glut(y):
        return satt if y < h * 0.55 else mische(satt, wurzel, 0.5) if y < h * 0.78 else wurzel

    def ton(x, y, f):
        if f is None:
            return None
        l, r = form._leer(x - 1, y), form._leer(x + 1, y)
        o, u = form._leer(x, y - 1), form._leer(x, y + 1) and y < h - 1
        if (l and rand[0]) or (r and rand[1]) or o or u:
            return glut(y)
        a, e = spanne(y)
        d = x + 0.5 - (grat(y) if grat else (a + e) / 2)
        grund = HELL if d < -0.01 else DUNKEL
        # schräger Lichtstreifen über beide Facetten
        lage = y - (h * (streif[0] + streif[1]) / 2) + (x - b / 2) * 1.6
        if abs(lage) < h * (streif[1] - streif[0]) / 2 and d < -0.01:
            grund = GLANZ
        if (rand[0] and form._leer(x - 2, y)) or (rand[1] and form._leer(x + 2, y)):
            grund = mische(grund, SCHEIN[art], glimm)
        return grund

    bild = form.kopie().je(ton)
    erste = next(y for y in range(h) if any(form.p[y]))
    for x in range(b):
        if form.p[erste][x]:
            bild.punkt(x, erste, hell)
    if glanz:
        bild.punkt(*glanz, hell)
    return bild


def gerade(b, stufen):
    """Gerade Klinge aus halben Breiten: ``stufen`` je Zeile ab der Spitze, die letzte gilt bis zur Wurzel."""
    return lambda y: (b / 2 - stufen[min(y, len(stufen) - 1)], b / 2 + stufen[min(y, len(stufen) - 1)])


def flamme(y):
    # Flammenschwert: drei klare Bögen, an jedem Scheitel züngelt ein Zacken zur Spitze hin nach außen
    if y < 7:
        return ((5, 6), (5, 7), (5, 8), (4, 8), (4, 9), (4, 10), (4, 12))[y]
    lage = (y + 4) % 10
    bogen = (1.5, 1.5, 1.5, 0.5, -0.5, -1.5, -1.5, -1.5, -0.5, 0.5)[lage]
    return 2.5 + bogen - (lage == 5), 9.5 + bogen + (lage == 0)


def breit(y):
    w = 0.5 + (y + 1) // 2 if y < 8 else 4.5 if y < 21 else 5.5
    return 5.5 - w, 5.5 + w


def saebel(y):
    # Bogen: Spitze zieht nach oben (links), der Bauch liegt außen
    t = 1 - (y + 0.5) / 24
    m = 6.2 + 1.5 * math.sin(t * math.pi * 0.75) - 5.4 * t ** 2.3
    w = 2.3 * min(1, 0.12 + (y + 0.5) / 8) + 0.1
    return m - w, m + w


def zahn(y):
    w = min(1, 0.1 + (y + 0.5) / 7)
    zacke = ((y + 4) % 5) / 4
    return 8 - w * (4.8 + 3.2 * zacke), 8 - (1 - w) * 3.4


T = {}
T["flamme"] = klinge(12, 30, flamme, "o", streif=(0, 0))
T["breit"] = klinge(11, 28, breit, "o", streif=(0.22, 0.42), glanz=(1, 13))
for y in range(6, 28):  # Hohlkehle mit heller Kante links
    T["breit"].punkt(5, y, RUECKEN).punkt(4, y, KANTE)
T["saebel"] = klinge(10, 24, saebel, "p", grat=lambda y: math.ceil(saebel(y)[0] - 0.5) + 3, streif=(0, 0), glanz=(4, 11))

# abgebrochen: die Spitze schwebt davor, beide Bruchkanten laufen gleich schräg und passen zusammen
oben, unten = (9, 9, 10, 10, 11, 11, 12), (15, 15, 16, 16, 17, 17, 18)
b = klinge(7, 26, gerade(7, (0.5, 0.5, 1.5, 2.5, 3.5)), "p", grat=lambda y: 3.5, streif=(0.7, 0.9))
b.je(lambda x, y, f: None if oben[x] <= y < unten[x] else "#ffd0dc" if y in (oben[x] - 1, unten[x]) else f)
for x, y in ((1, 11), (4, 13)):
    b.rechteck(x, y, 2, 2, FARBEN["p"][1])
T["bruch"] = b

T["rune"] = klinge(7, 23, gerade(7, (0.5, 1.5, 2.5, 3.5)), "v")
T["rune"].rechteck(1, 4, 5, 19, RUECKEN)
for i, zeile in enumerate(".#. #.# #.# .#. ... ... .#. ### .#. .#. ... ... #.. ##. .## ..#".split()):
    for j, a in enumerate(zeile):
        if a == "#":
            T["rune"].punkt(2 + j, 4 + i, "#e8c4ff")
T["zahn"] = klinge(8, 22, zahn, "v", grat=lambda y: 5.5)
T["ritter"] = klinge(8, 20, gerade(8, (1, 2, 2, 3, 3, 4)), "t", glanz=(0, 10))
T["rapier"] = klinge(3, 21, gerade(3, (0.5, 0.5, 1.5)), "t", glanz=(0, 10))

TEXTURES = {k: b.tex(fit=True) for k, b in T.items()}
TEXTURES["flamme_m"] = T["flamme"].spiegel().tex(fit=True)
TEXTURES["leer"] = {"palette": {"a": RUECKEN}, "rows": ["."], "fit": True}
for k, (dunkel, satt, hell) in FARBEN.items():
    TEXTURES["stein_" + k] = {"palette": {"a": hell, "b": satt, "c": dunkel}, "rows": ["ab", "bc"], "fit": True}

# Heft: vier Zeilen Metall mit einer Lichtkante oben, darunter die rote Wicklung
heft = Bild(2, 12)
heft.je(lambda x, y, _: ("#b98aa0", "#57405a", "#57405a", "#2a1c2c")[y] if y < 4 else ("#8e3a3c", "#5a2a2e", "#331a22")[(y + x) % 3])
TEXTURES["heft"] = heft.tex(texel=0.5)
TEXTURES["metall"] = {"palette": {"a": "#b98aa0", "b": "#57405a", "c": "#2a1c2c"}, "rows": ["ab", "bc"], "fit": True}

LAGE = lambda n: {"all": "leer", "front": n}
VOLL = lambda n, m=None: {"all": "leer", "front": n, "back": m or n}
SICHT = lambda n: {"front": n, "back": n}
USE = {
    "kl_flamme": VOLL("flamme", "flamme_m"), "kl_saebel": LAGE("saebel"), "kl_bruch": LAGE("bruch"), "kl_zahn": LAGE("zahn"),
    "kl_breit": VOLL("breit"), "kl_rune": VOLL("rune"), "kl_ritter": VOLL("ritter"), "kl_rapier": VOLL("rapier"),
    "heft": {f: "heft" for f in ("front", "back", "left", "right")}, "ring": SICHT("metall"),
} | {n: SICHT(n) for n in ("stein_o", "stein_p", "stein_v", "stein_t")}
