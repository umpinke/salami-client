"""
Hilfen für texture.py: Bilder malen statt Zeichenreihen tippen. In texture.py und model.py einfach ``import malen``.

    from malen import Bild, verlauf, mische

    b = Bild(16, 12)                            leer = durchsichtig
    b.rechteck(0, 0, 16, 12, "#7a1420")         x, y, Breite, Höhe
    b.kreis(8, 6, 5, "#b32424")                 Mitte und Radius in Bildpunkten (Kommazahlen erlaubt)
    b.vieleck([(8, 0), (16, 12), (0, 12)], "#d93a28")
    b.linie(2, 2, 13, 9, "#ffd070", dick=1)
    b.je(lambda x, y, alt: farbe oder None)     je Bildpunkt; None = durchsichtig, alt = bisherige Farbe
    b.rand("#2a0c12")                           färbt die äußersten Bildpunkte der Form
    b.licht(oben=0.18, unten=-0.2)              hellt die oberste Kante jeder Form auf, dunkelt die unterste ab
    b.koernung(0.05, saat=3)                    leichtes, festes Rauschen
    TEXTURES = {"klinge": b.tex(fit=True), "klinge_m": b.spiegel().tex(fit=True)}

``tex`` sammelt die Farben selbst ein. Mehr als 24 Farben je Bild sind im Format nicht erlaubt: dann werden die
ähnlichsten zusammengelegt. ``texel`` und ``fit`` wie in FORMAT.md.
"""

import math

ZEICHEN = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"


def rgb(farbe):
    return tuple(int(farbe[i : i + 2], 16) for i in (1, 3, 5))


def hexwert(werte):
    return "#" + "".join(f"{max(0, min(255, round(v))):02x}" for v in werte)


def _oklab(farbe):
    r, g, b = (v / 255 for v in rgb(farbe))
    r, g, b = (v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in (r, g, b))
    l, m, s = ((x * r + y * g + z * b) ** (1 / 3) for x, y, z in ((0.4122214708, 0.5363325363, 0.0514459929), (0.2119034982, 0.6806995451, 0.1073969566), (0.0883024619, 0.2817188376, 0.6299787005)))
    return (0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s)


def _aus_oklab(L, a, b):
    l, m, s = ((L + x * a + y * b) ** 3 for x, y in ((0.3963377774, 0.2158037573), (-0.1055613458, -0.0638541728), (-0.0894841775, -1.291485548)))
    lin = (4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)
    return hexwert(255 * (12.92 * v if v <= 0.0031308 else 1.055 * max(v, 0) ** (1 / 2.4) - 0.055) for v in lin)


def mische(a, b, anteil):
    """Farbe zwischen a (0) und b (1), gleichmäßig fürs Auge."""
    x, y = _oklab(a), _oklab(b)
    return _aus_oklab(*(p + (q - p) * anteil for p, q in zip(x, y)))


def verlauf(farben, stufen):
    """``stufen`` Farben entlang einer Reihe von Farben, z. B. verlauf(["#2a0c12", "#d93a28", "#ffe396"], 7)."""
    raus = []
    for i in range(stufen):
        t = i / max(1, stufen - 1) * (len(farben) - 1)
        k = min(int(t), len(farben) - 2)
        raus.append(mische(farben[k], farben[k + 1], t - k))
    return raus


def heller(farbe, um):
    """um > 0 heller (Richtung warmes Weiß), um < 0 dunkler (Richtung dunkles Violett) – Schatten werden so nie grau."""
    return mische(farbe, "#fff6e0", um) if um >= 0 else mische(farbe, "#120818", -um)


def zufall(x, y=0, saat=0):
    """Immer dieselbe Zufallszahl 0…1 für einen Bildpunkt."""
    n = (x * 374761393 + y * 668265263 + saat * 2147483647 + 1013904223) & 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((n ^ (n >> 16)) & 0xFFFFFFFF) / 4294967296


