"""Umriss, Bänder und Säume der Flügel werden gerechnet: Abstand zum Rand gibt Fransen und Saum, Abstand zum Auge die Bänder."""
import math

from malen import Bild, mische, verlauf

T = 0.8  # wie in model.py
PFLAUME, WEIN, ROST, IRIS, PINK, NACHT, CREME = "#2a1233", "#6e2548", "#c8552b", "#ff9a2b", "#ff3f8e", "#0d0612", "#ffe9cf"
DUNKEL = "#1c0b26"
OBEN = ((0.0, 13.6), 22, 22)
UNTEN = ((0.0, 3.2), 17, 17)
AUGE = (7.2, 2.4)


def fransen(punkte, lang, tief):
    """Kante in Zacken der Breite ``lang`` teilen: jede zweite Ecke rückt um ``tief`` nach innen (rechts der Laufrichtung)."""
    raus = []
    for (x0, z0), (x1, z1) in zip(punkte, punkte[1:]):
        weit = math.hypot(x1 - x0, z1 - z0)
        n = max(1, round(weit / lang))
        nx, nz = (z1 - z0) / weit, -(x1 - x0) / weit
        for i in range(n):
            a, m = i / n, (i + 0.55) / n
            raus.append((x0 + (x1 - x0) * a, z0 + (z1 - z0) * a))
            raus.append((x0 + (x1 - x0) * m + nx * tief, z0 + (z1 - z0) * m + nz * tief))
    return raus + [punkte[-1]]


# Umrisse in Flügelmaßen (außen, hoch), Außenkante von der Spitze nach unten
OBEN_FORM = [(0, -1.5), (0, 2.5), (3, 6.2), (7, 10.2), (11, 12.3)] + fransen([(16.9, 13.2), (17.0, 8.5), (15.4, 3.6), (12.6, -0.6), (8.2, -3.4)], 2.4, 1.3) + [(3.5, -3.4)]
UNTEN_FORM = [(0, -1), (0, 2.8), (6, 2.9), (11, 2.2)] + fransen([(13.2, 0), (12.9, -3.6), (10.6, -7.2), (7.2, -10.2)], 2.4, 1.2) + [(4.6, -7.4), (1.6, -5.0)]


class Flaeche:
    """Raster eines Flügels: welche Bildpunkte da sind und wie weit sie vom Rand liegen (1 = Rand)."""

    def __init__(self, raster, form):
        (self.u, self.v), self.b, self.h = raster
        b = Bild(self.b, self.h).vieleck([((x - self.u) / T, (self.v - z) / T) for x, z in form], "#ffffff")
        self.da = {(x, y) for y in range(self.h) for x in range(self.b) if b.p[y][x]}
        self.tiefe, rest, n = {}, set(self.da), 1
        while rest:
            rand = {(x, y) for x, y in rest if any((x + i, y + j) not in rest for i, j in ((1, 0), (-1, 0), (0, 1), (0, -1)))}
            for p in rand:
                self.tiefe[p] = n
            rest -= rand
            n += 1

    def ort(self, x, y):
        return self.u + (x + 0.5) * T, self.v - (y + 0.5) * T

    def male(self, regel):
        return Bild(self.b, self.h).je(lambda x, y, _: regel(*self.ort(x, y), self.tiefe[x, y], x, y) if (x, y) in self.da else None)


O, U = Flaeche(OBEN, OBEN_FORM), Flaeche(UNTEN, UNTEN_FORM)


def auge(u, v):
    return math.hypot(u - AUGE[0], v - AUGE[1])


def aussen_o(u, v):
    """liegt an der Außenkante (nicht vorn oder innen)"""
    return u > 8.8 and v < 13.2 - max(0, 16 - u) * 0.42


