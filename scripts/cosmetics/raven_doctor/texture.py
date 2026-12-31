"""
Rabendoktor – Texturen: Hut und Maske fast schwarzviolett, davor ein ochsenblutroter Schnabel mit hellem First und dunklem
Hornhaken. Weil das ganze Teil leuchtet, tragen nur Gläser, Gift und der gestickte Rabenfuß volle Neontöne.
"""
from malen import Bild

HUT = ["#0f0a14", "#17101d", "#21172a", "#2d1f38", "#45304f", "#674a6c"]  # dunkel … Lichtkante
LEDER = ["#2e1218", "#571f26", "#7c2f2e", "#9c4232", "#dd8248", "#fbc486"]
KUPFER = ["#4f2226", "#8a4430", "#c8744a"]
PINK = ["#6e1455", "#b8297f", "#ff4fb0", "#ff8fcc", "#ffe0f0"]
TUERKIS = ["#125a66", "#22a3a0", "#54f0e2", "#a4fff0", "#f0fffa"]
ORANGE = ["#7a2a1c", "#cf5426", "#ff8a3c", "#ffbb66", "#fff0c4"]


def maske():
    b = Bild(14, 12).je(lambda x, y, _: HUT[3] if y < 8 else HUT[1])
    # Nasensteg mit Schnürung, am Kiefer eine Naht mit Niete
    b.rechteck(6, 0, 2, 6, HUT[0]).rechteck(5, 1, 4, 1, HUT[5]).rechteck(5, 3, 4, 1, HUT[5])
    b.rechteck(0, 8, 14, 1, HUT[4]).rechteck(0, 9, 14, 1, HUT[0])
    return b.punkt(0, 10, KUPFER[2]).punkt(13, 10, KUPFER[2])


def seite():
    # Spalte 0 vorn: Maskenleder mit drei Atemlöchern, Naht, dahinter die Haube in zwei Bahnen
    def farbe(x, y, _):
        if x == 6:
            return HUT[4]
        if x == 7:
            return HUT[0]
        if x < 6 and y in (8, 9):
            return HUT[4] if y == 8 else HUT[0]
        if y == 6 and x in (1, 3, 5):
            return HUT[0]
        if x == 10 and y < 8:
            return HUT[2]
        return HUT[3] if y < 8 else HUT[1]

    return Bild(14, 12).je(farbe)


def hinten():
    b = Bild(13, 12).je(lambda x, y, _: {1: HUT[4], 2: HUT[0], 10: HUT[0], 11: HUT[4]}.get(x, HUT[3] if y < 4 else HUT[2] if y < 11 else HUT[1]))
    # eingestickter Rabenfuß
    fuss = ["p..p..p", "p..p..p", ".p.p.p.", "..qtq..", "...q...", "...p..."]
    for j, zeile in enumerate(fuss):
        for i, f in enumerate(zeile):
            if f != ".":
                b.punkt(3 + i, 4 + j, {"p": PINK[2], "q": PINK[1], "t": TUERKIS[2]}[f])
    return b


def schnabel():
    # gekachelt ab der Oberkante jedes Würfels: First, Ober- und Unterschnabel beginnen jeweils mit einer hellen Lippe
    reihen = [LEDER[4], LEDER[3], LEDER[2], LEDER[1], LEDER[0]]
    return Bild(1, 5).je(lambda x, y, _: reihen[y])


def first():
    # die Ränder sind dunkler: so läuft der First auch von vorn gesehen als heller Grat bis zum Haken
    return Bild(5, 2).je(lambda x, y, _: (LEDER[2] if y == 1 else LEDER[5]) if x == 2 else LEDER[4] if x in (1, 3) else LEDER[1])


def glas():
    b = Bild(11, 11).kreis(5.5, 5.5, 5.4, PINK[0]).kreis(5.5, 5.5, 4.4, PINK[2])
    b.kreis(5.5, 5.5, 2.6, TUERKIS[1]).kreis(5.5, 5.5, 1.6, TUERKIS[2]).punkt(5, 5, TUERKIS[4])
    for x, y in ((3, 2), (2, 3), (3, 3), (2, 2)):
        b.punkt(x, y, PINK[4])
    for x, y in ((8, 7), (7, 8), (8, 8)):
        b.punkt(x, y, PINK[3])
    return b


def kupfer():
    return Bild(1, 3).je(lambda x, y, _: [KUPFER[2], KUPFER[1], KUPFER[0]][y])


