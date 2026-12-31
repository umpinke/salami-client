"""Glut, die zur Mitte hin weißglüht; der Rand zerfällt in Lichtfetzen. Das Loch bleibt schwarz."""
import math

from malen import Bild, heller, mische, verlauf, zufall

LEER = {"palette": {"a": "#07050b"}, "rows": ["."], "fit": True}
#         Abstand vom Loch in Pixeln → Farbe
GLUT = ((2.4, "#fffaf0"), (3.0, "#fff2e0"), (3.6, "#ffd08a"), (4.3, "#ff8a3c"), (5.1, "#ff5a52"), (5.8, "#ff3f7c"), (6.6, "#b433b0"), (7.4, "#7a2fd0"), (8.2, "#4a1c96"))

# Unterseite: liegt im Spiel im Schatten (40 % Licht), darum Pink und Violett statt Gelb, das nur oliv würde
GLUT_UNTEN = ((2.4, "#ff7a6a"), (3.2, "#ff5a6c"), (4.0, "#ff3f7c"), (4.8, "#ff38a8"), (5.6, "#e040e0"), (8.2, "#a040ff"))


def glut(r, tafel=GLUT):
    for (a, f), (b, g) in zip(tafel, tafel[1:]):
        if r < b:
            return mische(f, g, max(0.0, (r - a) / (b - a)))
    return tafel[-1][1]


def welle(w, r, arme, drall, saat=0.0):
    """−1…1: Streifen, die sich zur Mitte hineindrehen"""
    return math.sin(arme * w + drall * math.log(r) + saat)


def scheibe():
    """vordere Hälfte; alle Wellen haben gerade viele Arme, darum passt um 180° gedreht die hintere nahtlos daran"""
    b, h = 32, 16

    def farbe(x, y, _):
        a, c = (x + 0.5 - b / 2) / 2, (y + 0.5) / 2
        r, w = math.hypot(a, c), math.atan2(c, a)
        aussen = 6.7 + 0.5 * welle(w, r, 4, 7) + 0.5 * welle(w, r, 6, 11, 1.3)
        if r < 2.55 or r > aussen:
            return None
        # Bahnen, die sich zur Mitte hineindrehen: abwechselnd tiefer und heller
        rille = welle(w, r, 2, 15) * 0.6 + welle(w, r, 4, 9, 2.0) * 0.4
        weit = r * 0.97 + 0.3 * welle(w, r, 2, 7, 0.6)
        if r > 3.7 and rille < -0.5:
            return glut(weit + 0.9)
        return heller(glut(weit), 0.3) if r > 3.6 and rille > 0.6 else glut(weit)

    return Bild(b, h).je(farbe)


def unterseite():
    """gröber und kleiner als die Oberseite, deren Rand darunter hervorschaut – nur von unten zu sehen"""
    def farbe(x, y, _):
        a, c = x + 0.5 - 8, 7.5 - y
        r, w = math.hypot(a, c), math.atan2(c, a)
        return glut(r + 0.4 * welle(w, r, 2, 7), GLUT_UNTEN) if 2.4 < r < 5.7 else None

    return Bild(16, 8).je(farbe)


def saum():
    """zweite Lage: vier durchgehende Lichtschweife, die am Scheibenrand ansetzen und nach außen auslaufen"""
    b, h = 32, 16
    bild = Bild(b, h)
    toene = verlauf(["#ffc07a", "#ff5f7e", "#ff3f9c", "#c63cc0", "#8a35d0"], 40)
    for start in range(0, 360, 90):
        for i in range(160):
            t = i / 159
            r, w = 4.7 + 3.1 * t, math.radians(start + 10 + 74 * t)
            for d in (0.0, 0.25, 0.5) if t < 0.72 else (0.0,):
                a, c = (r - d) * math.cos(w), (r - d) * math.sin(w)
                if c >= 0:
                    bild.punkt(int(math.floor((a + 8) * 2)), int(math.floor(c * 2)), toene[min(39, int(t * 40))])
    return bild


# Senkrechte Flächen bekommen im Spiel nur drei Viertel Licht: satte Töne, sonst wird die Glut beige
BOGEN = ((2.3, "#ffbe70"), (2.7, "#ffa450"), (3.2, "#ff863c"), (3.7, "#ff643c"), (4.2, "#ff4454"), (4.7, "#ff2f80"), (5.5, "#d030a8"))


def bogen():
    b, h = 22, 13

    def farbe(x, y, _):
        a, c = (x + 0.5 - b / 2) / 2, 5.5 - (y + 0.5) / 2
        r, w = math.hypot(a, c), math.atan2(c, a)
        s = max(0.0, math.sin(w) + 0.1)
        if math.sin(w) < -0.2 or r < 2.45:
            return None
        if r < 4.3 + 0.55 * s**0.7:
            return glut(r + 0.3 * welle(w, r, 5, 12, 1.0), BOGEN)
        # zwei Fahnen lösen sich im Drehsinn der Scheibe vom Rand
        for von in (52, 112):
            t = (math.degrees(w) - von) / 46
            if 0 <= t <= 1 and abs(r - 4.75 - 0.55 * t) < 0.3:
                return verlauf(["#ff3f70", "#ff2f90", "#c436b8"], 6)[int(t * 5.99)]
        return None

    return Bild(b, h).je(farbe)


