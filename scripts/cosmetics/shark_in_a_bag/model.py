"""Hai in der Tüte: Kirmes-Fischtüte an der rechten Hüfte, darin ein viel zu großer lila Babyhai; die Rückenflosse piekst durch.

Der Wasserbauch besteht aus achteckigen Schichten (je zwei gerade und zwei um 45 Grad gedrehte Würfel), nach unten in drei Stufen
gerundet. Darüber laufen vier glatte Folienkanten und vier schräge Bahnen mit Glanzstreifen zum Knoten, vorn über den Kopf gespannt. Das
Gesicht drückt vorn heraus (ringsum ein Folienrand), rechts sticht die Rückenflosse durch ein ausgefranstes Loch. Die Seiten zeigen Rumpf und Brustflosse, hinten Schwanz und Goldfisch. Alles schwingt am Gürtel, unter der Hand.
"""
import math

WASSER, FOLIE, HAI, BAUCH = "#2ee0d0", "#c9fff6", "#7a4be0", "#ffd9e8"
ROT, AUGE, TIEF = "#ff3f5e", "#2a1440", "#4d2aa8"


def drehung(x, y, z):
    x, y, z = (math.radians(g) for g in (x, y, z))
    cx, sx, cy, sy, cz, sz = math.cos(x), math.sin(x), math.cos(y), math.sin(y), math.cos(z), math.sin(z)
    return ((cz * cy, cz * sy * sx - sz * cx, cz * sy * cx + sz * sx), (sz * cy, sz * sy * sx + cz * cx, sz * sy * cx - cz * sx), (-sy, cy * sx, cy * cx))


def mal(a, b):
    return [[sum(a[i][k] * b[k][j] for k in range(3)) for j in range(3)] for i in range(3)]


def dreh(m, v):
    return tuple(sum(m[i][k] * v[k] for k in range(3)) for i in range(3))


def plus(a, b):
    return tuple(p + q for p, q in zip(a, b))


def kette(*winkel):
    """Mehrere Drehungen nacheinander als eine – spart Ebenen."""
    r = drehung(0, 0, 0)
    for w in winkel:
        r = mal(r, drehung(*w))
    return math.degrees(math.atan2(r[2][1], r[2][2])), math.degrees(-math.asin(max(-1, min(1, r[2][0])))), math.degrees(math.atan2(r[1][0], r[0][0]))


GIER = -27  # die Tüte ist nach vorn außen gedreht
HAKEN = (-3.6, -2.88, -11.2)
STIRN = (-3.95, 2.5)  # y und z der Kante über der Stirn, von dort spannt die Folie zum Hals
MITTE = (-9.4, -1.9, -18.85)  # Mitte der Tüte


