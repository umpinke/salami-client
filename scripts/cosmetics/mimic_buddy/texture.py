"""Mimik-Kumpel: Pflaumenholz mit Maserung, schwarzviolette Beschläge, Glut im Rachen, krumme Zähne."""
from malen import Bild, heller, verlauf

FUGE, H0, H1, H2, H3, H4 = "#241022", "#3a1c2e", "#4d2438", "#63304a", "#7d4059", "#a05a6a"
M0, M1, M2, M3, M4 = "#160c1a", "#241628", "#38233d", "#5a3a5c", "#94647f"
Z0, Z1, Z2, Z3 = "#d4607c", "#f2cfa6", "#ffeed0", "#fff9e8"


def holz():
    """Zwei Bretter übereinander, versetzt gestoßen, ruhige Maserung in langen Zügen."""
    zeilen = ["4444433344444433", "3333322233333322", "2222211122222211", "0000000000000000",
              "3333344433333344", "2222233322222233", "1111122211111122", "0000000000000000"]
    farben = {"4": H4, "3": H3, "2": H2, "1": H1, "0": FUGE}
    return Bild(16, 8).je(lambda x, y, _: farben[zeilen[y][x]])


def ecke():
    b = Bild(3, 6, M1).rechteck(0, 0, 1, 6, M3).rechteck(2, 0, 1, 6, M0).rechteck(0, 0, 3, 1, M3).rechteck(0, 5, 3, 1, M0)
    return b.punkt(1, 1, M4)


def rand():
    b = Bild(14, 2).rechteck(0, 0, 14, 1, M3).rechteck(0, 1, 14, 1, M1)
    for x in (2, 11):
        b.punkt(x, 0, M4).punkt(x, 1, M2)
    return b


def rachen():
    farben = verlauf(["#170812", "#2a0c18", "#5c1520", "#c2401c", "#ff9a3c"], 7)
    return Bild(1, 9).je(lambda x, y, _: farben[max(0, y - 2)])


def auge():
    """Linkes Auge (innen = Spalte 0): schmal nach innen gezogen, Pupille schielt zum Köder."""
    b = Bild(7, 6)
    zeilen = [".....oo", "...oyyo", ".oyywyo", "oykkwyo", "oykkyyo", ".ooooo."]
    f = {"o": "#ff7412", "y": "#ffbe34", "w": "#fff8d8", "k": "#1c0610"}
    return b.je(lambda x, y, _: f.get(zeilen[y][x]))


def zaehne(breite, hoehe, liste):
    """Spitze Zähne, Wurzel in der letzten Zeile: (links, Breite, Höhe, Spitze auf Spalte …). Licht links, Schatten rechts."""
    b = Bild(breite, hoehe)
    for links, br, ho, spitze in liste:
        for k in range(ho):
            t = k / (ho - 1)
            x0, x1 = round(links + (spitze - links) * t), round(links + br - 1 + (spitze - links - br + 1) * t)
            for x in range(x0, x1 + 1):
                f = Z0 if k == 0 else Z3 if k == ho - 1 or (x == x0 and x1 - x0 > 1) else Z1 if x == x1 and x1 > x0 else Z2
                b.punkt(x, hoehe - 1 - k, f)
    return b


UNTEN = zaehne(20, 6, [(0, 5, 6, 0), (4, 3, 4, 5), (13, 3, 4, 14), (15, 5, 6, 19)])
OBEN = zaehne(20, 6, [(0, 5, 6, 0), (4, 4, 4, 5), (8, 4, 5, 10), (12, 4, 4, 14), (15, 5, 6, 19)]).kopfueber()
SEITE = zaehne(9, 4, [(0, 3, 4, 0), (3, 3, 3, 4), (6, 3, 4, 8)])


def zunge():
    b = Bild(7, 7, "#ff6f9e")
    b.je(lambda x, y, f: "#c93a72" if x == 3 else "#e64a82" if x in (0, 6) else "#ff86ac" if x in (1, 5) else f)
    return b.punkt(1, 1, "#ffc0d2").punkt(5, 5, "#ffc0d2")


