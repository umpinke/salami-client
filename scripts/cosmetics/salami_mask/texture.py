"""Texturen der Salami-Maske: marmoriertes Fleisch mit eckigen Fettstücken, Atemlöcher, Netzpelle, glühende Schlitze, Leder."""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from malen import Bild, zufall  # noqa: E402
from salami_mask.model import BISS, LAGEN, PUNKT, RUECK, RUNDUNG, biss, form, hinter_auge  # noqa: E402

TIEF, DUNKEL, FLEISCH, HELL, LICHT = "#4a0b16", "#861a28", "#a3262f", "#bb363a", "#d44a48"
FRISCH, FRISCH_TIEF = "#ffa386", "#dc4e40"           # Bissrand: helle Kante, dahinter saftiges Fleisch
LOCH, LOCH_OBEN, SCHIMMER = "#1e040a", "#3a0a12", "#5a1019"
FETT, FETT_HELL, FETT_SCHATTEN, FETT_TIEF = "#f8caa2", "#ffe0bc", "#dc9a78", "#dc9a78"
#  Das ganze Scheibenbild, 26 × 26. o Fett, x Atemloch, sonst Fleisch. Die innere Lage ist das Feld ab Spalte/Zeile 3.
KARTE = [
    "..........................",
    "..........................",
    "..........................",
    "..........................",
    "..............ooo...oo....",
    "........ooo..ooooo..oo....",
    ".......ooooo.ooooo........",
    ".......oooo..oooo.........",
    "..........................",
    "oo........................",
    "oo........................",
    "oo......................oo",
    "........................oo",
    "..........................",
    ".....ooo.......oo.........",
    "....oxxoo......oo.........",
    "....oxxoo.................",
    "....oooo..................",
    "..........................",
    "...........oooo...........",
    ".......oo..oxxo...........",
    "............ooo...........",
    "....oo....................",
    ".....oo...................",
    "..........................",
    "..........................",
]


def flecken(x, y, saat, weit):
    """Weiches Wolkenmuster 0…1 aus festen Zufallszahlen – gibt Flecken statt Körnern."""
    a, b = x / weit, y / weit
    i, j = math.floor(a), math.floor(b)
    u, v = a - i, b - j
    k = lambda p, q: zufall(i + p + 40, j + q + 40, saat)
    return (k(0, 0) * (1 - u) + k(1, 0) * u) * (1 - v) + (k(0, 1) * (1 - u) + k(1, 1) * u) * v


def fleisch():
    da = lambda x, y, z: 0 <= x < 26 and 0 <= y < 26 and KARTE[y][x] == z

    def ton(x, y, _):
        if da(x, y, "o"):
            return FETT_HELL if not da(x, y - 1, "o") and da(x, y + 1, "o") else FETT_SCHATTEN if not da(x, y + 1, "o") and da(x, y - 1, "o") else FETT
        if da(x, y, "x"):
            return LOCH_OBEN if not da(x, y - 1, "x") else LOCH
        if da(x, y - 1, "o"):
            return DUNKEL
        if da(x, y - 1, "x"):
            return FETT if da(x, y, "o") else LICHT
        if da(x - 1, y, "x") or da(x + 1, y, "x"):
            return FLEISCH
        # oben links fällt Licht auf die gewölbte Scheibe, unten rechts liegt sie im Schatten; dazu große ruhige Flecken
        f = flecken(x, y, 7, 4) + (25 - x * 0.6 - y * 1.4) * 0.007
        return HELL if f > 0.7 else FLEISCH if f > 0.36 else DUNKEL

    return Bild(26, 26).je(ton)


def ausschnitt(ganz, lage):
    n, f = LAGEN[lage], form(lage)
    v = (26 - n) // 2
    return Bild(n, n).je(lambda x, y, _: ganz.p[y + v][x + v] if f[y][x] else None)


