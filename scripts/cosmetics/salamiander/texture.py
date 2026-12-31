"""Salamihaut mit Schnurnetz und Fettstücken, Schnittflächen, und das Grinsen, das um den ganzen Kopf läuft."""
from malen import Bild

P0, P1, P2, P3, P4 = "#4f0d1c", "#7a1622", "#94202c", "#b03038", "#c23c40"   # Pelle: Schatten bis Lichtkante
F0, F1, F2 = "#f0a894", "#ffd4c4", "#fff6ea"                                    # Fett
N0 = "#dba294"                                                                  # Schnur
K0, K1 = "#2a0a12", "#5a1526"                                                   # Augen, Maul
O0, O1, O2 = "#d9502a", "#ff7a3c", "#ffa462"                                    # Kehle und Bauch
Z0, Z1 = "#d0465a", "#ee6676"                                                   # Zunge
S1, S2 = "#c23246", "#dc4e5a"                                    # Schnittfläche


def fleck(b, x, y, form):
    """Fettstück: eckig-rund, oben hell, unten Schatten"""
    for j, zeile in enumerate(form):
        for i, z in enumerate(zeile):
            if z != ".":
                b.punkt(x + i, y + j, {"a": F0, "b": F1, "c": F2}[z])
    return b


GROSS, MITTEL, HOCH, KLEIN = ["cc.", "cbb", "abb"], ["cb", "ba"], ["c", "b"], ["b"]


# ---- Rumpf: oben die Längsschnur, daneben je ein Fettstück; die Ringe sind eigene Würfel
ruecken = Bild(7, 8).je(lambda x, y, _: N0 if x == 3 else P3 if x in (0, 6) else P1)
fleck(ruecken, 1, 3, MITTEL), fleck(ruecken, 4, 3, MITTEL)
seite = Bild(9, 5).je(lambda x, y, _: [P3, P2, P1, O0, O1][y])
fleck(seite, 3, 1, MITTEL)


# ---- Haut für Beine, Arm, Stumpf und Rückseite: gleich große Bildpunkte (0,3), oben die Lichtkante, dazu Fettstücke
def haut(versatz):
    b = Bild(12, 6).je(lambda x, y, _: [P4, P3, P2, P2, P1, P0][y])
    for x, y, form in ((3, 1, MITTEL), (8, 2, GROSS)):
        fleck(b, (x + versatz) % 12, y, form)
    return b


oben = Bild(5, 7, P3).rechteck(1, 0, 2, 7, P2)
fleck(oben, 1, 2, MITTEL)


# ---- Kopf: u = Weg um den Kopf herum (0 = Mitte vorn), Zeile 0 oben, 10 Zeilen
def kopfton(u, y):
    """Oben helle Schnauze, dann das Grinsen bis unter die Augen, darunter die orange Kehle"""
    u = abs(u)
    if u <= 10.5:
        oben, unten = round(6.4 - 2.8 * (u / 10) ** 2), round(8.4 - 4.6 * (u / 10) ** 2)
        if oben <= y <= unten:
            return (Z1 if y < 8 else Z0) if y > oben and u < 6 else K0
    else:
        unten = min(7, 4 + int((u - 10) * 0.8))
        if u < 12 and y == 4:
            return K0
    if y > unten:
        return O2 if y == unten + 1 else O0 if y == 9 else O1
    return [P4, P4, P4, P3, P3, P3, P2, P1, P0, P0][y] if u <= 10 else [P4, P3, P2, P2, P2, P2, P1, P1, P0, P0][y]


gesicht = Bild(17, 9).je(lambda x, y, _: kopfton(x - 8, y + 1))
for s in (-2, 2):
    gesicht.punkt(8 + s, 2, P0)
kopf_vorn = Bild(21, 10).je(lambda x, y, _: kopfton(max(8, abs(x - 10)), y))
kopf_links = Bild(11, 10).je(lambda x, y, _: kopfton(10.5 + x, y))
fleck(kopf_links, 6, 1, GROSS)
kopf_rechts = Bild(11, 10).je(lambda x, y, _: kopfton(20.5 - x, y))
fleck(kopf_rechts, 2, 1, GROSS), fleck(kopf_rechts, 7, 3, KLEIN)
kopf_oben = Bild(21, 11).je(lambda x, y, _: P4 if y == 10 else P3 if x in (0, 20) else P2)
fleck(kopf_oben, 9, 6, GROSS), fleck(kopf_oben, 5, 1, GROSS), fleck(kopf_oben, 15, 2, MITTEL)