# von den Seiten nur ein Hauch Violett an der Oberkante, sonst nichts
LOCH = Bild(1, 3).je(lambda x, y, _: ("#0e0916", "#07050b", "#040307")[y])

STEIN = Bild(1, 3).je(lambda x, y, _: ("#9a62b8", "#64408a", "#3e2558")[y])
# Glut um den Brocken (unten), zur Spitze immer dünner gezogen wie ein Kometenschweif
FADEN = Bild(7, 15).je(lambda x, y, _: {"e": "#fff0c8", "o": "#ffb050", "h": "#ff7a3c", "p": "#ff3f7c", "v": "#b0409c"}.get(
    ["....e..", "....e..", "....o..", "...oo..", "...o...", "...ho..", "..hoo..", "..hho..", "..phhp.", ".pphhp.", ".ppphpv", "vppppp.", "vpp.ppv", ".vp.ppv", "..v.v.."][y][x]))

# Planet: Wolkenbänder in Beere und Orange, unten jeweils im Schatten
BAND_A = Bild(2, 2).je(lambda x, y, _: [["#e07ab8", "#c25aa6"], ["#94408f", "#742f7c"]][y][x])
BAND_B = Bild(2, 2).je(lambda x, y, _: [["#ffab84", "#ff8470"], ["#ee5e66", "#bc4070"]][y][x])


def biss():
    """aufgerissenes Inneres: glühender Kern, Mantel, dunkler Rand; oben rechts fehlt ein Stück ganz"""
    def farbe(x, y, _):
        a = math.hypot(x - 4.5, y - 4.5)
        r = a * 1.0 + (zufall(x, y, 4) - 0.5) * 0.9
        if a > 4.95 or (x > 6 and y < 3):
            return None
        return "#ffd27a" if r < 1.6 else "#ffb040" if r < 2.5 else "#ff7a34" if r < 3.4 else "#ff3f5e" if r < 4.2 else "#5a1f56"

    return Bild(10, 10).je(farbe)


def ring():
    def farbe(x, y, _):
        a, c = x - 5.5, y - 5.5
        r, w = math.hypot(a, c), math.degrees(math.atan2(c, a))
        if not 4.3 < r < 6.0 or 20 < w < 75:
            return None
        return "#ffe0a0" if r < 5.0 else "#ffb06a" if r < 5.6 else "#ff6f70"

    return Bild(12, 12).je(farbe)


T, TD, TH, P, W = "#5ff0e6", "#2fb9b8", "#b8fff6", "#ff3f7c", "#fff2e0"
SCHAFT = Bild(4, 6).je(lambda x, y, _: P if y in (1, 3) else (TH if x == 0 else TD if x == 3 else T))
BUND = Bild(5, 2).je(lambda x, y, _: (W, "#ffd9c0")[x % 2] if y == 0 else ("#ffd9c0", "#e8a8b0")[x % 2])
FUSS = Bild(8, 4).je(lambda x, y, _: (P if y else "#ff7aa4") if x < 2 and y > 0 or x > 5 else (TH if y == 0 else TD if y == 3 else T))

_s, _t, _u, _b = scheibe(), unterseite(), saum(), bogen()
TEXTURES = {
    "leer": LEER, "loch": LOCH.tex(fit=True),
    "scheibe": _s.tex(fit=True), "scheibe_u": _t.tex(fit=True),
    "saum": _u.tex(fit=True),
    "bogen": _b.tex(fit=True), "ring": ring().tex(fit=True),
    "stein": STEIN.tex(fit=True), "faden": FADEN.tex(fit=True), "faden_u": FADEN.kopfueber().tex(fit=True),
    "band_a": BAND_A.tex(fit=True), "band_b": BAND_B.tex(fit=True), "biss": biss().tex(fit=True),
    "schaft": SCHAFT.tex(fit=True), "bund": BUND.tex(fit=True), "fuss": FUSS.tex(fit=True),
}
USE = {
    "loch": {k: "loch" for k in ("front", "back", "left", "right")},
    "scheibe": {"all": "leer", "top": "scheibe", "bottom": "scheibe_u"},
    "saum": {"all": "leer", "top": "saum"},
    "bogen": {"all": "leer", "front": "bogen", "back": "bogen"},
    "stein": {k: "stein" for k in ("back", "left", "right", "top", "bottom")}, "faden": {"all": "leer", "top": "faden", "bottom": "faden_u"},
    **{b: {k: b for k in ("front", "back", "left", "right", "top")} for b in ("band_a", "band_b")}, "biss": {"all": "leer", "back": "biss"}, "ring": {"all": "leer", "top": "ring", "bottom": "ring"},
    "schaft": {"front": "schaft", "back": "schaft", "left": "schaft", "right": "schaft"},
    "bund": {"front": "bund", "back": "bund", "left": "bund", "right": "bund"},
    "fuss": {"front": "fuss", "back": "fuss", "top": "fuss"},
}