class Bild:
    def __init__(self, breite, hoehe, farbe=None):
        if not (1 <= breite <= 32 and 1 <= hoehe <= 32):
            raise ValueError("Bilder sind 1 bis 32 Bildpunkte breit und hoch")
        self.b, self.h = breite, hoehe
        self.p = [[farbe] * breite for _ in range(hoehe)]

    def kopie(self):
        neu = Bild(self.b, self.h)
        neu.p = [list(z) for z in self.p]
        return neu

    def punkt(self, x, y, farbe):
        if 0 <= x < self.b and 0 <= y < self.h:
            self.p[y][x] = farbe
        return self

    def je(self, regel):
        self.p = [[regel(x, y, self.p[y][x]) for x in range(self.b)] for y in range(self.h)]
        return self

    def _flaeche(self, drin, farbe):
        return self.je(lambda x, y, alt: farbe if drin(x + 0.5, y + 0.5) else alt)

    def rechteck(self, x, y, breite, hoehe, farbe):
        return self._flaeche(lambda a, b: x <= a < x + breite and y <= b < y + hoehe, farbe)

    def kreis(self, x, y, r, farbe, innen=0.0):
        """``innen`` > 0: Ring"""
        return self._flaeche(lambda a, b: innen <= math.hypot(a - x, b - y) < r, farbe)

    def oval(self, x, y, rx, ry, farbe):
        return self._flaeche(lambda a, b: ((a - x) / rx) ** 2 + ((b - y) / ry) ** 2 < 1, farbe)

    def vieleck(self, ecken, farbe):
        def drin(a, b):
            innen = False
            for (x0, y0), (x1, y1) in zip(ecken, ecken[1:] + ecken[:1]):
                if (y0 > b) != (y1 > b) and a < (x1 - x0) * (b - y0) / (y1 - y0) + x0:
                    innen = not innen
            return innen

        return self._flaeche(drin, farbe)

    def linie(self, x0, y0, x1, y1, farbe, dick=1.0):
        n = max(1, math.ceil(math.hypot(x1 - x0, y1 - y0) * 3))
        for i in range(n + 1):
            x, y = x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n
            if dick <= 1:
                self.punkt(int(math.floor(x + 1e-6)), int(math.floor(y + 1e-6)), farbe)
            else:
                self.kreis(x + 0.5, y + 0.5, dick / 2, farbe)
        return self

    def loeschen(self, drin):
        """``drin(x, y)`` wahr → durchsichtig"""
        return self.je(lambda x, y, alt: None if drin(x, y) else alt)

    def _leer(self, x, y):
        return not (0 <= x < self.b and 0 <= y < self.h) or self.p[y][x] is None

    def rand(self, farbe, bildrand=True):
        """Färbt Bildpunkte, die an Durchsichtiges (und mit ``bildrand`` an den Bildrand) stoßen."""
        alt = self.kopie()

        def aussen(x, y):
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                drin = 0 <= x + dx < self.b and 0 <= y + dy < self.h
                if (not drin and bildrand) or (drin and alt.p[y + dy][x + dx] is None):
                    return True
            return False

        return self.je(lambda x, y, f: farbe if f and aussen(x, y) else f)

    def licht(self, oben=0.18, unten=-0.2, links=0.0, rechts=0.0):
        """Kanten der Form aufhellen und abdunkeln – gibt flachen Flächen sofort Dicke."""
        alt = self.kopie()

        def ton(x, y, f):
            if f is None:
                return None
            for um, dx, dy in ((oben, 0, -1), (unten, 0, 1), (links, -1, 0), (rechts, 1, 0)):
                if um and alt._leer(x + dx, y + dy):
                    return heller(f, um)
            return f

        return self.je(ton)

    def koernung(self, staerke=0.05, saat=1, dichte=0.5):
        return self.je(lambda x, y, f: f if f is None or zufall(x, y, saat) > dichte else heller(f, (zufall(x, y, saat + 9) - 0.5) * 2 * staerke))

    def drauf(self, anderes, x=0, y=0):
        for j in range(anderes.h):
            for i in range(anderes.b):
                if anderes.p[j][i]:
                    self.punkt(x + i, y + j, anderes.p[j][i])
        return self

    def spiegel(self):
        neu = self.kopie()
        neu.p = [z[::-1] for z in self.p]
        return neu

    def kopfueber(self):
        neu = self.kopie()
        neu.p = self.p[::-1]
        return neu

    def tex(self, texel=None, fit=False):
        """Fertige Textur fürs Format; höchstens 24 Farben."""
        zahl = {}
        for zeile in self.p:
            for f in zeile:
                if f:
                    zahl[f.lower()] = zahl.get(f.lower(), 0) + 1
        ersatz = {f: f for f in zahl}
        while len(zahl) > 24:
            # die zwei ähnlichsten zusammenlegen, die häufigere bleibt
            labs = {f: _oklab(f) for f in zahl}
            namen = list(zahl)
            a, b = min(((p, q) for i, p in enumerate(namen) for q in namen[i + 1 :]), key=lambda paar: sum((u - v) ** 2 for u, v in zip(labs[paar[0]], labs[paar[1]])) * (1 + min(zahl[paar[0]], zahl[paar[1]])))
            bleibt, geht = (a, b) if zahl[a] >= zahl[b] else (b, a)
            zahl[bleibt] += zahl.pop(geht)
            ersatz = {f: bleibt if z == geht else z for f, z in ersatz.items()}
        if not zahl:
            raise ValueError("Bild ist ganz durchsichtig")
        zeichen = {f: ZEICHEN[i] for i, f in enumerate(sorted(zahl))}
        raus = {"palette": {z: f for f, z in zeichen.items()}, "rows": ["".join(zeichen[ersatz[f.lower()]] if f else "." for f in zeile) for zeile in self.p]}
        if fit:
            raus["fit"] = True
        elif texel and texel != 1:
            raus["texel"] = texel
        return raus