def stein():
    """Facette mit heller Kante und eingesetzter Tafel."""
    f = {"w": "#ffffff", "c": "#b4fff4", "a": "#5ff0e8", "b": "#38d2d2", "d": "#22a4ae"}
    return Bild(5, 5).je(lambda x, y, _: f[("wcccc", "cwaab", "caabd", "cabad", "cbddd")[y][x]])


def schloss():
    b = Bild(5, 5, M2).rand(M1).rechteck(0, 0, 5, 1, M3).rechteck(0, 0, 1, 5, M3)
    return b.punkt(2, 1, "#ff9a3c").punkt(2, 2, "#ffd27a").punkt(2, 3, "#ff9a3c").punkt(1, 2, "#7a2a1c").punkt(3, 2, "#7a2a1c")


KRALLE = Bild(5, 2).je(lambda x, y, _: None if x % 2 else (Z2, Z1)[y])
KRALLE_Q = Bild(1, 5).je(lambda x, y, _: None if y % 2 else Z2)
# Schmalseiten der Zahnreihen und Augen: durchsichtig bis auf einen Punkt über dem Eckzahn (ganz leer erlaubt das Format nicht)
LEER = Bild(20, 2).punkt(0, 0, "#6a4550")

TEXTURES = {
    "holz": holz().tex(texel=0.3), "ecke": ecke().tex(fit=True), "rand": rand().tex(fit=True),
    "rachen": rachen().tex(fit=True), "auge_l": auge().tex(fit=True), "auge_r": auge().spiegel().tex(fit=True),
    "zahn_o": OBEN.tex(fit=True), "zahn_u": UNTEN.tex(fit=True), "zahn_s": SEITE.tex(fit=True), "zahn_so": SEITE.kopfueber().tex(fit=True),
    "zunge": zunge().tex(fit=True), "stein": stein().tex(fit=True), "kralle": KRALLE.tex(fit=True), "kralle_q": KRALLE_Q.tex(fit=True), "schloss": schloss().tex(fit=True), "leer": LEER.tex(fit=True),
}


def seiten(t, *welche):
    return {f: t for f in welche}


RUND = ("front", "back", "left", "right")
USE = {
    "kasten": {**seiten("holz", *RUND), "top": "rachen"}, "deckel_holz": seiten("holz", *RUND, "top"),
    "daube_*": seiten("holz", "top", "left", "right"),
    "ecke_*": seiten("ecke", *RUND), "band": {"top": "ecke"}, "scharnier": {"back": "ecke"},
    "bolzen": {"back": "ecke"},
    "rand_*": seiten("rand", *RUND, "top"), "deckelrand": {**seiten("rand", *RUND, "top"), "bottom": "rachen"},
    "rachen*": seiten("rachen", "front", "left", "right", "top"),
    "auge_l": {"front": "auge_l", **seiten("leer", "back", "left", "right", "top", "bottom")}, "auge_r": {"front": "auge_r", **seiten("leer", "back", "left", "right", "top", "bottom")},
    "zahn_oben": {**seiten("zahn_o", "front", "back"), **seiten("leer", "top", "bottom")},
    "zahn_unten": {**seiten("zahn_u", "front", "back"), **seiten("leer", "top", "bottom")},
    "zahn_seite": {**seiten("zahn_s", "left", "right"), **seiten("leer", "top", "bottom")},
    "zahn_seite_o": {**seiten("zahn_so", "left", "right"), **seiten("leer", "top", "bottom")},
    "zunge_a": {"top": "zunge"}, "zunge_b": {"top": "zunge"}, "zunge_c": {"top": "zunge"}, "stein": seiten("stein", "back", "left", "top"), "schloss": {"front": "schloss"},
    "fuss": seiten("holz", *RUND, "top"), "kralle_y": seiten("kralle", "front", "back", "top"), "kralle_x": {**seiten("kralle", "left", "right"), "top": "kralle_q"},
}
