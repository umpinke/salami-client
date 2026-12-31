"""Verbrannter Pizzarand, darauf Käselava: innen heiß und gelb, zum Rand orange und tomatenrot."""
import math

from malen import Bild

KOHLE, RUSS, KRUSTE, KANTE, GOLDBRAUN, TEIGHELL = "#160a0b", "#23110f", "#3b1a14", "#5e2b1d", "#6a3420", "#8f5230"
SOSSE, LAVA, KAESE, KERN, WEISS = "#cf2419", "#ff5a1f", "#ff8f38", "#ffc470", "#fff0b8"


def kruste(x, y, _):
    """Berg: Platten aus Kohle mit heller Bruchkante, dazwischen Risse, in denen es glimmt"""
    platte = "0001R222R00333321R11220"[x % 23]
    if platte == "R":
        return (KRUSTE, "#d2421e", "#d2421e")[y] if x % 23 != 9 else ("#3b1a14", "#0e0607", "#0e0607")[y]
    return {"0": (KANTE, RUSS), "1": ("#743823", KRUSTE), "2": (KANTE, KOHLE), "3": ("#7d3f27", RUSS)}[platte][min(y, 1)]


def rand(x, y, _):
    """Pizzarand: aufgegangener Teig, oben hell gebacken, unten dunkel, mit schwarz geplatzten Blasen"""
    return {
        "0": (TEIGHELL, GOLDBRAUN, "#451d14"),
        "1": ("#a8653c", "#7c4226", "#5a2a1a"),
        "2": ("#7c4226", "#5a2a1a", "#38170f"),
        "B": ("#38170f", KOHLE, KRUSTE),
        "b": ("#5a2a1a", KRUSTE, "#38170f"),
    }["0011bBb2211002211bB0022"[x % 23]][y]


def teig(saat):
    """Oberseite des Rands: außen hell, zur Soße hin dunkel, einzelne Blasen"""
    ton = {"h": "#a8653c", "t": TEIGHELL, "m": "#7c4226", "g": GOLDBRAUN, "d": "#451d14", "B": KRUSTE, "o": KOHLE}
    links = ("mtgd", "tBmd", "hmgd", "ttBd", "mhmd")
    rechts = ("dmhm", "dgtt", "dmBt", "dgmh", "dBtm")
    return zeichen(ton, tuple(links[(y + saat) % 5] + "d" * 16 + rechts[(y + saat) % 5] for y in range(3)))


def tritt():
    """Trittfläche eines Balkens: ringsum die helle Bruchkante mit glimmenden Ecken, zur Mitte verkohlt – passt für beide Richtungen"""
    return Bild(7, 7, RUSS).rand("#743823").je(lambda x, y, f: "#8f3a20" if x in (0, 6) and y in (0, 6) else f)


def gedreht(b):
    n = Bild(b.h, b.b)
    n.p = [[b.p[y][x] for y in range(b.h)] for x in range(b.b)]
    return n


def strom(b, mitte, halb, glut):
    """Zäher Käse sucht sich seinen Weg: Mitte und halbe Breite je Zeile, weißglühend nur in kurzen Stücken; daneben frei, damit man den Berg sieht"""
    def farbe(x, y, _):
        d = x + 0.5 - mitte[y]
        rest = halb[y] - abs(d)
        if rest < -0.1:
            return "#7a2416" if rest > -0.6 and (x + y) % 3 == 0 else None
        if abs(d) < 0.55:
            return WEISS if y in glut else KERN
        return (SOSSE if d > 0 else LAVA) if rest < 0.45 else KAESE if rest > 1.1 or d < 0 else LAVA

    return Bild(b, len(mitte)).je(farbe)


def zeichen(ton, bilder):
    return Bild(len(bilder[0]), len(bilder)).je(lambda x, y, _: ton.get(bilder[y][x]))


HEISS = {"W": "#fff6c8", "w": "#ffe2a4", "k": "#ffb450", "o": "#ff8a2c", "l": "#ff5a1f", "s": "#e02c1c"}
# an den Seiten des Kopfs liegt Schatten: sattere Töne, sonst werden die Tropfen dort oliv
ZAEH = {"w": "#ffb85c", "k": "#ff9a3c", "o": "#ff7a28", "l": "#f8501c", "s": "#d8281a"}


def fontaene():
    """Ein Fächer der Fontäne: ein weißglühender Strahl, daneben zwei kürzere, oben reißen lange Tropfen ab"""
    return zeichen(HEISS, (
        "....k....",
        "....o....",
        ".........",
        "l...k...l",
        "o...w...o",
        ".l.oko.l.",
        ".o.okoko.",
        "..lowol..",
        "..okwko..",
        "..okwko..",
        "..okWko..",
        "...kWk...",
    ))


def tropfen_a():
    """läuft über den Rand: ein dicker Zipfel neben der Mitte, rechts ein dünner Faden, links reißt es früh ab"""
    return zeichen(ZAEH, (
        "lokkool",
        "lookkol",
        "s.okoll",
        "..lko.o",
        "..oko.l",
        "..lol.s",
        "...o...",
        "...s...",
    ))


def tropfen_b():
    """ein langer Faden links, rechts ein kurzer mit dickem Tropfen am Ende"""
    return zeichen(ZAEH, (
        "lookol.",
        "okwkol.",
        "lkolos.",
        "lo.lol.",
        "lo..ko.",
        "ol..ls.",
        "ko.....",
        "ls.....",
    ))