SAMT = ["#1c0b26", "#241030", PFLAUME, "#34173d"]
FRANSE = [CREME, "#ffc9a0"]
# Bänder um das Auge, vom Augenrand nach außen: Gesichtsschleier, dann ruhige Wellen
BAND = ["#1c0b26", ROST, WEIN, "#1c0b26", "#241030", WEIN, "#9c3a4a", WEIN, "#241030", "#1c0b26", "#4a1a3c", WEIN, "#4a1a3c", "#1c0b26", PFLAUME, "#4a1a3c", PFLAUME]


def saum(aussen, d, x, y):
    if d == 1:
        return FRANSE[(x + y) % 3 == 0] if aussen else ROST if x > 7 else "#9c3a3c" if x > 4 else WEIN
    return PINK if aussen else "#4a1a3c"


def oben_hinten(u, v, d, x, y):
    e = auge(u, v)
    if e < 3.6:
        return None  # liegt unter dem Auge
    if d <= 2:
        return saum(aussen_o(u, v), d, x, y)
    if d == 3 and aussen_o(u, v):
        return "#8a2358"
    w = math.atan2(v - AUGE[1], u - AUGE[0])
    i = int((e - 4.7 + (0.4 * math.cos(w * 8) if e > 7.5 else 0)) / T)
    return BAND[max(0, min(len(BAND) - 1, i))]


def aussen_u(u, v):
    return u > 4 and v < (0.4 if u < 12 else 1.5)


def vorn(aussen, d, x, y):
    if d <= 2:
        return saum(aussen, d, x, y)
    if d == 3 and aussen:
        return "#8a2358"
    return SAMT[3] if d == 4 else SAMT[1] if d == 5 else SAMT[0]


def adern(flaeche, bild, wurzel, enden):
    """Adern als saubere Linien von der Wurzel zum Rand, nach außen glühend"""
    for ende in enden:
        spur = Bild(flaeche.b, flaeche.h)
        p = [((a - flaeche.u) / T, (flaeche.v - b) / T) for a, b in (wurzel, ende)]
        spur.linie(*p[0], *p[1], "#ffffff")
        for (x, y), d in flaeche.tiefe.items():
            if spur.p[y][x] and d > 2 and bild.p[y][x]:
                bild.p[y][x] = verlauf([WEIN, "#9c3a3c", ROST, "#ff7a26"], flaeche.b)[x]
    return bild


