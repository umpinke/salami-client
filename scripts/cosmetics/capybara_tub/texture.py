"""Capybara im Badezuber: warmes Fell in kurzen Strichen, rote Dauben, türkises Wasser, das vorn überschwappt, Dampf als Kringel."""
import math

from malen import Bild, verlauf

# Fell (sandig, hell) und Holz (rot, dunkel) müssen sich klar trennen
F = verlauf(["#8a5230", "#ab7040", "#c98d50", "#dba664", "#eec080"], 7)   # dunkel → hell
W0, W1, W2, W3, W4 = "#4a1c18", "#74301f", "#8c3c24", "#a4502c", "#c46c3c"
S0, S1, S2, S3 = "#ffffff", "#ffe9d6", "#f0c9ae", "#cf9a86"


def aus(zeilen, farben):
    b = Bild(len(zeilen[0]), len(zeilen))
    return b.je(lambda x, y, _: farben.get(zeilen[y][x]))


def fell(b, h, muster=0):
    """Kurze Haarstriche: jede zweite Spalte versetzt, oben hell, unten dunkel (nass)."""
    def ton(x, y, _):
        t = 4.6 - 2.6 * y / (h - 1)
        k = (x * 3 + muster) % 7
        if (y + k) % 5 == 0:
            t += 1
        elif (y + k) % 5 == 3:
            t -= 1
        return F[max(0, min(6, round(t)))]
    return Bild(b, h).je(ton)


LID, AUGE, BACKE = "#f6cf96", "#1c0c0e", "#e48a64"


def gesicht():
    """Schwere Lider, darunter nur noch ein Schlitz: völlige Gelassenheit."""
    b = fell(12, 12)
    for y, von in ((7, 6), (9, 8), (11, 10)):   # neben der Schnauze reicht jede zweite Zeile
        b.p[y] = list(b.p[von])
    for x in range(12):                          # Stirn dunkler als die Lider, sonst gehen sie unter
        b.punkt(x, 0, F[2 + (x * 5 % 3 == 1)])
        if x in (0, 4, 5, 6, 7, 11):
            b.punkt(x, 1, F[3 - (x % 5 == 0)]).punkt(x, 2, F[2 + (x % 3 == 0)])
    for x, s in ((1, 1), (10, -1)):
        for i in range(3):
            b.punkt(x + s * i, 1, LID).punkt(x + s * i, 2, "#e8b878").punkt(x + s * i, 3, AUGE)
        b.punkt(x, 4, "#a0673a").punkt(x + s, 4, "#a0673a")
        b.punkt(x - s, 8, BACKE).punkt(x - s, 9, BACKE)
    return b


SCHN = {"0": "#2a120f", "n": "#3a1d1a", "2": "#6b3f26", "3": "#83512f", "4": "#a86f45", "5": "#b98052", "k": "#b0743f"}
schnauze = aus(["445555544",
                "34n222n43",
                "334222433",
                "333323333",
                "000000000",
                "kkkkkkkkk"], SCHN)
schn_seite = aus(["5444", "4343", "3433", "3333", "0000", "kkkk"], SCHN)

daube = aus(["4433", "4321", "4321", "3221", "3221", "3221", "1100"], {"0": W0, "1": W1, "2": W2, "3": W3, "4": W4})
rand = aus(["4354"], {"3": "#c07e46", "4": "#d99a5c", "5": "#ecb67c"})


def im_zuber(x, y):
    """Bildpunkt liegt ganz innerhalb der Außenseite des Zwölfecks (Maße wie in model.py)."""
    p = 2 * 2.84 / 12
    ecken = [(-2.84 + (x + a) * p, -2.84 + (y + b) * p) for a in (0, 1) for b in (0, 1)]
    return all(abs(u * math.cos(math.radians(30 * k)) + v * math.sin(math.radians(30 * k))) < 3.235 for u, v in ecken for k in range(6))


