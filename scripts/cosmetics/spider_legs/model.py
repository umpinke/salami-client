"""Spinnenbeine: eine Spinne klammert sich an den Rücken – Kopf mit acht Augen, Hinterleib mit pinker Sanduhr, je Seite
drei Beine aus vier Gliedern. Jedes Glied wird von Gelenk zu Gelenk gerechnet und hängt direkt am schwingenden
Drehpunkt (links/rechts außen = oberes + unteres Bein, Mitte gegenläufig). Oberes und unteres Bein haben dieselben
Winkel, nur andere Längen: So teilen sie sich die Drehpunkte (Grenze: 32 Teile). Die Kniewürfel liegen ungedreht im
schwingenden Teil, der um KNIE Grad gekippt ist – so stehen sie als Rauten da, ohne eigene Teile zu kosten.
"""
import math

CHITIN, BORSTE, GLUT, GIFT = "#2a1b3a", "#5b2f7a", "#ff3fa8", "#47f0dc"
KNIE = 40
GLIEDER = ("huefte", "schenkel", "schiene", "kralle")
#            halbe Dicke quer, halbe Tiefe
DICKE = {"huefte": (1.05, 0.95), "schenkel": (0.975, 0.9), "schiene": (0.8, 0.72)}
BORSTEN = 2.0  # halbe Breite der Haarplatte: 8 Bildpunkte zu 0,5, die mittleren vier stecken im Bein
# Kralle: drei ineinander steckende Würfel (Ende als Anteil der Länge, halbe Dicke quer, halbe Tiefe). Alle beginnen am
# Knie und tragen dasselbe Bild (oberstes Fünftel Gift, Rest Chitin): Das Chitin der inneren steckt in den äußeren.
STUFEN = ((0.645, 0.74, 0.66), (0.81, 0.52, 0.46), (1.0, 0.3, 0.27))
# Winkel je Glied: (0 = hoch, 90 = nach außen, 180 = runter; dann nach hinten). Außen greift nach vorn, Mitte bleibt hinten.
WINKEL = {
    "aussen": ((64, 34), (27, 36), (133, -30), (165, -45)),
    "mitte": ((78, 28), (37, 30), (131, 4), (161, -8)),
}
#        Gruppe, Hüfte, Längen, Knie (halbe Kante) an Gelenk 1, 2, 3
BEINE = (
    ("aussen", (2.0, 4.5, -2.8), (5.2, 12.5, 9.2, 9.8), (0, 1.42, 1.0)),
    ("aussen", (2.9, 5.7, -6.2), (4.0, 4.6, 5.2, 8.8), (0, 1.2, 0.95)),
    ("mitte", (2.2, 4.9, -4.8), (4.6, 7.4, 4.9, 9.2), (0, 1.2, 0.95)),
)
DREHPUNKT = {"aussen": (2.0, 4.0, -4.4), "mitte": (2.4, 4.2, -4.4)}
# Laufen, Grad: senken (nach außen unten) und nach hinten. Beides zusammen, dann bleibt die Spannweite fast gleich.
SCHRITT = {"aussen": (3, 11), "mitte": (-1.5, -11)}


def dreh_y(v, grad):
    c, s = math.cos(math.radians(grad)), math.sin(math.radians(grad))
    return (c * v[0] + s * v[2], v[1], c * v[2] - s * v[0])


def dreh_z(v, grad):
    c, s = math.cos(math.radians(grad)), math.sin(math.radians(grad))
    return (c * v[0] - s * v[1], s * v[0] + c * v[1], v[2])


def plus(a, b):
    return tuple(p + q for p, q in zip(a, b))


def minus(a, b):
    return tuple(p - q for p, q in zip(a, b))


def richtung(winkel, lang):
    return dreh_z(dreh_y((0, 0, lang), winkel[0]), winkel[1])