def spur():
    """der vorderste Strom: über der Salami zwei Kufenspuren im Käse, unter ihr staut er sich hell"""
    ton = {"W": WEISS, "k": KERN, "o": KAESE, "l": LAVA, "s": SOSSE, "t": "#c22a18", "u": RUSS, "n": KRUSTE, "g": "#7a2416"}
    return zeichen(ton, (
        ".loWkol.",
        ".ltkktl.",
        ".ltWkts.",
        "lotkktol",
        "lotkWtos",
        "lktoktol",
        "sotkotkl",
        "lotookol",
        "okkookkl",
        "lkWkkWko",
    ))


def salami():
    b = Bild(10, 10).kreis(5, 5, 5.1, "#d64a40").kreis(5, 5, 4.0, "#8f2030")
    for x, y in ((3, 2), (6, 2), (6, 3), (2, 5), (4, 4), (4, 7), (5, 7), (7, 5)):
        b.punkt(x, y, "#ffb49a")
    for x, y in ((4, 2), (5, 5), (3, 6), (7, 4), (2, 4)):
        b.punkt(x, y, "#6e1426")
    return b.licht(0.35, -0.2)


def blatt():
    b = Bild(5, 7).vieleck([(2.5, -0.5), (5, 2.5), (4.4, 5), (3, 7), (2, 7), (0.6, 5), (0, 2.5)], "#3f8a34")
    b.je(lambda x, y, f: f and ("#a5d65a" if x == 2 else ("#58aa3e" if x < 2 else "#2c6a30")))
    return b.punkt(1, 3, "#83c04c").punkt(3, 2, "#4a9638").licht(0.25, -0.2)


def rauch():
    """Bausch: oben dunkel, unten vom Feuer pink angestrahlt, Ecken rund"""
    return zeichen({"d": "#8e4684", "v": "#b85a9c", "m": "#e874b0", "p": "#ff9cbc"}, (
        ".ddd.",
        "dvvvd",
        "mpppm",
        ".ppp.",
    ))


TEXTURES = {
    "kruste": Bild(23, 3).je(kruste).tex(0.5),
    "rand": Bild(23, 3).je(rand).tex(0.5),
    "tritt": tritt().tex(fit=True),
    "anschnitt": zeichen({"h": "#ef7a60", "r": "#d64a40", "b": "#8f2030", "f": "#ffb49a", "d": "#6e1426"}, ("hhrh", "rbfr", "rdbb", "rfbd")).tex(0.5),
    "rand_x": teig(0).tex(fit=True),
    "rand_y": gedreht(teig(2)).tex(fit=True),
    "leer": {"palette": {"a": LAVA}, "rows": ["."]},  # Schmalseiten flacher Teile
    "strom_v": spur().tex(fit=True),
    "strom_a": strom(7, (4.0, 3.6, 2.7, 2.1, 2.2, 3.0, 4.1, 4.7, 4.4, 3.7), (1.3, 1.4, 1.6, 1.5, 1.5, 1.6, 1.8, 2.1, 2.7, 3.6), (1, 2, 6, 7)).tex(fit=True),
    "strom_b": strom(7, (3.0, 3.1, 3.8, 4.7, 4.9, 4.2, 3.1, 2.5, 2.9, 3.4), (1.2, 1.4, 1.5, 1.6, 1.5, 1.7, 1.8, 2.2, 2.8, 3.6), (0, 3, 4, 7)).tex(fit=True),
    "tropfen_a": tropfen_a().tex(0.5),
    "tropfen_b": tropfen_b().tex(0.5),
    "salami": salami().tex(fit=True),
    "blatt": blatt().tex(fit=True),
    "fontaene": fontaene().tex(fit=True),
    "rauch": rauch().tex(fit=True),
}
FLACH = {f: "leer" for f in ("left", "right", "top", "bottom")}
USE = {
    "stufe*_x*": {"left": "kruste", "right": "kruste", "top": "tritt", "bottom": "leer"},
    "stufe*_y*": {"front": "kruste", "back": "kruste", "top": "tritt", "bottom": "leer"},
    "stufe0_x*": {"left": "rand", "right": "rand", "top": "rand_x", "bottom": "tritt"},
    "stufe0_y*": {"front": "rand", "back": "rand", "top": "rand_y", "bottom": "tritt"},
    **{f"strom_{i}": {"front": f"strom_{i}", "left": "leer", "right": "leer", "back": "leer", "bottom": "leer", "top": "leer"} for i in "vab"},
    **{f"tropfen_{i}": {"back": "leer", "bottom": "leer", **{f: f"tropfen_{i}" for f in ("front", "left", "right", "top")}} for i in "ab"},
    "salami": {"front": "salami", "back": "leer", **FLACH},
    "rinde": {"front": "leer", "back": "leer", **{f: "anschnitt" for f in ("left", "right", "top", "bottom")}},
    "blatt": {"front": "blatt", "back": "leer", **FLACH},
    "fontaene": {"back": "fontaene", "front": "leer", **FLACH},
    "spritzer": {"back": "tropfen_a", "right": "tropfen_a", "left": "leer", "front": "leer", "bottom": "leer"},
    "rauch": {"bottom": "leer", **{f: "rauch" for f in ("front", "back", "left", "right", "top")}},
}
