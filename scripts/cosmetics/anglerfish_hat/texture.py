"""Pflaumenschwarze Haut in Facetten, darauf Leuchtpunkte; Flossen mit Strahlen und zerfranster Haut dazwischen."""
from malen import Bild, mische, verlauf

T0, T1, T2, T3, KANTE, GRAT = "#170a20", "#22102e", "#2e153d", "#3c1a4e", "#4a1d5c", "#6a2c7e"
PINK, PINK_H, PINK_D = "#ff4fa3", "#ffc2dd", "#c23a86"


TON = {"0": T0, "1": T1, "2": T2, "3": T3, "k": KANTE, "g": GRAT, "p": PINK, "h": PINK_H, "d": PINK_D}


def raster(zeilen, breiten, hoehen):
    """Bild aus wenigen großen Feldern in Bildpunkt-Maß: gleiche Nachbarreihen kosten im Spiel nur eine Fläche."""
    zeilen = [z.replace(" ", "") for z in zeilen]
    b = Bild(sum(breiten), sum(hoehen))
    y = 0
    for zeile, h in zip(zeilen, hoehen):
        x = 0
        for zeichen, w in zip(zeile, breiten):
            b.rechteck(x, y, w, h, TON[zeichen])
            x += w
        y += h
    return b


def flosse(oben, toene):
    """Flosse mit Ansatz links: gezeichnet ist nur die obere Hälfte samt Mittelreihe, unten steht sie gespiegelt."""
    zeilen = [*oben, *oben[-2::-1]]
    return Bild(len(oben[0]), len(zeilen)).je(lambda x, y, _: toene.get(zeilen[y][x]))


def kamm():
    """Rückenkamm: drei Stacheln, dazwischen durchhängende Haut; spiegelgleich, darum reicht ein Bild für beide Seiten."""
    stacheln = ((1, 5), (5, 7), (9, 5))

    def farbe(x, y, _):
        hoch = 6 - y
        fuss, spitze = min(stacheln, key=lambda t: abs(t[0] - x))
        weg = abs(fuss - x)
        if weg == 0:
            return verlauf(["#6a2c7e", "#a03482", "#e0459a", PINK, PINK_H], 7)[int(hoch / spitze * 7)] if hoch < spitze else None
        return mische("#4a1d5c", "#a83080", hoch / 4) if hoch < spitze - 1.5 - weg * 1.2 else None

    return Bild(11, 7).je(farbe)


def auge(pupille):
    """Schielauge: Die Pupille klemmt in der oberen Ecke zur Nase hin, der rote Ring bleibt rundum stehen."""
    b = Bild(6, 6, "#ff9d3c")
    b.je(lambda x, y, f: "#d9601f" if y == 5 else "#ffc861" if y < 3 else f)
    x, y = pupille
    b.rechteck(x - 1, y - 1, 4, 4, "#d8344f").rechteck(x, y, 2, 2, "#12060f").punkt(x, y, "#f2ffe9")
    return b.rechteck(4 if x < 3 else 0, 1, 2, 1, "#fff0b8")


def koeder():
    zeilen = ("tsst", "swws", "swws", "tsst")
    return Bild(4, 4).je(lambda x, y, _: {"t": "#3df5e0", "s": "#7cfbe9", "w": "#e4fff8"}[zeilen[y][x]])


def schimmer():
    b = Bild(11, 11)
    for i, farbe in ((0, "#3df5e0"), (1, "#a8fff2")):
        for x, y in ((5, i), (i, 5), (10 - i, 5), (5, 10 - i)):
            b.punkt(x, y, farbe)
    return b.rechteck(5, 9, 1, 2, None)  # unten keiner: Dort läuft die Angel vorbei


# Zähne wie Glas: am Zahnfleisch rosig, dann warmes Elfenbein, zur Spitze hin weiß, eine Kante hell. Kachelt von oben, damit Hülse und Kern zusammenpassen.
ZAHN = ("#e0a2a0",) + ("#ecebc6",) * 3 + ("#f8f8dc",) * 3 + ("#fffff2",) * 9


def zahn(breit):
    return Bild(breit, 16).je(lambda x, y, _: mische(ZAHN[y], "#ffffff", 0.5) if x == 0 and breit > 1 else ZAHN[y])


