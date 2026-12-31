"""Anglerfisch-Mütze: Ein kugeliger Tiefseefisch hat den Kopf halb verschluckt und schielt auf seinen eigenen Köder.

Der Körper ist ein Kugelkörper aus lauter gleich großen Quadraten (Rhombenkuboktaeder): gerade und schräge Flächen,
alle im Abstand R um die Mitte Z. Die Balken laufen innen durch den Kopf, das sieht niemand: Ein schräger Balken
liefert oben die Schulter und gegenüber unten den Bauch."""

HAUT, MAUL, ZAHN = "#22102e", "#8a2040", "#dff0cf"
KOEDER, AUGE, FLOSSE = "#3df5e0", "#ff9d3c", "#6a2560"
R, K, Z = 6.6, 2.74, 5.6


def build(h):
    c = h.hat("anglerfish_hat", {"en_us": "Anglerfish Hat", "de_de": "Anglerfisch-Mütze"}, anchor="head", slot="head", glow=True, reward="shop_anglerfish_hat")

    def box(name, farbe, a, b, p=None):
        h.box(c, farbe, a, b, p, name=name)

    # Kugel: gerade Flächen
    box("seite", HAUT, (-R, 0.1 - K, Z - K), (R, K - 0.1, Z + K))
    box("hinten", HAUT, (-K, 4.0, Z - K), (K, R, Z + K))
    box("oben", HAUT, (-K, 0.1 - K, 8.5), (K, K - 0.1, Z + R))
    box("kern", HAUT, (-4.57, -4.57, 7.6), (4.57, 4.57, 8.57))
    # schräge Flächen, je Richtung ein Drehpunkt
    for grad in (45, 135):
        p = h.pivot(c, (0, 0, 0), (0, 0, grad), name="ecke")
        box("ecke", HAUT, (4.5, -K, Z - K), (R, K, Z + K), p)
    rand = h.pivot(c, (0, 0, 0), (0, 0, 45), name="rand")
    box("lippe_l", HAUT, (-K, -R, 6.9), (K, -3.6, 8.45), rand)
    box("lippe_r", HAUT, (-R, -K, 6.9), (-3.6, K, 8.45), rand)
    # Schlund: umschließt die Unterkante des Kopfs samt Hutschicht, sonst blitzt der Skin unter der Kugel heraus
    box("schlund", HAUT, (-4.95, -2.4, -0.62), (4.95, 4.7, 3.0))
    quer = h.pivot(c, (0, 0, Z), (0, 45, 0), name="quer")
    box("schulter_l", HAUT, (-K, -K, -R), (K, K, R), quer)
    box("schulter_r", HAUT, (-R, 0.05 - K, -K), (R, K - 0.05, K), quer)
    laengs = h.pivot(c, (0, 0, Z), (45, 0, 0), name="laengs")
    box("stirn", HAUT, (-K, -K, 3.4), (K, K, R), laengs)
    box("nacken", HAUT, (-K, 3, -K), (K, R, K), laengs)
    box("bauch", HAUT, (-K, -1.5, -R), (K, K, -3), laengs)

    # Maulwinkel kippen oben nach hinten; Wangen halten den Unterkiefer
    w = h.pivot(c, (0, -3.5, 0.4), (-6, 0, 0), name="winkel")
    for s in (1, -1):
        a, b = sorted((s * 4.6, s * 5.75))
        box("winkel", MAUL, (a, -0.85, 0), (b, 1.2, 7), w)
    box("wange", HAUT, (-6.62, -3.96, -1.2), (6.62, -2.3, 2.95))
    box("kiefer", HAUT, (-2.85, -7.0, -1.5), (2.85, -5.3, 0.4))
    box("kiefer_l", HAUT, (-2.85, -6.95, -1.45), (2.7, -5.9, 0.35), rand)
    box("kiefer_r", HAUT, (-6.95, -2.85, -1.45), (-5.9, 2.7, 0.35), rand)
    box("zunge", HAUT, (-3.9, -5.6, -0.75), (3.9, -3.2, -0.1))

    # Zähne: ein schlanker Kern über die ganze Länge, darüber eine dickere Hülse am Ansatz.
    # Beide beginnen oben am selben Punkt, darum läuft der Farbverlauf durch.
    def zahn(p, x, y, lang, dick, t):
        oben = 0.4 if t == "o" else 0.95  # der rosige Ansatz steckt im Zahnfleisch, nur sein Rand schaut heraus
        d, e = dick / 2, dick * 0.36
        if lang < 2.4:
            box("zahn_" + t, ZAHN, (x - e, y - e, -lang), (x + e, y + e, oben), p)
            return
        box("zahn_" + t, ZAHN, (x - d, y - d, -lang * 0.45), (x + d, y + d, oben), p)
        box("zahn_" + t, ZAHN, (x - e, y - e, -lang), (x + e, y + e, oben - 0.04), p)

    O, U = 7.75, 0.2
    for ort, dreh, zaehne in (
        ((-1.9, -6.0, O), (-4, 7, 0), ((0, 0, 3.4, 0.8), (1.9, 0, 2.2, 0.75), (3.9, 0, 3.0, 0.8))),
        ((4.2, -4.8, O), (-4, -5, 42), ((0, 0, 6.0, 1.0), (1.7, 0.1, 3.6, 0.8))),
        ((-4.1, -4.9, O), (-4, 7, -42), ((0, 0, 5.1, 1.0), (-1.7, 0.1, 4.2, 0.8))),
        ((3.75, -5.05, U), (6, 172, 44), ((0, 0, 2.5, 0.9), (1.92, 0.6, 1.9, 0.8))),
        ((-3.7, -5.05, U), (6, 187, -44), ((0, 0, 3.2, 0.95), (-1.95, 0.6, 1.6, 0.8))),
    ):
        p = h.pivot(c, ort, dreh, name="zahnreihe")
        for x, y, lang, dick in zaehne:
            zahn(p, x, y, lang, dick, "o" if ort[2] > 3 else "u")

    # Augen: winzig, viel zu weit außen, beide schielen auf den Köder
    for s, t in ((1, "l"), (-1, "r")):
        p = h.pivot(c, (s * 5.2, -4.5, 9.9), (0, s * 8, s * 10), name="auge")
        q = h.pivot(c, (0, 0, 0), (0, 0 if s > 0 else 180, 0), p, name="apfel")  # rechts kopfüber: so passt ein Seitenbild für beide
        box("auge_" + t, AUGE, (-1.25, -1.2, -1.25), (1.25, 0.5, 1.25), q)
        box("lid", HAUT, (-1.45, -1.4, 1.1), (1.45, 1.2, 1.75), p)
        box("lid", HAUT, (-1.45, -0.7, -1.5), (1.45, 1.3, -0.5), p)

    # Angel aus drei Stücken; der Köder schwebt frei über und vor den Augen
    a = h.pivot(c, (0, -2.4, 11.8), (12, 0, 0), name="angel")
    box("stiel", FLOSSE, (-0.5, -0.5, -0.6), (0.5, 0.5, 3.0), a)
    b = h.pivot(c, (0, 0, 2.8), (52, 0, 0), a, name="angel")
    box("stiel", FLOSSE, (-0.4, -0.4, -0.2), (0.4, 0.4, 4.4), b)
    d = h.pivot(c, (0, 0, 4.2), (42, 0, 0), b, name="angel")
    box("stiel", FLOSSE, (-0.3, -0.3, -0.2), (0.3, 0.3, 3.2), d)
    y, z, g, k = -11.1, 15.05, 1.35, 0.9
    box("koeder", KOEDER, (-g, y - k, z - k), (g, y + k, z + k))
    box("koeder", KOEDER, (-k + 0.04, y - g, z - k + 0.04), (k - 0.04, y + g, z + k - 0.04))
    box("koeder", KOEDER, (-k - 0.04, y - k - 0.04, z - g), (k + 0.04, y + k + 0.04, z + g))
    box("schimmer", KOEDER, (-2.75, y - 0.05, z - 2.75), (2.75, y + 0.05, z + 2.75))
    box("schimmer_q", KOEDER, (-0.05, y - 2.75, z - 2.75), (0.05, y + 2.75, z + 2.75))

    # Rückenkamm auf einem festen Grat: ein Segel oben, eins auf der hinteren Schräge
    box("kamm", FLOSSE, (-0.15, -2.6, 12.2), (0.15, 2.9, 15.7))
    box("grat", HAUT, (-0.48, -1.9, 12.0), (0.48, 2.9, 12.7))
    box("nackengrat", HAUT, (-0.45, 6.4, -K - 0.3), (0.45, 7.1, K + 0.2), laengs)
    q = h.pivot(c, (0, 0, Z), (-45, 0, 0), name="kamm")
    box("kamm", FLOSSE, (-0.16, -2.6, R), (0.16, 2.9, R + 3.5), q)
    # Flossen liegen als Platten im Drehpunkt (Ansatz bei x 0) und stehen erst durch die Drehung: oben und unten passt
    # dasselbe Bild. Der gegabelte Schwanz steht als V, damit er aus jeder Richtung Fläche zeigt.
    for s in (1, -1):
        p = h.pivot(c, (s * 6.2, 1.5, 3.4), (90, -10, 90 - s * 58), name="flosse")
        box("flosse", FLOSSE, (0, -2.4, -0.12), (4.4, 2.4, 0.12), p)
        p = h.pivot(c, (s * 0.3, 7.0, 5.9), (90, -8, 90 - s * 46), name="schwanz")
        box("schwanz", FLOSSE, (0, -3.6, -0.12), (5.9, 3.6, 0.12), p)
    box("schwanzstiel", HAUT, (-1.0, 6.0, 4.8), (1.0, 7.9, 6.9))
