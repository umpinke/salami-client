"""Ringe aus gewickeltem Stroh, dunkler Holzrahmen, bunte Federn, freche Mitte."""
import math

from malen import Bild, heller

ROT = ["#7c1428", "#b8283a", "#d8323c", "#e84640", "#f65c48"]
CREME = ["#d9a57c", "#f7d0a4", "#ffdcb4", "#ffe6c4", "#ffeccf"]
PINK = ["#a81c62", "#e0408a", "#ff70b2", "#ff9cca", "#ffd6ea"]
HOLZ = ["#1f1014", "#2c181a", "#3a2220", "#543028", "#74452f"]


def achteck(x, y, r):
    x, y = abs(x), abs(y)
    return max(x, y, (x + y) * math.sqrt(0.5)) < r


def stroh(n, aussen, ringe, loch=0.0):
    """n×n Bildpunkte; ``ringe``: (Außenradius, Farbreihe) von innen nach außen. Jeder Ring ein gedrehtes Strohseil: Bündel
    von drei Punkten (Kerbe, Grund, Licht), schräg gewickelt und ohne Bruch um den ganzen Ring."""
    m = n / 2

    def regel(x, y, _):
        dx, dy = x + 0.5 - m, y + 0.5 - m
        r = math.hypot(dx, dy)
        if not aussen(dx, dy, r) or r < loch:
            return None
        innen = 0
        for rand, farben in ringe:
            if r < rand:
                break
            innen = rand
        mitte = (innen + min(rand, innen + 2.2)) / 2
        buendel = round(2 * math.pi * mitte / 3)
        t = math.atan2(dy, dx) / (2 * math.pi) * buendel + (r - innen) * 0.3
        ton = (1, 2, 3)[int((t % 1) * 3)]
        licht = (-dx - dy) / (r + 0.01)          # von oben links
        if licht > 1.0 and ton == 3:
            ton = 4
        if licht < -1.2 and ton == 3:
            ton = 2
        return farben[ton]

    return Bild(n, n).je(regel)


def einstich(b, x, y, farben):
    """Loch eines herausgezogenen Pfeils: Schatten oben links, ausgefranster Halm unten rechts."""
    b.punkt(x, y, "#4a1420")
    b.punkt(x - 1, y - 1, farben[0])
    b.punkt(x, y - 1, farben[0])
    b.punkt(x + 1, y + 1, "#ffdcb4" if farben is ROT else CREME[4])


gross = stroh(23, lambda x, y, r: achteck(x, y, 11.1), ((7.4, ROT), (9.4, CREME), (30, ROT)), loch=7.4)
einstich(gross, 13, 2, CREME)
einstich(gross, 19, 15, ROT)
stufe = stroh(15, lambda x, y, r: r < 7.4, ((3.2, PINK), (5.5, CREME), (7.5, ROT)), loch=3.1)
einstich(stufe, 11, 5, CREME)
einstich(stufe, 3, 11, ROT)

# Mitte: zwinkert und streckt die Zunge heraus
G = [
    "....hhhh....",
    "..hh3322hh..",
    ".h34322222h.",
    ".h4kk22222h.",
    "h33wk22kk22h",
    "h32kk2k22k2h",
    "h3222222222h",
    "h2k222222k2h",
    ".h2kkkkkk2h.",
    ".h2kkRRRk21.",
    "..h1kRrR11..",
    "....1RrR....",
]
mitte = Bild(12, 12).je(lambda x, y, _: {".": None, "k": "#3a0a22", "r": "#d8323c", "R": "#ff7a5c", "w": "#fff0e6", "h": "#ffa2ca"}.get(G[y][x]) or (PINK[int(G[y][x])] if G[y][x].isdigit() else None))

# Holz: Maserung längs, zwei Nägel, Endkerben
balken = Bild(11, 3).je(lambda x, y, _: HOLZ[(4, 3, 2)[y] - (x in (0, 10))])
balken.punkt(5, 1, "#ff9a6a")
streifen = Bild(1, 3).je(lambda x, y, _: ("#80492f", "#543028", "#3a2220")[y])          # Schmalseiten von Holz und Leder

schaft = Bild(1, 14).je(lambda x, y, _: ("#ffd9a8", *["#d8323c"] * 2, *["#b87446"] * 3, *["#96583a"] * 4, *["#6b3d2a"] * 4)[y])


