"""Dunkler Stahl mit Schliffringen, Dehnschlitzen und Lichtkeil; Stahlzähne mit glühender Schneide, Salaminabe, Käse mit Glanz."""
import math
from malen import Bild


def zeilen(farben, *z):
    return Bild(len(z[0]), len(z)).je(lambda x, y, _: farben.get(z[y][x]))


# ---- Zähne: Stahl wächst aus dem Blatt, erst die Spitze glüht. Rechte Spalte = Schneide (eine Stufe heller), links der Rücken
ZF = {"w": "#ffe08c", "g": "#ffb347", "o": "#ff8a35", "r": "#e0581f", "b": "#a83a20", "s": "#7a2c22", "t": "#542428"}
zahn_o = zeilen(ZF,
    "....w",
    "...og",
    "..bro",
    "ssbbo",
    "ttssr",
    "ttssr")
# Streifen durch die Mitte: oben ein Zahn, unten derselbe um 180 Grad gedreht; dazu die beiden Schmalseiten
zahn = Bild(5, 32).drauf(zahn_o).drauf(zahn_o.spiegel().kopfueber(), 0, 26)
schneide = Bild(1, 32).je(lambda x, y, _: zahn.p[y][4])

# ---- Blatt: 26 x 26 Bildpunkte, ein halber Pixel je Punkt
N, KIPP = 26, math.radians(37)
SCHLITZE = {(13, 0), (13, 1), (13, 2), (12, 25), (12, 24), (12, 23), (0, 12), (1, 12), (2, 12), (25, 13), (24, 13), (23, 13)}
ENDEN = {(13, 3), (12, 22), (3, 12), (22, 13)}
def stahl(x, y, _):
    dx, dy = x + 0.5 - N / 2, y + 0.5 - N / 2
    r = math.hypot(dx, dy)
    if r > 13.1 or r < 4.2:
        return None
    if (x, y) in SCHLITZE:                     # Dehnschlitze wie bei echten Kreissägen
        return "#140c0e"
    if (x, y) in ENDEN:
        return "#ff8a35"
    keil = math.degrees(math.acos(min(1, abs(dx + dy) / r / math.sqrt(2))))     # Lichtkeil wie auf einer CD: an der Nabe schmal, am Rand breit
    k = 2 if keil < 5 else 1 if keil < 13 else 0
    if k and dx > 0:                           # die lichtabgewandte Seite glänzt schwächer
        k = 1 if keil < 9 else 0
    quer, laengs = dx * math.cos(KIPP) + dy * math.sin(KIPP), dx * math.sin(KIPP) - dy * math.cos(KIPP)
    if laengs > 0 and 1.6 < quer < 3.1:        # Schatten der Gabel
        return "#140c0e"
    if r > 12:                                 # blank geschliffene Kante
        return ("#94695c", "#c49a8a", "#f3d3c0")[k]
    if r > 11:                                 # Rille davor
        return ("#1a1012", "#2e1e1f", "#4a312d")[k]
    if r < 5.2:                                # Flansch um die Nabe
        return "#a87862" if k else "#80564a" if dx + dy < 0 else "#573a36"
    if r < 6.1:
        return ("#140c0e", "#2e1e1f", "#4a312d")[k]
    if 7.2 <= r < 7.95 or 9.4 <= r < 10.15:    # zwei feine Schliffringe
        return ("#36231f", "#49322e", "#6b4c45")[k]
    return ("#241718", "#3a2625", "#5a3f3a")[k]
scheibe = Bild(N, N).je(stahl)

# ---- Käse
K = {"h": "#fff0b8", "l": "#ffe9a6", "m": "#ffd06a", "d": "#ffab42", "s": "#e5742a", "b": "#b8452a"}
lache = zeilen(K,
    "....hhh...",
    ".hhhlllhh.",
    "hllmmmmmlh",
    "lmdbmmmmmm",
    "smmmmmdbmm",
    ".mmddmmsmm",
    ".mm.smd.md")
def verdeckt(x, y):                            # unter dem Käse braucht das Blatt keine Bildpunkte
    i, j = x - (N / 2 - 4.8), y - (N / 2 + 6)
    return all(0 <= i + a < 10 and 0 <= j + b < 7 and lache.p[int(j + b)][int(i + a)] for a, b in ((0, 0), (1, 0), (-1, 0), (0, 1), (0, -1)))
scheibe.je(lambda x, y, f: None if verdeckt(x, y) else f)