def bissrand(bild, lage):
    """Frisches Fleisch, wo die Zähne waren: helle Kante, dahinter eine Reihe saftiges Rot."""
    n, mehr = LAGEN[lage], RUECK if lage == "innen" else 0
    ab = lambda x, y: biss((x + 0.5 - n / 2) * PUNKT, -(y + 0.5 - n / 2) * PUNKT, mehr)
    eins = lambda x, y: any(ab(x + a, y + b) for a, b in ((1, 0), (0, 1), (-1, 0), (0, -1)))
    zwei = lambda x, y: any(eins(x + a, y + b) for a, b in ((1, 0), (0, 1), (-1, 0), (0, -1)))
    return bild.je(lambda x, y, f: f and (FRISCH if eins(x, y) else FRISCH_TIEF if zwei(x, y) else f))


FETTTOENE = (FETT, FETT_HELL, FETT_SCHATTEN)


def kante(bild, licht, schatten):
    """Oberkante der Stufe im Licht, Unterkante im Schatten – in den eigenen Tönen, damit nichts vergraut."""
    alt = bild.kopie()

    def ton(x, y, f):
        if f and alt._leer(x, y - 1):
            return FETT_HELL if f in FETTTOENE else licht
        if f and alt._leer(x, y + 1):
            return FETT_TIEF if f in FETTTOENE else schatten
        return f

    return bild.je(ton)


GANZ = fleisch()
innen, aussen = ausschnitt(GANZ, "innen"), ausschnitt(GANZ, "aussen")
# Kanten: oben fällt Licht auf die Stufe, unten Schatten; auf der äußeren Lage liegt der Schatten der inneren
kante(innen, LICHT, DUNKEL)
WEIT = lambda x, y: math.hypot(x - 12.5, y - 12.5)
aussen.je(lambda x, y, f: f and ((FETT_SCHATTEN if f in FETTTOENE else TIEF if y > 12 else DUNKEL) if math.hypot(x - 12.5, y - 13.0) < 10.6 else f))
kante(aussen, HELL, DUNKEL)
bissrand(innen, "innen")
bissrand(aussen, "aussen")
innen.loeschen(lambda x, y: hinter_auge((x - 9.5) * PUNKT, (9.5 - y) * PUNKT))
# Was die innere Lage verdeckt, bleibt leer (spart Flächen)
oben = form("innen")
aussen.loeschen(lambda x, y: all(0 <= y - 3 + b < 20 and 0 <= x - 3 + a < 20 and oben[y - 3 + b][x - 3 + a] for a in (-1, 0, 1) for b in (-1, 0, 1)))



def hoehle():
    """Rückplatte im Biss: unter der Bisskante tiefer Schatten, dahinter dunkles Rot, zur Kreislinie hin etwas Licht, ein paar Fasern."""
    zu = lambda s, t: s < 0 or t < 0 or BISS[t][s] != "#"
    fasern = {(6, 7), (7, 8), (9, 6), (4, 11)}

    def ton(s, t, _):
        weit = math.hypot(s + 1.5, t + 1.5) * PUNKT
        if weit > RUNDUNG:
            return None
        if zu(s, t) and all(not (0 <= s + a < 12 and 0 <= t + b < 12) or zu(s + a, t + b) for a in range(-2, 3) for b in range(-2, 3)):
            return None  # ganz unter der Scheibe
        if (s, t) in fasern:
            return DUNKEL
        if any(zu(s - a, t - b) for a in range(3) for b in range(3) if a + b < 3):
            return LOCH
        return SCHIMMER if weit > RUNDUNG - 0.4 or flecken(s, t, 5, 2) > 0.8 else LOCH_OBEN

    return Bild(12, 12).je(ton)


# Netzpelle: helle Haut, darüber ein Rautennetz (je Ringstück zwei Rauten, passt an jede Stoßstelle)
P = {"h": "#f0d2a6", "a": "#e2b98a", "b": "#c08a62", "n": "#b0704f"}
NETZ = ["nhhhnhhh", "anhnanhn"]
quer = lambda zeilen: ["".join(z[i] for z in zeilen) for i in range(len(zeilen[0]))]
pal = lambda zeilen: {"palette": {k: P[k] for k in P if any(k in z for z in zeilen)}, "rows": zeilen, "fit": True}