def welle(x, y, _):
    if not im_zuber(x, y):
        return None
    r = math.hypot(x - 5.5, y - 5.5)
    if r > 5.2:
        return (S0, "#c9fff4", "#8ff0e2")[(x * 5 + y * 3) % 3]
    if (x * 7 + y * 11) % 23 == 0:
        return "#e6fff8"
    return ("#22b3ad", "#35d6c8", "#62e8d9")[(int(r * 1.3) + (x + y) // 5) % 3]


wasser = Bild(12, 12).je(welle)
G = {"w": "#ffffff", "h": "#c9fff4", "m": "#62e8d9", "t": "#35d6c8", "d": "#22b3ad"}
guss = aus(["hwhhwhh",
            "mtttmtt",
            ".mtd.md",
            ".mtd.mt",
            ".mt..mw",
            ".hd....",
            ".ht..h.",
            ".ww...."], G)
schaum = aus(["wsw", "bas"], {"w": "#ffffff", "s": "#fff4e8", "a": "#ffe0c8", "b": "#8ff0e2"})
tuch = aus(["wrw", "srt"], {"w": S0, "s": S1, "t": S2, "r": "#e2604a"})
frucht = aus(["33222", "24322", "22212", "12121"], {"0": "#d9541a", "1": "#ee741e", "2": "#ff9a2e", "3": "#ffb24a", "4": "#ffd890"})
blatt = aus([".1221.", "122332", "344443", "123221", ".1111."], {"1": "#2f6b2c", "2": "#4f9a3a", "3": "#77bd48", "4": "#b2e070"})
SCH = {"a": "#7a4526", "b": "#e6b27a", "c": "#f4c890", "d": "#5e3220", "z": "#3a1d1a", "s": "#ffe9d6", "n": "#5a2024", "e": "#d39a62"}
schild = aus([".......nn.......",
              ".....ss..ss.....",
              "...ss......ss...",
              "aaaaaaaaaaaaaaaa",
              "accccccccccczzza",
              "abbbbbbzzzzbbbza",
              "azzzzzbbbbzbbzba",
              "abbbbzbbbzbbzzza",
              "abbbzbbbzbbbbbba",
              "abbzbbbzzzzbbbba",
              "abzbbbbbbbbbeeba",
              "azzzzzbeeebbbbba",
              "dddddddddddddddd"], SCH)
D = {"w": "#ffffff", "s": "#ffe9d6", "t": "#f6d8c2"}
dampf = aus([".....", ".s...", "...s.", "...ww", "..ww.", ".ww..", ".ww..", "..ww.", "...ss", "..ss.", "..t.."], D)
sohle = aus(["fpppppf", "pqpqpqp", "ppppppp", "pqqqqqp", "pqqqqqp", "fpqqqpf"], {"f": F[2], "p": "#f0a884", "q": "#c8605a"})

TEXTURES = {
    "gesicht": gesicht().tex(fit=True), "fell": fell(7, 5, 4).tex(fit=True),
    "schnauze": schnauze.tex(fit=True), "schn_l": schn_seite.tex(fit=True),
    "daube": daube.tex(fit=True), "rand": rand.tex(fit=True),
    "wasser": wasser.tex(fit=True), "guss": guss.tex(fit=True), "schaum": schaum.tex(fit=True),
    "leer": {"palette": {"r": "#35d6c8"}, "rows": ["."], "fit": True},
    "tuch": tuch.tex(fit=True), "frucht": frucht.tex(fit=True), "blatt": blatt.tex(fit=True),
    "schild": schild.tex(fit=True), "dampf": dampf.tex(texel=0.25), "sohle": sohle.tex(fit=True),
}


def seiten(t, *welche):
    return {f: t for f in welche}


RUND = ("front", "back", "left", "right")
USE = {
    "kopf": {"front": "gesicht", **seiten("fell", "left", "right", "back", "top")},
    "schnauze": {"front": "schnauze", **seiten("schn_l", "left", "right")},
    "daube_y": {**seiten("daube", "front", "back"), "top": "rand"}, "daube_x": {**seiten("daube", "left", "right"), "top": "rand"},
    "boden": {"bottom": "rand"},
    "wasser": {"top": "wasser", **seiten("leer", *RUND, "bottom")},
    "schwall_y": {"front": "guss", **seiten("leer", "back", "left", "right", "bottom")},
    "schwall_x": {"right": "guss", **seiten("leer", "back", "left", "front", "bottom")},
    "schaum": seiten("schaum", *RUND, "top"),
    "tuch": seiten("tuch", *RUND, "top"), "frucht": seiten("frucht", *RUND, "top"),
    "blatt": {"top": "blatt", **seiten("leer", *RUND, "bottom")},
    "fuss": {**seiten("rand", "front", "back", "right", "top"), "left": "sohle"},
    "schild": {"back": "schild", **seiten("leer", "front", "left", "right", "top", "bottom")},
    "dampf": {**seiten("dampf", "front", "left"), **seiten("leer", "back", "right", "top", "bottom")},
}
