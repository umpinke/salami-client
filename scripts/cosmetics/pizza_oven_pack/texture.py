"""Dunkle Ziegel mit Fugen, zum Feuerloch hin glühend; drei Flammenebenen: dunkelrot (hinten), orange, fast weiß (vorn)."""
import math

from malen import Bild, heller, mische, verlauf, zufall


def zeichen(ton, bilder):
    return Bild(len(bilder[0]), len(bilder)).je(lambda x, y, _: ton.get(bilder[y][x]))


def ziegel():
    """Drei Reihen im Läuferverband, 8 Bildpunkte je Stein. Nur die hohen Blöcke unten zeigen Reihe zwei und drei: dort glühen die Fugen"""
    steine = (("#6d322d", "#8a4030"), ("#5a2a2b", "#7a3830"), ("#8a4432", "#64302c"))
    fugen = ("#3a1a22", "#a83a20", "#f0601f")

    def f(x, y, _):
        reihe, zeile = divmod(y, 3)
        x = (x + 2 + 4 * (reihe % 2)) % 16
        if zeile == 2 or x % 8 == 7:
            return fugen[reihe]
        return heller(steine[reihe][x // 8], 0.16 if y == 0 else -0.06)

    return Bild(16, 9).je(f)


def stein():
    """lange Werksteine; ein Keilstein zeigt nur die ersten vier Spalten"""
    ton = {"h": "#d07452", "l": "#ae5239", "m": "#94402f", "d": "#6b2a28", "k": "#4a1c22"}
    return zeichen(ton, ("hhhhhhhd", "lmmmmmmd", "lmmmmmmd", "ddddddkk"))


def innen():
    """Glühende Ziegel im Ofen: Zeile 0 ist oben an der Rückwand (rußig) und außen auf der Bodenplatte (abgekühlt), nach innen wird es heiß"""
    reihen, fugen = ("#4a1c20", "#a8361f", "#f86a28", "#ffb45c"), ("#e8501f", "#ff7a2c", "#ffb45c", "#ffe0a0")
    return Bild(12, 12).je(lambda x, y, _: fugen[y // 3] if y % 3 == 2 else reihen[y // 3])


def flamme(hoehen, h, farben, ruhig=6):
    """Spitzen je Spalte; Farbe nach Abstand zum Rand der Flamme"""
    b = len(hoehen)
    leer = lambda x, y: not (0 <= x < b) or y < h - hoehen[x]

    def f(x, y, _):
        if leer(x, y):
            return None
        if y > h - ruhig:  # hinter der Pizza: eine Farbe, spart Flächen
            return farben[-1]
        for n in range(len(farben) - 1):
            r = n + 1
            if leer(x, y - r - (n > 0)) or leer(x - r, y) or leer(x + r, y):
                return farben[n]
        return farben[-1]

    return Bild(b, h).je(f)


def pizza():
    """von Hand gesetzt: Kruste mit dunklen Blasen, Soßenrand, Käse, drei Salamischeiben, Basilikum"""
    ton = {"k": "#b86c34", "K": "#eab263", "B": "#7a3f26", "s": "#cf3328", "c": "#ffb347", "C": "#fff0b0", "r": "#a3202e", "R": "#d8483f", "g": "#4f9d3a"}
    return zeichen(ton, (
        "...kkBBkk...",
        ".kkKKKKKKkk.",
        ".kKssssssKk.",
        "kKsccrrccsKk",
        "BKscrRrrcsKk",
        "kKsccrrCcsKB",
        "kKsrrcggccKk",
        "kKrRrrcrrsKk",
        "BKsrrcrRrsKB",
        ".kKsCcrrsKk.",
        ".kkKssssKkk.",
        "...kBBkkk...",
    ))


def schaufel():
    """Blatt des Holzschiebers mit eingebranntem Pizzastück; Umriss spiegelgleich, sonst passen die Schmalseiten nicht dazu"""
    form = (1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 3)
    brett = ("#dba66a",) + ("#cc8f54",) * 7 + ("#a5663a",) * 2
    b = Bild(10, 12).je(lambda x, y, _: brett[x] if form[y] <= x < 10 - form[y] else None).licht(0.35, -0.3)
    ton = {"r": "#7a4028", "c": "#eda24a", "s": "#c8303a"}
    stueck = ("", "", ".rrrrrrrr.", ".rrrrrrrr.", "..rcccsr..", "..rcsccr..", "...rccr...", "...rcsr...", "....rr....", "....rr....", "", "")
    return b.je(lambda x, y, f: ton.get(stueck[y][x:x + 1], f))


def holz():
    ton = {"h": "#d49a5e", "l": "#b9743e", "m": "#9c5c32", "d": "#74402a"}
    return zeichen(ton, ("hld", "lmm", "hlm", "mld"))


def hirn():
    ton = {"r": "#54281f", "b": "#74402a", "h": "#eabb7c", "l": "#cf9256", "k": "#8f5230"}
    return zeichen(ton, ("rbbbr", "bhhhb", "bhklb", "bhllb", "rbbbr"))


def wurst():
    """Salami mit Fettstücken"""
    ton = {"h": "#cc444a", "l": "#a02a34", "m": "#7a1a2c", "f": "#f0b8a0", "g": "#c8706c"}
    return zeichen(ton, ("hlm", "hfm", "hlm", "hlm", "flg", "hlm", "hlm"))


def knob():
    ton = {"w": "#fff3e0", "c": "#f3e4d0", "s": "#cfa6a8", "p": "#a8667c"}
    return zeichen(ton, ("wcs", "wcs", "csp"))


def stoff():
    """gestepptes Rot mit heller Naht"""
    ton = {"h": "#e2504a", "r": "#c8303a", "d": "#962032", "n": "#f6c9ac"}
    return zeichen(ton, ("hrrd",) * 5 + ("ndnd",) + ("hrrd",) * 2)


def tuer():
    """oben rund wie der Bogen, zwei Bänder am Pfeiler (Spalte 0), Sichtgitter mit Glut dahinter, heller Griff"""
    ton = {"r": "#a35a50", "h": "#c87a66", "e": "#4a2430", "d": "#5e3038", "g": "#ff9a40", "q": "#ffd08a", "n": "#ffd0a0"}
    return zeichen(ton, ("..hhh..", ".hrrrh.", "hreeerh", "rqeqeqr", "rgegegr", "rgegegr", "reeeeer", "hhheenr", "reeeenr", "reeeeer", "hhheeer", "rdddddr"))


def rauch():
    """Rauchfahne: unten schmal und angeglüht, schlängelt sich nach oben und wird dicker, oben nur angedeutet eingerollt; Zeile 0 oben, links = nach außen"""
    ton = {"h": "#fff2de", "l": "#ffd6ba", "m": "#d8988a", "g": "#ff9a5c"}
    return zeichen(ton, (
        "......hhhh..",
        "....hhllllh.",
        "...hlllllllm",
        "..hllllmmllm",
        "..hlllm..mm.",
        "..hlllm.....",
        "..hllllm....",
        "...hllllm...",
        "....hllllm..",
        ".....hlllm..",
        ".....hlllm..",
        "....hlllm...",
        "...hlllm....",
        "...hllm.....",
        "...gllm.....",
        "....ggm.....",
    ))


def glut():
    """Rückwand des Ofens: fast schwarzrot, davor die hintersten Zungen"""
    zungen = (5, 5, 9, 9, 6, 6, 10, 10, 6, 6, 8, 5)
    return Bild(12, 12, "#3a1218").je(lambda x, y, f: f if y < 12 - zungen[x] else "#8a1c1c" if y < 6 else "#b02c1c")


F = {
    "a": glut(),
    "b": flamme((5, 8, 10, 7, 9, 12, 9, 7, 11, 8, 4), 12, ("#d8381c", "#ff5a24", "#ff7430"), 5),
    "c": zeichen({"o": "#ff9a3c", "y": "#ffc060", "w": "#fff4d8"}, (
        "....o.....", "....oo....", "....yo...o", ".o.oyyo.oo", ".ooywwo.oo", "oyoywwyoyo", "oyyywwwyyo", "oyywwwwyyo",
        "oyywwwwyyo", "oyywwwwyyo", "oyywwwwyyo", "oyywwwwyyo")),
}
TEXTURES = {
    "ziegel": ziegel().tex(0.5), "stein": stein().tex(0.5), "innen": innen().tex(0.5), "leer": {"palette": {"a": "#ff6a2c"}, "rows": ["."], "texel": 8},
    **{f"flamme_{n}": b.tex(0.5) for n, b in F.items()},
    "pizza": pizza().tex(fit=True), "schaufel": schaufel().tex(0.5), "holz": holz().tex(fit=True), "hirn": hirn().tex(fit=True),
    "wurst": wurst().tex(0.5667), "knob": knob().tex(fit=True), "stoff": stoff().tex(0.5), "tuer": tuer().tex(fit=True), "rauch": rauch().tex(0.467),
}
S = ("front", "back", "left", "right")
def seiten(bild, orte=S):
    return {o: bild for o in orte}
WEG = seiten("leer", ("front", "bottom"))  # zum Rücken hin und innen sieht sie niemand
BOGEN = {**seiten("stein", ("left", "right", "back", "top"))}
SOCKEL = seiten("stein", ("left", "right", "back"))
PLATTE = {**seiten("stein", ("left", "right", "back")), "top": "innen", "bottom": "holz"}
KNOB, WURST = seiten("knob", ("left", "back", "top")), seiten("wurst", ("left", "back", "front"))
USE = {
    "wand_l": {"left": "ziegel", "right": "innen", **WEG}, "wand_r": {"right": "ziegel", "left": "innen", **WEG},
    "seite": {**seiten("ziegel", ("left", "right")), **WEG}, "mitte": {"back": "ziegel", **WEG}, "schraeg": {"back": "ziegel", "left": "leer", "right": "leer", "bottom": "leer"}, "fuss": SOCKEL, "schlot": SOCKEL,
    **{f"flamme_{n}": {"all": "leer", "back": f"flamme_{n}"} for n in "abc"},
    "pfeiler": SOCKEL, "keil": BOGEN, "keil_schraeg": {**seiten("stein", ("back", "top", "right")), "front": "leer"}, "platte": PLATTE, "kranz": BOGEN,
    "scheit": {"back": "hirn", "top": "leer", **seiten("holz", ("left", "right", "bottom"))}, "pizza": {"all": "leer", "top": "pizza"},
    "rauch": {"all": "leer", "back": "rauch"}, "stiel": seiten("holz"), "blatt": {"all": "schaufel", "front": "leer", "bottom": "leer"}, "gurt": {"front": "stoff"}, "schnalle": {"front": "hirn"},
    "wurst": WURST, "zipfel": WURST, "knolle": KNOB, "zopf": KNOB, "stulpe": seiten("knob", ("right", "back", "top")),
    "handschuh": seiten("stoff", ("front", "back", "right")), "tuer": {"all": "leer", "back": "tuer"},
}