def glut(spiegel):
    """Keil von der Nase (Spalte 0) nach außen: gerade Oberkante unter der Braue, unten läuft er spitz zu."""
    tafel = {"k": LOCH, "r": "#ff3e12", "o": "#ff7a2a", "w": "#ffa640", "g": "#ffeb9a"}
    zeilen = ["kkkkkkkkkkk", "kwggwwooorr", "kowwwooorrk", "kkooorrkkkk", "kkkkkkkkkkk"]
    b = Bild(11, 5).je(lambda x, y, _: tafel[zeilen[y][x]])
    return (b.spiegel() if spiegel else b).tex(fit=True)


BRAUE = {"h": "#e2646a", "a": HELL, "b": FLEISCH, "k": LOCH_OBEN}
LEDER = {"h": "#7a4a30", "b": "#4a2a20", "k": "#2e1712", "s": "#a8744e", "n": "#e0b488"}

K = {"p": P["a"], "n": P["n"], "f": FETT, "s": FETT_SCHATTEN, "r": FLEISCH, "a": HELL, "d": DUNKEL}
KNOPF = ["...ppppp...", "..pprrapn..", ".praafraan.", "pprfffrrrpp", "prrsfrrffrp", "nraarrrfsrp", "pdrrafrrrap", "ppfrrsrardn", ".pfsdrrdfp.", "..nprdrpp..", "...pnppn..."]

TEXTURES = {
    "innen": innen.tex(fit=True), "aussen": aussen.tex(fit=True), "leer": {"palette": {"a": "#7a1824"}, "rows": ["."]},
    "netz": pal(NETZ), "netz_q": pal(quer(NETZ)),
    "auge_l": glut(False), "auge_r": glut(True),
    "braue": {"palette": BRAUE, "rows": ["h", "a", "b", "k"], "fit": True}, "braue_o": {"palette": BRAUE, "rows": ["bababb", "hahhah"], "fit": True},
    "schnitt": {"palette": {"a": FRISCH, "b": FRISCH_TIEF, "c": "#8a1c2b"}, "rows": ["abc"], "fit": True}, "schnitt_u": {"palette": {"a": FRISCH, "b": FRISCH_TIEF, "c": "#8a1c2b"}, "rows": ["a", "b", "c"], "fit": True},
    "leder": {"palette": LEDER, "rows": ["hhhhh", "ssbbb", "kkkkk"], "texel": 0.4}, "schlaufe": {"palette": LEDER, "rows": ["hhh", "bnb", "kkk"], "fit": True},
    "luecke": hoehle().tex(fit=True), "leder_h": {"palette": LEDER, "rows": ["hbk", "hsk", "hbk", "hbk", "hsk", "hbk", "hnk"], "fit": True}, "knopf": {"palette": K, "rows": KNOPF, "fit": True},
}
PLATTE = {"all": "leer"}
USE = {
    "bild_innen": PLATTE | {"front": "innen"}, "bild_aussen": PLATTE | {"front": "aussen"},
    # hinten nur dort, wo der Ring über die Haare schaut (_h)
    "pelle_oben": {"front": "netz", "top": "netz"}, "pelle_oben_h": {"front": "netz", "top": "netz", "back": "netz"},
    "pelle_unten": {"front": "netz", "bottom": "netz"},
    "pelle_seite": {"front": "netz_q", "left": "netz_q", "right": "netz_q"},
    "pelle_rechts": {"front": "netz_q", "right": "netz_q"}, "pelle_rechts_h": {"front": "netz_q", "right": "netz_q", "back": "netz_q"},
    "auge_l": {"front": "auge_l"}, "auge_r": {"front": "auge_r"}, "braue_*": {"front": "braue", "top": "braue_o", "left": "braue", "right": "braue"},
    "dicke_*": {"front": "leer", "back": "leer"}, "dicke_*_*": {"front": "leer", "back": "leer", "left": "schnitt", "bottom": "schnitt_u"},
    "riemen": {"left": "leder", "right": "leder", "back": "leder", "top": "schlaufe", "bottom": "schlaufe"}, "ende": {"back": "leder_h"}, "schlaufe": {"front": "schlaufe", "left": "leder", "right": "leder"},
    "luecke": PLATTE | {"front": "luecke"},
    "knopf": PLATTE | {"back": "knopf"},
}
COLORS = {"luecke": LOCH_OBEN, "knopf_dicke": P["b"], "pelle_*": P["b"], "dicke_*": "#92222d"}