def verdeckt(flaeche, u, v):
    """liegt (mit einem Bildpunkt Luft rundum) hinter der anderen Fläche; die Drehpunkte sind 2 Pixel höhenversetzt"""
    x, y = int((u - flaeche.u) // T), int((flaeche.v - v) // T)
    return all((x + i, y + j) in flaeche.da for i in (-1, 0, 1, 2) for j in (-2, -1, 0, 1, 2))


def oben_vorn(u, v, d, x, y):
    if verdeckt(U, u, v + 2):
        return None
    return vorn(aussen_o(u, v), d, x, y)


# Federwangen: helle Bögen unter dem Auge, dazwischen dunkle Fahnen – oben hell, unten dunkel
BOEGEN = [(CREME, "#a83e34"), (CREME, "#8c3040"), ("#ffb27a", WEIN), ("#ff8a5a", "#4a1a3c"), ("#e0486a", "#34173d"), (PINK, "#1c0b26")]


def unten_hinten(u, v, d, x, y):
    if verdeckt(O, u, v - 2):
        return None
    if d <= 2:
        return saum(aussen_u(u, v), d, x, y)
    i, z = divmod(int((math.hypot(u - 7.2, v - 4.4) - 4.2) / T), 3)
    hell, dunkel = BOEGEN[max(0, min(5, i))]
    return hell if z == 2 else dunkel if z else mische(dunkel, NACHT, 0.35)


def unten_vorn(u, v, d, x, y):
    return vorn(aussen_u(u, v), d, x, y)


def scheibe(n, toene):
    """runde Scheibe, Farben von außen nach innen"""
    def ton(x, y, _):
        r = math.hypot(x + 0.5 - n / 2, y + 0.5 - n / 2)
        return None if r > n / 2 + 0.05 else toene[min(len(toene) - 1, int(n / 2 + 0.05 - r))]
    return Bild(n, n).je(ton)


RING = scheibe(12, [PINK, "#d92a78", NACHT])
AUGAPFEL = scheibe(10, ["#ff5a1f", "#ff8420", "#ffdca6", NACHT])


def zeilen(reihen, **farben):
    return Bild(len(reihen[0]), len(reihen)).je(lambda x, y, _: farben.get(reihen[y][x]))


BRAUE = zeilen([".c.", ".c.", "cpc", "cpc", "prp", "rwr", "rwr", "wdw", "wdw", "rwr", "wdw", "wdw", "wdw", "wdw", "wdw", "wdw", "wdw"], c=CREME, p="#ffb27a", r=ROST, w=WEIN, d="#34173d")
FUEHLER = zeilen(["..c..", ".cpc.", "ccpcc", ".cpc.", "ccpcc", ".cpc.", "ccpcc", ".prp.", "pprpp", ".prp.", ".prp.", "..r.."], c=CREME, p="#ff7aa0", r=ROST)
PELZ = zeilen(["abcba", "bcdcb", "cbabc", "dcbcd", "abcba"], a=WEIN, b="#8a2f50", c="#c8604a", d="#ffc9a0")
KRAGEN = zeilen(["abaababaab", "bcbbcbcbbc", "cdccdcdccd", "d.cd.d.dc.", "..d....d.."], a="#4a1a3c", b=WEIN, c="#b34a4a", d=CREME)
SCHNABEL = zeilen(["ohcho", "ohcho", "ddodd"], o="#ff7a26", h="#ffb066", c=CREME, d="#b0452a")

oh, ov, uh, uv = O.male(oben_hinten), adern(O, O.male(oben_vorn), (0, -0.5), ((17, 11), (17, 5), (13, 0))), U.male(unten_hinten), adern(U, U.male(unten_vorn), (0, 1.5), ((14, -1), (12, -7), (7, -10)))
TEXTURES = {
    "oh": oh.tex(fit=True), "oh_m": oh.spiegel().tex(fit=True), "ov": ov.tex(fit=True), "ov_m": ov.spiegel().tex(fit=True),
    "uh": uh.tex(fit=True), "uh_m": uh.spiegel().tex(fit=True), "uv": uv.tex(fit=True), "uv_m": uv.spiegel().tex(fit=True),
    "ring": RING.tex(fit=True), "iris": AUGAPFEL.tex(fit=True),
    "braue": BRAUE.tex(T), "fuehler": FUEHLER.tex(fit=True), "pelz": PELZ.tex(fit=True), "kragen": KRAGEN.tex(fit=True), "schnabel": SCHNABEL.tex(fit=True),
    # zeichnet nichts: Schmalseiten sind dünner als ein Bildpunkt, getroffen wird nur die leere erste Reihe oder Spalte
    "leer": {"palette": {"a": PFLAUME}, "rows": ["...", "...", "..a"], "texel": 8},
}


def duenn(vorn, hinten):
    return {"all": "leer", "front": vorn, "back": hinten}


USE = {
    "oben_l": duenn("ov", "oh_m"), "oben_r": duenn("ov_m", "oh"),
    "unten_l": duenn("uv", "uh_m"), "unten_r": duenn("uv_m", "uh"),
    "ring": {"all": "leer", "back": "ring"}, "iris": {"all": "leer", "back": "iris"},
    "braue": duenn("braue", "braue"), "fuehler": duenn("fuehler", "fuehler"),
    "pelz": {"back": "pelz", "left": "pelz", "right": "pelz", "top": "pelz"},
    "kragen": {"all": "leer", "front": "kragen"},
    "schnabel": {"back": "schnabel", "left": "schnabel", "right": "schnabel"},
}