def feder(dunkel, grund, hell, zeilen=("h...h", "gh.hg", "gg.gg", "gg.gg", "dg.gd", ".d.d.")):
    """Kiel in der Mitte, oben schräg geschnitten, Äste nach oben außen."""
    w = heller(hell, 0.3)
    return Bild(len(zeilen[0]), len(zeilen)).je(lambda x, y, _: {"h": w, "g": hell if y < 2 else grund, "d": dunkel}.get(zeilen[y][x]))


GELB = ("#cc5a20", "#ffa448", "#ffca90")
FEIN = ("h.....h", "hh...hh", "ggh.hgg", "ggg.ggg", "dgg.ggd", ".dg.gd.", "..d.d..")
FEDERN = {
    "tuerkis": feder("#25b3ae", "#5ff2e4", "#a0fff4"), "violett": feder("#6a32b4", "#a566e8", "#c896ff"),
    "orange": feder("#b02c18", "#ff6a34", "#ff9468", ("h...h", "gh.hg", "gg.gg", "gg.gg", "gg.gg", "dd.dd")),
    "pink": feder("#c02468", "#ff4f9a", "#ff86bb"), "rot": feder("#b01c34", "#ff4c50", "#ff8a74"), "gelb": feder(*GELB, FEIN),
}

# gespaltener Pfeil: zwei auseinandergebogene Schafthälften, außen je eine Feder, dazwischen Luft; darüber der Meisterschuss
V = [
    "w.kh.......hk.w",
    "wwkh.......hkww",
    "rrrkh.....hkrrr",
    "wwwkh.....hkwww",
    ".wwwkh...hkwww.",
    "..ww.kh.hk.ww..",
    ".....kh.hk.....",
    "......k.k......",
]
gespalten = Bild(15, 15).je(lambda x, y, _: {"w": "#ffdcae", "r": "#e8404a", "k": "#b8703e", "h": "#ffc890"}.get(V[y - 7][x]) if y > 6 else None)
for y in range(7):
    for x in range(7):
        gespalten.punkt(4 + x, y, FEDERN["gelb"].p[y][x])

# Riemen: dunkle Kanten, Naht in der Mitte; oben beginnt das Bild mit der Kupferschnalle
kupfer = {"L": "#f0935c", "c": "#c8643c", "D": "#8a3c28", "k": "#3a2220", "e": "#80492f", "b": "#6b3d2a", "s": "#c98a5c", "d": "#55301f"}
RIEMEN = ["LLc", "ckc", "cDD"] + ["ebd", "ebd", "esd"] * 7
leder = Bild(3, 24).je(lambda x, y, _: kupfer[RIEMEN[y][x]])
leder_q = Bild(3, 3).je(lambda x, y, _: kupfer[("eee", "bsb", "ddd")[y][x]])


TEXTURES = {
    "stroh": gross.tex(fit=True), "stufe": stufe.tex(fit=True), "mitte": mitte.tex(fit=True), "leer": {"palette": {"a": "#7c1c30"}, "rows": ["."]},
    "balken": balken.tex(fit=True), "streifen": streifen.tex(fit=True), "schaft": schaft.tex(fit=True), "leder": leder.tex(0.5), "leder_q": leder_q.tex(0.5),
    "gespalten": gespalten.tex(fit=True),
    **{f"f_{k}": v.tex(fit=True) for k, v in FEDERN.items()},
}
S = ("front", "back", "left", "right")


def nur(bild, *seiten):
    """Bild auf diesen Seiten, die übrigen ganz durchsichtig."""
    return {"all": "leer", **{s: bild for s in seiten}}


QUER = {"front": "leder_q", "left": "streifen", "right": "streifen"}
USE = {
    "stroh": nur("stroh", "back"), "stufe": nur("stufe", "back"), "mitte": nur("mitte", "back"), "gesicht": nur("mitte", "front"),
    "kern": {"back": "leer"},
    "holz": {"back": "balken", "top": "streifen", "bottom": "streifen"},
    "schaft": {f: "schaft" for f in S},
    "gespalten": nur("gespalten", "front", "back"),
    "gurt*": {f: "leder" for f in ("front", "top")},
    **{f"gurt_{k}": QUER for k in ("seite", "hinten", "bauch", "quer", "schild")},
    **{f"feder_{k}_a": nur(f"f_{k}", "front", "back") for k in FEDERN if k != "gelb"},
    **{f"feder_{k}_b": nur(f"f_{k}", "left", "right") for k in FEDERN},
    # eine Farbgruppe je Feder statt zwei (spart Teile)
    **{f"feder_{k}_?": nur(f"f_{k}", *S) for k in ("orange",)},
}