AUGE = {"L": P4, "l": P3, "w": F2, "k": K0, "g": F1, "o": O1, "O": O0}
auge = Bild(6, 6)
for y, zeile in enumerate(["LLLLLL", "kwwkkk", "kwwkkk", "kkkkkk", "kkkwwk", "oooooo"]):
    for x, z in enumerate(zeile):
        auge.punkt(x, y, AUGE[z])
auge_seite = Bild(1, 6).je(lambda x, y, _: [P4, K0, K0, K1, K1, O0][y])


# ---- Scheiben: dunkler Rand, helle Schnittfläche
def schnitt(n, flecken, s1=S1, s2=S2, rand=P0):
    m = n / 2
    b = Bild(n, n).kreis(m, m, m + (0.2 if n > 7 else 0.05), s1)  # Stufen genau wie der Rand aus Würfeln
    b.je(lambda x, y, f: f and (s2 if (x + 0.5 - m) ** 2 + (y + 0.5 - m) ** 2 < (n * 0.24) ** 2 else s1))
    for x, y, form in flecken:
        fleck(b, x, y, form)
    return b.rand(rand)


# Die angebotene Scheibe leuchtet eine Stufe heller als der Schwanz; ihr Fettstück in der Mitte ist ein Herz
s11 = schnitt(11, [(3, 3, ["cc.cc", "ccccc", "ccccc", ".ccc.", "..c.."]), (4, 1, ["b"]), (8, 2, ["b"]), (1, 6, ["b", "a"]), (8, 7, ["b"]), (4, 9, ["ba"])], "#e0485a", "#e0485a", P1)
s7 = schnitt(7, [(2, 1, MITTEL), (4, 3, HOCH), (2, 4, KLEIN)]).je(lambda x, y, f: "#ffe2d2" if f == F2 else f)  # im Schatten sonst grau
TEXTURES = {
    "ruecken": ruecken.tex(fit=True), "seite": seite.tex(fit=True), "haut": haut(0).tex(texel=0.3), "haut_b": haut(5).tex(texel=0.3), "oben": oben.tex(texel=0.3),
    "gesicht": gesicht.tex(fit=True), "kopf_vorn": kopf_vorn.tex(fit=True), "kopf_links": kopf_links.tex(fit=True),
    "kopf_rechts": kopf_rechts.tex(fit=True), "kopf_oben": kopf_oben.tex(fit=True), "auge": auge.tex(fit=True), "auge_seite": auge_seite.tex(fit=True),
    "s11": s11.tex(fit=True), "s7": s7.tex(fit=True), "leer": {"palette": {"r": P0}, "rows": ["."], "fit": True},
    "wange": Bild(1, 9).je(lambda x, y, _: kopfton(9, y + 1)).tex(fit=True),
}
OHNE = {k: "leer" for k in ("left", "right", "top", "bottom")}
GLIED = {"back": "haut_b", "left": "haut", "right": "haut_b", "top": "oben"}
USE = {
    "rumpf": {"left": "seite", "right": "seite", "back": "haut_b", "bottom": "wange"}, "wulst": {"top": "ruecken"},
    "brust": {"left": "seite", "right": "seite"},
    "glied": GLIED, "fuss": {k: v for k, v in GLIED.items() if k != "right"}, "glied_innen": {**{k: v for k, v in GLIED.items() if k != "top"}, "front": "oben"}, "stumpf": {**{k: v for k, v in GLIED.items() if k != "back"}, "front": "leer"},
    "kern": {"front": "leer", "back": "leer"}, "zeh": {"back": "leer"},
    "gesicht": {"front": "gesicht", "left": "wange", "right": "wange"},
    "kopf": {"front": "kopf_vorn", "left": "kopf_links", "right": "kopf_rechts", "top": "kopf_oben", "back": "seite", "bottom": "wange"},
    "auge": {"front": "auge", "left": "auge_seite", "right": "auge_seite", "top": "oben", "back": "haut"},
    "gabe": {"front": "s11", "back": "s11", **OHNE},
    **{f"scheibe{i}": {"front": "s7", "back": "s7", **OHNE} for i in range(1, 6)},
}
