"""Haut mit Sommersprossen und einer Reihe Leuchtpunkte, Flossensaum mit Strahlen und hellem Rand, Salamischeibe als Schnalle.

Die Bilder des Saums sind in der Länge symmetrisch: so passt eins auf beide Seiten, und jeder Abschnitt endet in einem Bogen.
"""
from malen import Bild, mische, verlauf

HAUT, LICHT, SCHATTEN, BAUCH, BAUCH2 = "#84bfff", "#badeff", "#467be2", "#ffe9e0", "#f3bdb9"
STRAHL = "#1c65f1"


def zeilen(reihen, **farben):
    return Bild(len(reihen[0]), len(reihen)).je(lambda x, y, _: farben.get(reihen[y][x]))


# Seiten dunkelt das Spiel stark ab, blasse Töne werden dort grau: deshalb außen kräftiges Rosa statt Weiß
RAND = "#b3daff"
G = dict(h=HAUT, l="#95c9ff", s="#6ba9fc", n=SCHATTEN, b=BAUCH, B=BAUCH2, r="#ffc4c4", m="#8ff5d8", g="#d8fff4", w=LICHT)
SEITE = zeilen(["llllll", "hhhnhh", "nhhhhh", "hhgmhs", "shhhhh", "rrrrrr"], **G)
OBEN = zeilen(["hwhssshh", "hhhssshn", "hnhssshh", "hhhssswh", "whhssshh", "hhhsssnh"], **G)
UNTEN = zeilen(["bbb", "BBB", "bbb"], **G)

WEICH = verlauf(["#1753e2", "#4595ff", "#79b8ff", "#97caff"], 7)


def saum(b, h):
    """Zeile 0 = Außenkante: ein flacher Bogen, darunter jeder zweite Streifen ein Strahl, zur Haut hin satter"""
    bild = Bild(b, h)
    for x in range(b):
        rand = round(1.9 * abs((x + 0.5) / b * 2 - 1) ** 2.2)
        for y in range(rand, h):
            t = 1 - (y - rand) / max(1, h - 1 - rand)
            f = RAND if y == rand else WEICH[round(t * 6)]
            bild.punkt(x, y, mische(f, STRAHL, 0.45) if x % 2 == 1 and y > rand else f)
    return bild


def blatt(b, h):
    """Schwanzflosse: läuft als Blatt zur Spitze aus; jede zweite Zeile ein Strahl wie im Saum"""
    bild = Bild(b, h)

    def drin(x, y):
        t = (x + 0.5) / b
        return 0 <= x < b and abs(y + 0.5 - h / 2) < h / 2 * (1 - max(0, t - 0.1) ** 1.8 * 1.15)

    for y in range(h):
        for x in range(b):
            if not drin(x, y):
                continue
            if not (drin(x + 1, y) and drin(x, y - 1) and drin(x, y + 1)):
                bild.punkt(x, y, RAND)
                continue
            f = WEICH[min(6, 1 + round((x + 0.8 * abs(y + 0.5 - h / 2)) / b * 5.5))]
            bild.punkt(x, y, mische(f, STRAHL, 0.45) if (y - h // 2) % 2 == 0 else f)
    return bild


S = dict(r="#7a1420", a="#b8323a", b="#d04a4a", f="#f6d8c8", o="#8c1f2a")
SALAMI = zeilen(["...rrrr...", ".rraaaarr.", ".raffabar.", "raaffaaaar", "rabaaaffar", "raaaabffar", "raffaaaaar", ".rffabaar.", ".rraaaarr.", "...rrrr..."], **S)
GURT = zeilen(["llll", "mnmm", "dddd"], l="#5a2a66", m="#35143f", n="#467be2", d="#1c0f26")

O = saum(7, 6)
E = blatt(14, 15)
TEXTURES = {
    "seite": SEITE.tex(fit=True), "ruecken": OBEN.tex(fit=True), "bauch": UNTEN.tex(fit=True),
    "saum_o": O.tex(fit=True), "saum_u": O.kopfueber().tex(fit=True), "ende": E.tex(fit=True), "ende_m": E.spiegel().tex(fit=True),
    "salami": SALAMI.tex(fit=True), "gurt": GURT.tex(0.47),
    "leer": {"palette": {"a": HAUT}, "rows": ["...", "...", "..a"], "texel": 8},
}
USE = {
    "haut*": {"left": "seite", "right": "seite", "top": "ruecken", "bottom": "bauch"},
    "platte": {"back": "ruecken", "left": "bauch", "right": "bauch", "top": "bauch"},
    "oben": {"all": "leer", "left": "saum_o", "right": "saum_o"}, "unten": {"all": "leer", "left": "saum_u", "right": "saum_u"},
    "ende": {"all": "leer", "left": "ende", "right": "ende_m"},
    "schnalle": {"all": "leer", "front": "salami"}, "gurt": {f: "gurt" for f in ("front", "back", "left", "right")},
}
