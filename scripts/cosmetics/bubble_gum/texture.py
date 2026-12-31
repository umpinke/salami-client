"""Kaugummi: hell oben, satt unten, warmer Lichtbogen am unteren Rand; vorn eine durchscheinende Kuppe mit Fensterglanz."""
import math

from malen import Bild, verlauf

LAGEN = ((3, 6), (4, 5), (5, 4), (6, 3), (6, 2))
Z = 0.385
# Die Seiten bekommen im Spiel nur halbes Licht: Die inneren Ringe (Seitenmitte) sind deshalb viel heller gemalt als die äußeren.
TON = verlauf(["#cf3585", "#e8479a", "#ff5fae", "#ff74bb", "#ff82c4", "#ff8eca", "#ff9cd1"], 16)
DECKE = verlauf(["#ffa8d6", "#f284be", "#e06eae", "#cc5a9a"], 8)
WEISS, DUNKEL = "#fff4fb", "#1c0b22"


def drin(*p):
    return sum(abs(v) ** 2.2 for v in p) < 6.12 ** 2.2


def ton(hell):
    return TON[max(0, min(15, round(hell * 15)))]


def ring(i, regel):
    """Ring der Lage i: nur die Bildpunkte, vor denen keine weitere Lage liegt."""
    r, t = LAGEN[i - 1]

    def malen(x, y, _):
        a, b = x + 0.5 - r, r - y - 0.5
        return regel(a, b, t - 0.5) if drin(a, b, t - 0.5) and not drin(a, b, t + 0.5) else None

    return Bild(2 * r, 2 * r).je(malen).tex(texel=Z)


def seite(a, b, t):
    # Kugelschatten: hellster Punkt etwas über der Seitenmitte, nach außen und unten satter; Gegenlicht als Bogen am unteren Rand
    if t > 5 and (a, b) in ((-1.5, 1.5), (-0.5, 1.5), (-1.5, 0.5)):
        return "#ffabd8"                             # nasser Glanz mitten auf der Seite
    n = math.sqrt(a * a + b * b + t * t)
    bogen = 0.22 if b < -2 and 4.4 < math.hypot(a, b) < 5.3 else 0
    return ton(0.1 + 0.98 * ((0.4 * b + 0.92 * t) / n) ** 1.3 + bogen if 0.4 * b + 0.92 * t > 0 else bogen)


def vorn(a, b, t):
    if (a, b) in ((-2.5, 3.5), (-1.5, 3.5), (-3.5, 2.5), (-2.5, 2.5), (-3.5, 1.5)):
        return WEISS
    return ton(0.45 + 0.07 * b - 0.02 * a)


def oben(a, b, t):
    # matter als die Vorderseiten: das Licht im Spiel macht Oberseiten von selbst hell, sonst wird die Blase geringelt
    if t > 5:
        return DECKE[min(3, int(math.hypot(a + 1, b - 1) * 0.9))]
    return DECKE[min(7, round(9.6 - t) - (abs(a) < 2.6) + (b < 0))]


STREIF = {(1, 6), (1, 7), (1, 8), (2, 8)}
TUPFER = {(9, 9), (10, 8)}


def kuppe(x, y, _):
    """Vorderste Lage in halben Bildpunkten: schmaler Rand, sonst durchsichtig mit schrägem Glanzstreifen."""
    a, b = abs(x - 5.5), abs(y - 5.5)
    if a > 4 and b > 4:
        return None
    if a > 5 or b > 5 or (a > 4 and b > 3) or (a > 3 and b > 4):
        return ton(0.5 + 0.035 * (5.5 - y) - 0.01 * (x - 5.5))
    return WEISS if (x, y) in STREIF else "#ffc8e8" if (x, y) in TUPFER else None


def grund(x, y, _):
    a, b = x - 4.5, 4.5 - y
    if not drin(a, b, 2.5):
        return None
    return GRUND[max(0, min(6, round(1.2 + 0.75 * math.hypot(a, b - 0.5) - 0.25 * b)))]


GRUND = verlauf(["#fa7cbc", "#ea5cab", "#d64698", "#c0368a"], 7)
AUGE = ("dddd", "whht", "htgt", "gtgk")
AUGE_F = {"d": DUNKEL, "w": "#f4fffd", "h": "#6ff7e8", "t": "#22d9c9", "g": "#16b5b0", "k": "#0f8f94"}
FLUEGEL = (".www.", "wwwww", "wwwww", "wwaww", "wwaww", "wwaww", ".waw.", "..w..")

TEXTURES = {"leer": {"palette": {"a": "#ff6fb5"}, "rows": ["."]}}
TEXTURES |= {f"s{i}": ring(i, seite) for i in range(1, 6)}
TEXTURES |= {f"o{i}": ring(i, oben) for i in range(1, 6)}
TEXTURES |= {
    "v2": ring(2, vorn),
    "kuppe": Bild(12, 12).je(kuppe).tex(fit=True),
    "grund": Bild(10, 10).je(grund).tex(texel=Z),
    "fluegel": Bild(5, 8).je(lambda x, y, _: {".": None, "w": WEISS, "a": "#ff8cc8"}[FLUEGEL[y][x]]).tex(fit=True),
    "auge": Bild(4, 4).je(lambda x, y, _: AUGE_F[AUGE[y][x]]).tex(fit=True),
}

USE = {}
for i in range(1, 6):
    USE[f"tief{i}"] = {"all": "leer", "back": f"s{i}", "front": {1: "kuppe", 2: "v2"}.get(i, f"s{i}")}
    USE[f"quer{i}"] = {"all": "leer", "left": f"s{i}", "right": f"s{i}"}
    USE[f"hoch{i}"] = {"all": "leer", "top": f"o{i}", "bottom": f"s{i}"}
USE |= {"grund": {"all": "leer", "front": "grund"}, "fluegel": {"all": "leer", "front": "fluegel", "back": "fluegel"}, "auge": "auge"}