# Seitenflossen dunkel, nur die Spitzen leuchten; der gegabelte Schwanz ist die hellste Flosse
F = flosse(("....cp.", "..dcmm.", ".dmdccp", "gdmmmm."), {"g": GRAT, "d": "#8a2f82", "c": PINK_D, "m": "#6a2670", "p": PINK})
S = flosse(("......pph", "....rppm.", "..rrpmmph", ".rrmmrpp.", "grmrrpm..", "grrpph..."), {"g": "#a03482", "r": "#e0459a", "p": "#ff6ab2", "h": PINK_H, "m": "#9a2c7c"})
N = kamm()
TEXTURES = {
    # eine Falte schräg über jede Platte: oben links hell, unten rechts dunkel, der Grat dazwischen leuchtet
    "haut": raster(("gkk", "33k", "3k1", "k10"), (1, 2, 1), (1, 2, 3, 2)).tex(fit=True),
    # Lichterkette: drei Punkte auf einer geschwungenen Linie, rundherum bis zum Schwanz; unten eine Facettenkante
    "seite": raster(("gkkkkkk", "3333p33", "3hp3333", "3pp333d", "kkkk221", "1111000"), (1, 1, 1, 2, 1, 1, 1), (1, 1, 1, 1, 2, 2)).tex(fit=True),
    "leiste": raster(("g k", "3 1"), (1, 2), (1, 2)).tex(fit=True),
    "maul": Bild(2, 3).je(lambda x, y, _: (("#5e1230", "#751a3a"), ("#8a2040", "#a02a48"), ("#c2304f", "#d8506a"))[y][x]).tex(fit=True),
    "zahn": zahn(2).tex(texel=0.5), "zahn_s": zahn(1).tex(texel=0.5),
    # von der Seite nur gewölbtes Glas: Die Pupille sitzt innen vorn, sonst hätte jedes Auge zwei
    "auge_s": Bild(3, 4).je(lambda x, y, _: (("#d9601f", "#ffb851")[y in (1, 2)], ("#a8361f", "#d9601f")[y in (1, 2)], (T1, T3)[y in (1, 2)])[x]).tex(fit=True),
    "auge_l": auge((1, 1)).tex(fit=True),
    "auge_r": auge((3, 1)).spiegel().kopfueber().tex(fit=True),
    "koeder": koeder().tex(fit=True),
    "schimmer": schimmer().tex(fit=True),
    "stiel": Bild(1, 4).je(lambda x, y, _: ("#ff4fa3", "#a03482", "#6a2c7e", "#4a1d5c")[y]).tex(fit=True),
    "flosse": F.tex(fit=True), "schwanz": S.tex(fit=True),
    "leer": {"palette": {"a": T1}, "rows": ["."]},
    "kamm": N.tex(fit=True),
}
RUND = ("front", "back", "left", "right")


def flach(**seiten):
    """Schmalseiten durchsichtig, sonst stünde dort ein voller Streifen"""
    return {"all": "leer", **seiten}


def nur(textur, *seiten):
    return {f: textur for f in seiten}


LEISTE = {**nur("leiste", *RUND), "top": "maul", "bottom": "leiste"}
SCHRAEG = {"bottom": "leiste", "top": "haut", "back": "haut", "front": "maul"}
ZAEHNE = {"front": "zahn", **nur("zahn_s", "left", "right"), **nur("leer", "back", "top")}
AUGE = {"left": "auge_s", "right": "leiste", "back": "leiste", **nur("leer", "top", "bottom")}
USE = {
    "seite": {**nur("seite", "left", "right"), "top": "leer"},
    "hinten": {"back": "seite", "top": "leer"}, "oben": {"top": "haut"}, "kern": {"top": "haut"}, 
    "ecke": {"left": "seite", "top": "leer"},
    "schulter_*": {"all": "haut", **nur("leiste", "front", "back")},
    "stirn": SCHRAEG, "nacken": SCHRAEG, "nackengrat": SCHRAEG, "bauch": SCHRAEG,
    "lippe_*": LEISTE, "kiefer*": LEISTE, "zunge": LEISTE, "wange": LEISTE,
    "winkel": {**nur("maul", "front", "left", "right"), **nur("leer", "back", "top")},
    "zahn_*": ZAEHNE,
    "auge_l": {"front": "auge_l", **AUGE}, "auge_r": {"front": "auge_r", **AUGE},
    "lid": nur("leiste", "front", "top"),
    "stiel": {**nur("stiel", *RUND), "bottom": "leer"},
    "koeder": {"all": "koeder"},
    "schimmer": flach(front="schimmer", back="schimmer"), "schimmer_q": flach(left="schimmer", right="schimmer"),
    **dict.fromkeys(("grat", "schlund", "schwanzstiel"), nur("leiste", "left", "right", "back", "top")),
    "flosse": flach(top="flosse", bottom="flosse"), "schwanz": flach(top="schwanz", bottom="schwanz"),
    "kamm": flach(left="kamm", right="kamm"),
}