def krempe():
    # nur vorn und hinten eine Lichtkante: an den Stößen läuft das Leder durch
    def farbe(x, y, _):
        r = min(y, 19 - y)
        return HUT[5] if r == 0 else (KUPFER[1] if x % 2 else HUT[2]) if r == 1 else HUT[3] if r < 5 else HUT[2]

    return Bild(4, 20).je(farbe)


def krempe_aussen():
    def farbe(x, y, _):
        r = min(y, 13 - y, 1 - x)
        return HUT[5] if r == 0 else (KUPFER[1] if y % 2 else HUT[2])

    return Bild(2, 14).je(farbe)


def leder():
    # oben Lichtkante und Kupferstiche wie an der Krempe, darunter eine Knickfalte
    b = Bild(10, 5).je(lambda x, y, _: [HUT[5], KUPFER[1] if x % 2 else HUT[2], HUT[3], HUT[2], HUT[1]][y])
    return b.rechteck(3, 3, 5, 1, HUT[0]).rechteck(3, 4, 5, 1, HUT[4])


def band():
    return Bild(1, 3).je(lambda x, y, _: ["#4a2a48", "#2b1c2e", "#1a1020"][y])


def gift(f):
    b = Bild(4, 4).je(lambda x, y, _: [f[3], f[2], f[2], f[1]][y])
    return b.rechteck(3, 1, 1, 2, f[1]).punkt(1, 1, f[4]).punkt(1, 2, f[4]).punkt(2, 2, f[3])


def feder():
    formen = ["...t...", "..tt...", "..tkt..", "..ukp..", ".pdkdp.", ".pdkdp.", "pddkd..", "pddkddp", ".pdkddp", "pddkddp", "pddkddp", "..dkdp.", ".pdkdp.", "..dkd..", "...k..."]
    farben = {"t": TUERKIS[2], "u": TUERKIS[1], "k": HUT[5], "p": PINK[1], "d": HUT[2]}
    return Bild(7, 15).je(lambda x, y, _: PINK[0] if formen[y][x] == "p" and y > 7 else farben.get(formen[y][x]))


_s = seite()
TEXTURES = {
    "maske": maske().tex(fit=True),
    "seite": _s.tex(fit=True),
    "seite_m": _s.spiegel().tex(fit=True),
    "hinten": hinten().tex(fit=True),
    "schnabel": schnabel().tex(texel=0.5),
    "first": first().tex(fit=True),
    "glas": glas().tex(texel=0.26),
    "kupfer": kupfer().tex(fit=True),
    "krempe": krempe().tex(fit=True),
    "krempe_aussen": krempe_aussen().tex(fit=True),
    "leder": leder().tex(fit=True),
    "band": band().tex(fit=True),
    "pink": gift(PINK).tex(texel=0.5),
    "tuerkis": gift(TUERKIS).tex(texel=0.5),
    "orange": gift(ORANGE).tex(texel=0.5),
    "feder": feder().tex(texel=0.62),
}

RUND = ("front", "back", "left", "right")
USE = {
    "haube": {"front": "maske", "left": "seite", "right": "seite_m", "back": "hinten", "bottom": "band"},
    "schnabel": {"left": "schnabel", "right": "schnabel", "front": "schnabel", "top": "first"},
    "kiefer": {s: "kupfer" for s in ("front", "left", "right")},
    "horn": {"left": "band", "right": "band", "front": "band", "top": "first"},
    "fassung": {s: "kupfer" for s in ("front", "left", "right")},
    "schnalle": {s: "kupfer" for s in (*RUND, "top")},
    "hutband": {s: "kupfer" for s in (*RUND, "top")},
    "glas": {"front": "glas"},
    "krempe": {"top": "krempe", "bottom": "band"},
    "krempe_aussen": {"top": "krempe_aussen", "bottom": "band"},
    "krone_seite": {"left": "leder", "right": "leder", "front": "band", "back": "band"},
    "krone_vorn": {"front": "leder", "back": "leder", "left": "band", "right": "band"},
    "krone_oben": {s: "band" for s in RUND} | {"top": "krempe"},
    "band": {s: "band" for s in RUND},
    "gift_pink": {s: "pink" for s in ("front", "left", "right")},
    "gift_tuerkis": {s: "tuerkis" for s in ("front", "left", "right")},
    "gift_orange": {s: "orange" for s in ("front", "left", "right")},
    "korken": {s: "kupfer" for s in (*RUND, "top")},
    "feder": "feder",
}
COLORS = {"fassung": KUPFER[2], "krempe*": HUT[4], "glas": PINK[0]}