def build(h):
    c = h.hat("shark_in_a_bag", {"en_us": "Shark in a Bag", "de_de": "Hai in der Tüte"}, anchor="belt", slot="hip", reward="shop_shark_in_a_bag")

    # ---- rote Schnur um die Hüfte, Knoten vorn rechts
    h.box(c, ROT, (-4.4, -2.42, -11.6), (4.4, 2.42, -10.8), name="gurt")

    p = h.pivot(c, HAKEN, name="schwung")
    p["swing"] = [7, 0, 2]
    m = tuple(a - b for a, b in zip(MITTE, HAKEN))
    h.box(c, ROT, (-0.6, -0.45, -0.45), (0.6, 0.5, 0.75), p, name="knoten")

    # lose Enden am Knoten
    for x, y, z in ((-0.3, -0.12, 1.7), (0.32, -0.25, 2.3)):
        h.box(c, ROT, (x - 0.2, y - 0.2, -z), (x + 0.2, y + 0.2, -0.4), p, name="schnur")

    # Schnur bis zur Schlaufe vorn am Tütenknoten
    ziel = plus(m, dreh(drehung(0, 0, GIER), (0.75, -1.2, 5.3)))
    lang = math.hypot(*ziel)
    s = h.pivot(c, (0, 0, 0), (math.degrees(math.asin(ziel[1] / lang)), math.degrees(math.atan2(-ziel[0], -ziel[2])), 0), p, name="schnur")
    h.box(c, ROT, (-0.3, -0.3, -lang), (0.3, 0.3, 0), s, name="schnur")

    t = h.pivot(c, m, (0, 0, GIER), p, name="tuete")
    schraeg = h.pivot(c, m, (0, 0, GIER + 45), p, name="schraeg")

    def box(name, farbe, unten, oben, eltern=t):
        h.box(c, farbe, unten, oben, eltern, name=name)

    # ---- Wasser: achteckige Schichten. a = Abstand der geraden Seiten, w = deren halbe Breite
    def schicht(quer, tief, ecke, a, w, u, o):
        d, e = (a + w) / math.sqrt(2), (a - w) / math.sqrt(2)
        box(quer, WASSER, (-a, -w, u), (a, w, o))
        box(tief, WASSER, (-w, -a, u - 0.03), (w, a, o))
        box(ecke + "_a", WASSER, (-d, -e, u - 0.06), (d, e, o), schraeg)
        box(ecke + "_b", WASSER, (-e, -d, u - 0.09), (e, d, o), schraeg)

    schicht("schulter_quer", "schulter_tief", "schulter_x", 3.35, 2.05, 0.5, 1.0)
    schicht("bauch_quer", "bauch_tief", "bauch_x", 3.75, 2.3, -2.4, 0.5)
    schicht("boden_quer", "boden_tief", "boden_x", 3.3, 2.0, -3.1, -2.4)
    schicht("boden_quer", "boden_tief", "boden_x", 2.65, 1.6, -3.75, -3.1)
    schicht("boden_quer", "boden_tief", "boden_x", 1.75, 1.05, -4.25, -3.75)

    # ---- Folie: vier schräge Bahnen von der Wasserkante zum Hals, dazwischen vier glatte Kanten
    weit, unten, hals = 3.32, 0.98, 4.5
    schraege, lb = math.degrees(math.atan2(weit - 0.8, hals - unten)), math.hypot(weit - 0.8, hals - unten)
    for name, ort, w, u, o in (
        ("bahn_l", (weit, 0, unten), (0, -schraege, 0), (-0.1, -2.05, 0), (0, 2.05, lb)),
        ("bahn_loch", (-weit, 0, unten), (0, schraege, 0), (0, -2.05, 0), (0.1, 2.05, lb)),
        ("bahn_v", (0, STIRN[0], STIRN[1]), (-math.degrees(math.atan2(-0.8 - STIRN[0], hals - STIRN[1])), 0, 0), (-2.05, 0, 0), (2.05, 0.1, math.hypot(-0.8 - STIRN[0], hals - STIRN[1]))),
        ("bahn_h", (0, weit, unten), (schraege, 0, 0), (-2.05, -0.1, 0), (2.05, 0, lb)),
    ):
        box(name, FOLIE, u, o, h.pivot(c, ort, w, t, name=name))
    for x in (-1, 1):
        for y in (-1, 1):
            a, b = (x * 2.66, 2.66, 0.9) if y > 0 else (x * 2.2, *STIRN), (x * 0.7, y * 0.7, hals)
            v = tuple(q - r for r, q in zip(a, b))
            lang = math.hypot(*v)
            k = h.pivot(c, a, (math.degrees(math.asin(-v[1] / lang)), math.degrees(math.atan2(v[0], v[2])), 0), t, name="kante")
            box("kante", FOLIE, (-0.13, -0.13, 0), (0.13, 0.13, lang), k)
    box("hals", FOLIE, (-0.85, -0.8, 4.2), (0.85, 0.8, 4.85))
    box("knoten", ROT, (-1.1, -1.05, 4.75), (1.1, 1.05, 5.55))
    box("schlaufe", ROT, (0.3, -1.5, 4.8), (1.2, -0.95, 5.75))
    box("hals", FOLIE, (-0.85, -0.8, 5.45), (0.85, 0.8, 6.0))
    box("zipfel", FOLIE, (-1.45, -1.3, 5.8), (1.45, 1.3, 6.75))

    # ---- Hai: der Kopf drückt die Folie vorn heraus, das Gesicht klebt platt daran
    box("gesicht", HAI, (-2.8, -4.02, -2.9), (2.8, -3.8, 2.65))
    box("saum", WASSER, (-2.78, -3.99, -2.2), (2.78, -3.2, 1.95))  # Schmalseiten der gespannten Folie, Ecken gebrochen
    box("saum", WASSER, (-2.1, -3.96, -2.88), (2.1, -3.23, 2.63))
    box("kopf", HAI, (-2.42, -3.82, 0.9), (2.42, -1.0, 2.25))
    box("rumpf", HAI, (-1.9, -1.5, 0.9), (1.9, 2.1, 2.38))
    for x in (-1.32, 1.32):
        box("auge", AUGE, (x - 0.95, -4.27, 0.1), (x + 0.95, -3.98, 2.0))
    # Schwanz hinten gegen die Folie gequetscht, daneben der Goldfisch, der eigentlich hineingehört
    box("schwanz", TIEF, (-2.8, 3.7, -2.75), (2.8, 4.0, 1.8))

    # ---- Rückenflosse: Platte, vorn drei und hinten zwei glatte, immer stärker geneigte Leisten
    ort, neigung = (-2.1, 0.1, 1.4), (0, -20, -14)
    f = h.pivot(c, ort, neigung, t, name="flosse")
    box("flosse", HAI, (-3.2, -0.14, 0), (2.2, 0.14, 5.94), f)
    for name, rand, kurve in (("leiste", -1, ((2.35, -0.2), (1.75, 2.5), (0.75, 4.7), (-1.2, 6.55))), ("hinten", 1, ((-1.35, -0.1), (-1.2, 3.1), (-1.8, 6.33)))):
        for i, ((x0, z0), (x1, z1)) in enumerate(zip(kurve, kurve[1:])):
            lang = math.hypot(x1 - x0, z1 - z0)
            d = 0.34 - 0.05 * i if rand < 0 else 0.2 + 0.03 * i
            leiste = h.pivot(c, plus(ort, dreh(drehung(*neigung), (x0, 0, z0))), kette(neigung, (0, math.degrees(math.atan2(x1 - x0, z1 - z0)), 0)), t, name=name)
            box(name, HAI, (-0.55 + 0.07 * i, -d, 0) if rand < 0 else (0, -d, -0.03), (0, d, lang + 0.1) if rand < 0 else (0.34, d, lang), leiste)

    # Spritzer im Bogen aus dem Loch
    for x, y, z, k in ((-4.6, 0.1, 2.5, 0.52), (-5.75, 0.2, 3.25, 0.4), (-6.8, 0.3, 2.95, 0.28)):
        box("tropfen", WASSER, (x - k, y - k, z - k), (x + k, y + k, z + k))