# ---- Salami: 10 x 10 Bildpunkte, gewölbt; die Scheibe ist mit dem Griff gekippt, das Licht kommt trotzdem von oben links
def wurst(x, y, _):
    dx, dy = x - 4.5, y - 4.5
    r, licht = math.hypot(dx, dy), -dx * 0.95 - dy * 0.3
    if r > 5.2:
        return None
    if r > 4.1:
        return "#c23440" if licht > 2.2 else "#7c1c28" if licht > -1.5 else "#5e1420"
    return "#b22e3a" if licht > 1.4 else "#9c2430" if licht > -2 else "#86202c"
salami = Bild(10, 10).je(wurst)
for x, y, b, l in ((2, 2, 2, 2), (5, 5, 2, 2), (5, 1, 2, 1), (2, 6, 2, 1), (7, 4, 1, 1)):
    salami.rechteck(x, y, b, l, "#f3dcc6")
    if b * l == 4:
        salami.punkt(x + b - 1, y + l - 1, "#dba890")

# ---- Griff: Wicklung creme, rot, grün läuft als Spirale um alle vier Seiten
BAND = [("#fff0dc", "#f3dcc6", "#c49c88"), ("#c23440", "#9c2430", "#6e1826"), ("#6cbc58", "#4f9a44", "#2f6432")]
def wickel(versatz):
    def f(x, y, _):
        v = y + x + versatz
        return "#3a1018" if v % 4 == 3 else BAND[v // 4 % 3][v % 4]
    return Bild(4, 13).je(f)

eisen = zeilen({"h": "#8f6354", "m": "#573a36", "d": "#38242a", "k": "#241618"}, "hhm", "mmd", "dkk")
Z = {"h": "#c08e74", "l": "#a87862", "m": "#6b463f", "n": "#573a36", "d": "#38242a", "k": "#241618"}
zinke = zeilen(Z,
    "lmnnnd",
    "lhnnhd",
    "lknnkd",
    "lmnnnd",
    "mddddk",
    *[".lmnk."] * 9,
    *["......"] * 4)

BL = {"h": "#6cbc58", "v": "#92d67a", "d": "#326c36", "w": "#4f9a44", "a": "#b4e08c"}
blatt = zeilen(BL,
    "...a...",
    ".hhadd.",
    "hhvawdd",
    "hvhadwd",
    "vhhaddw",
    ".hhadd.",
    ".hvawd.",
    "..had..",
    "...ad..",
    "...a...")

leder = Bild(3, 22).je(lambda x, y, _: "#7e3634" if x == 0 and y % 3 else "#8f5a4a" if x != 1 and y % 3 == 0 else ("#7e3634", "#6a2a2c", "#4a1f22")[x])

TEXTURES = {
    "zahn": zahn.tex(fit=True), "schneide_r": schneide.tex(fit=True), "schneide_l": schneide.kopfueber().tex(fit=True),
    "scheibe": scheibe.tex(fit=True), "salami": salami.tex(fit=True),
    "wickel_0": wickel(0).tex(texel=0.5), "wickel_4": wickel(4).tex(texel=0.5), "wickel_8": wickel(8).tex(texel=0.5),
    "eisen": eisen.tex(fit=True), "zinke": zinke.tex(fit=True),
    "faden": zeilen(K, "lm").tex(fit=True), "tropfen": zeilen(K, "lmm", "hlm", "lmd").tex(fit=True), "lache": lache.tex(fit=True),
    "blatt": blatt.tex(fit=True), "leder": leder.tex(fit=True),
    "leer": {"palette": {"b": "#000000"}, "rows": ["."], "fit": True},
}
S = ("front", "back", "left", "right")
USE = {
    "zahn": {"all": "leer", "back": "zahn", "right": "schneide_r", "left": "schneide_l"},
    "lache": {"all": "leer", "back": "lache"},
    "scheibe": {"all": "leer", "back": "scheibe"}, "salami": {"all": "leer", "back": "salami"},
    "wicklung": {"back": "wickel_0", "right": "wickel_4", "front": "wickel_8", "left": "wickel_8"},
    "eisen*": {f: "eisen" for f in S},
    "zinke": {"all": "leer", "back": "zinke"},
    # oben offen: Die schmalen Absätze würden sonst als helle Striche aufblitzen
    "faden": {"back": "faden", "left": "faden", "right": "faden", "top": "leer"}, "spitze": {"back": "faden", "left": "faden", "right": "faden", "top": "leer"},
    "tropfen": {**{f: "tropfen" for f in S}, "top": "leer"},
    "blatt": {"all": "leer", "back": "blatt"},
    "gurt": {"front": "leder"}, "schnalle": {"all": "leer", "front": "salami"}, "gurt_eisen": {"front": "eisen"},
}
