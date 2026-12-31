"""Faultierfell in überlappenden Büscheln mit fransigem Saum, schlafendes Gesicht, Schlafmaske, Schnecke mit Spiralhaus."""
from malen import Bild

F = ["#4a2826", "#6c3d2e", "#8e5a3f", "#ab7550", "#bf8c62", "#d4a87c", "#efd2a8"]  # Fell dunkel → hell


def zeilen(bild, farben):
    return Bild(len(bild[0]), len(bild)).je(lambda x, y, _: farben.get(bild[y][x]))


# ---- Fell: spitze Büschel aus drei, vier Strähnen, dazwischen dunkle Furchen; oben Schatten der Lage darüber, unten helle Spitzen
TON = {str(i): F[i] for i in range(7)}
fell = zeilen(["1112011",
               "2323132",
               "3424243",
               "3424243",
               "4434344",
               "5.64.5."], TON)
oben = zeilen(["232", "454"], TON)
# lange Strähnen für Arme und Beine: jede Spalte um ein, zwei Punkte versetzt, dunkle Furche dahinter, helle Spitze
strang = zeilen(["33134",
                 "34235",
                 "45242",
                 "42343",
                 "23254",
                 "34224",
                 ".6.46"], TON)
kurz = zeilen(["354", "354", "243"], TON)   # Schmalseiten, ohne Lücken: unten Schatten
# ---- Gesicht: heller Kreis, dunkle Augenstreifen, geschlossene Augen, rote Backen
H0, H1, H2 = "#e2bd92", "#f3dcbc", "#fdeed3"
GES = {"0": F[2], "1": F[3], "2": F[4], "a": H0, "b": H1, "c": H2, "s": "#9a6546", "d": "#6c3d2e", "k": "#24101c", "l": "#a06c4a", "r": "#ff9a9a", "q": "#f7bba0"}
halb = ["010120120",
        "010120120",
        "010120120",
        "011aabbbb",
        "1abbccccc",
        "1abbccccc",
        "1abssssbc",
        "1sksskssc",
        "ddskksbcc",
        "1dcccccbc",
        "1abbbbbbb",
        "0rrrqbbbb",
        "0rrrqbbbb",
        "0aqqbbbbb",
        "10aabbbbb",
        "10aabbbbb"]
g = zeilen([z + z[-2::-1] for z in halb], GES)
g.loeschen(lambda x, y: y < 3 and 1 < x < 15 or y >= 11 and 5 < x < 11)   # verdecken Maske und Schnauze
sch = zeilen(["bcpppppcb",
              "bcoPPPocb",
              "mccctcccm",
              "bmcctccmb",
              "bbmmmmmbb"], {"b": H1, "c": H2, "p": "#ffa6c2", "P": "#ff6f9f", "o": "#a62f5c", "m": "#4a2230", "t": "#d9a98c"})

# ---- Schlafmaske: Pflaume mit rosa Saum und gestickten Wimpern
mas = zeilen([".pppppppppppp.",
              "p222222222222p",
              "pw22w2222w22wp",
              "p1ww111111ww1p",
              "p11111pp11111p",
              ".ppppp..ppppp."], {"p": "#b8487c", "w": "#ffc4d6", "1": "#3f2244", "2": "#57305a"})

# ---- Blüte, Moos, Schnecke, Krallen
bl = zeilen(["..qpq..",
             "..ppp..",
             "qpPyPpq",
             "pppYppp",
             "qpPyPpq",
             ".pp.pp.",
             ".qp.pq."], {"p": "#ff8fb4", "q": "#ffb9cf", "P": "#e84f86", "y": "#ffd9a0", "Y": "#fff3d0"})
mo = zeilen([".4.4.", "433f4", "3f233", "22132", "1.1.2"], {"1": "#28542c", "2": "#3c7a34", "3": "#5aa83f", "4": "#8fd058", "f": F[2]})
sp = zeilen(["...eeee...",
             ".eeeeeedd.",
             ".ekkkkkkd.",
             "ekkdddddkd",
             "ekdkkkkdkd",
             "dkdkeekdkd",
             "dkdkkedkkd",
             "dkdddddkdc",
             ".ckkkkkcc.",
             "...cccc..."], {"k": "#7e2f22", "c": "#d9642c", "d": "#ff8f3e", "e": "#ffbe68"})