def build(h):
    c = h.hat("spider_legs", {"en_us": "Spider Legs", "de_de": "Spinnenbeine"}, anchor="wings", glow=True, reward="shop_spider_legs")
    for s, tag in ((1, "l"), (-1, "r")):
        for gruppe, ort in DREHPUNKT.items():
            w = h.pivot(c, (ort[0] * s, ort[1], ort[2]), (0, KNIE * s, 0), name=f"{gruppe}_{tag}")
            ab, zurueck = SCHRITT[gruppe]
            # swing zählt in Spielachsen (y unten, z hinten) und im gekippten Teil, deshalb um KNIE zurückgedreht
            k = math.radians(KNIE)
            w["swing"] = [round(-zurueck * math.sin(k), 2), round(-zurueck * math.cos(k) * s, 2), round(ab * s, 2)]
            gelenke = {}

            def glied(name, i, von, lang, b, t, farbe, unten=0.0):
                """Ein Würfel von ``von`` aus ``lang`` weit in Richtung des Glieds i; gleiche Winkel teilen den Drehpunkt."""
                a, g = WINKEL[gruppe][i]
                if name not in gelenke:
                    # erst zurückkippen (KNIE), dann Glied: Rz(g)·Ry(a) im Raum des Körpers
                    p0 = h.pivot(c, spiegeln(dreh_y(minus(von, ort), -KNIE)), euler(a, g, s), w, name=name)
                    gelenke[name] = (p0, von)
                p0, start = gelenke[name]
                d = dreh_y(dreh_z(minus(von, start), -g), -a)
                h.box(c, farbe, (d[0] * s - b, d[1] - t, d[2] + unten), (d[0] * s + b, d[1] + t, d[2] + lang), p0, name=f"{name}_{tag}")

            def spiegeln(v):
                return (v[0] * s, v[1], v[2])

            for g, huefte, laengen, knie in BEINE:
                if g != gruppe:
                    continue
                von = huefte
                for i, name in enumerate(GLIEDER):
                    if name == "kralle":
                        for ende, b, t in STUFEN:
                            glied(name, i, von, laengen[i] * ende, b, t, GIFT)
                    else:
                        glied(name, i, von, laengen[i], *DICKE[name], CHITIN, -0.5 if name == "schenkel" else 0)
                    if name in ("schenkel", "schiene") and laengen[i] > 4.8:  # am kurzen Schenkel unten wäre es nur Gewusel
                        glied("borste_" + name, i, von, laengen[i], BORSTEN, 0.06, BORSTE)
                    von = plus(von, richtung(WINKEL[gruppe][i], laengen[i]))
                    if i < 3 and knie[i]:
                        k, m = knie[i], spiegeln(dreh_y(minus(von, ort), -KNIE))
                        h.box(c, GLUT, tuple(v - k for v in m), tuple(v + k for v in m), w, name="knie")
    # die Spinne selbst
    h.box(c, CHITIN, (-2.5, 2.35, -7.8), (2.5, 4.7, -1.5), name="panzer")
    h.box(c, CHITIN, (-2.8, 3.2, -10.8), (2.8, 6.0, -5.4), name="leib")
    h.box(c, CHITIN, (-1.5, 3.4, -11.8), (1.5, 5.4, -10.7), name="panzer")
    h.box(c, CHITIN, (-2.0, 3.6, -3.7), (2.0, 6.1, -0.6), name="kopf")
    for s in (1, -1):
        h.box(c, GIFT, (s * 0.8 - 0.32, 5.7, -5.35), (s * 0.8 + 0.32, 6.5, -3.2), name="zahn")


def euler(a, g, s):
    """Ry(-KNIE)·Rz(g)·Ry(a) als Winkel um x, y, z (Reihenfolge wie h.pivot: Rz·Ry·Rx), gespiegelt für rechts."""
    spalten = [dreh_y(dreh_z(dreh_y(e, a), g), -KNIE) for e in ((1, 0, 0), (0, 1, 0), (0, 0, 1))]
    m = [[spalten[k][z] for k in range(3)] for z in range(3)]
    y = math.asin(max(-1, min(1, -m[2][0])))
    x, zz = math.atan2(m[2][1], m[2][2]), math.atan2(m[1][0], m[0][0])
    return (math.degrees(x), math.degrees(y) * s, math.degrees(zz) * s)