rand = zeilen(["ed", "dc", "ck"], {"k": "#8a3424", "c": "#c4552a", "d": "#ff8a3c", "e": "#ffb35c"})
leib = zeilen(["ab", "cd"], {"a": "#ffe6cc", "b": "#ffd0ae", "c": "#e8a588", "d": "#cf8672"})
auge = zeilen(["wwww", "wkkw", "wkkw", "wwww"], {"w": "#fffaf0", "k": "#26121e"})
kr = zeilen(["a", "b", "c"], {"a": "#3a2233", "b": "#6a4058", "c": "#e8c9b0"})
spitze = zeilen(["b", "c"], {"a": "#8a566e", "b": "#e8c9b0", "c": "#fff0dc"})

TEXTURES = {
    "fell": fell.tex(fit=True),
    "fell_oben": oben.tex(fit=True),
    "strang": strang.tex(fit=True),
    "kurz": kurz.tex(fit=True),
    "leer": {"palette": {"a": F[2]}, "rows": ["."], "fit": True},   # Deckel unter den Fransen, sonst stünde dort ein Strich
    "gesicht": g.tex(fit=True), "schnauze": sch.tex(fit=True), "maske": mas.tex(fit=True), "auge": auge.tex(fit=True),
    "bluete": bl.tex(fit=True), "moos": mo.tex(fit=True), "spirale": sp.tex(fit=True), "haus": rand.tex(fit=True),
    "leib": leib.tex(fit=True), "kralle": kr.tex(fit=True), "spitze": spitze.tex(fit=True),
}
LEER = {"all": "leer"}   # Seiten, die niemand sieht: keine Fläche
SEITEN = {**LEER, "back": "fell", "left": "kurz", "right": "kurz", "top": "fell_oben"}
BEIN = {**LEER, "left": "kurz", "right": "kurz"}
USE = {
    "fell": SEITEN,
    "unten": {**SEITEN, "top": "leer"},   # Deckel stecken unter anderen Schindeln
    "schulter": {**LEER, **{f: "kurz" for f in ("front", "left", "right")}, "top": "fell_oben"},
    "oberarm": {**LEER, "back": "strang", "left": "kurz", "right": "kurz", "top": "fell_oben"},
    "arm": {**LEER, "front": "strang", "left": "kurz", "right": "kurz", "top": "fell_oben"},
    "schenkel_l": {**BEIN, "back": "strang"},
    "schenkel_r": {**BEIN, "front": "strang"},
    "kopf": {**LEER, "front": "gesicht", "right": "fell_oben", "left": "fell_oben", "top": "fell_oben"},
    "schopf": {**SEITEN, "front": "kurz", "left": "fell_oben"},
    "schnauze": {**{f: "leer" for f in ("back",)}, "front": "schnauze"},
    "maske": {"front": "maske"},
    "band": {"front": "leer", "bottom": "leer"},
    "bluete": {**LEER, "front": "bluete", "back": "bluete"},
    "moos": {"back": "moos", "front": "leer", "top": "leer", "bottom": "leer"},
    "leib": {"back": "leib", "front": "leer"},
    "auge": {"back": "auge", "right": "auge", "front": "leer"},
    "haus": {"front": "leer", "right": "haus", "top": "haus"},
    "spirale": {**LEER, "back": "spirale"},
    "kralle": {**LEER, **{f: "kralle" for f in ("front", "left", "right")}},
    "spitze": {"back": "leer", "top": "leer", **{f: "spitze" for f in ("front", "left")}},
    "zehe_l": {"front": "leer", "top": "leer", **{f: "spitze" for f in ("back", "left", "right")}},
    "zehe_r": {"back": "leer", "top": "leer", **{f: "spitze" for f in ("front", "left", "right")}},
}
