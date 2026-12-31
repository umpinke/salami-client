"""
Steinofen-Rucksack: Ziegelkuppel mit offenem Torbogen nach hinten. Das Feuerloch ist wirklich hohl: Seitenwände, dunkle Rückwand mit
den hintersten Flammen, davor zwei Flammenebenen (nach innen gelehnt, dann fängt ihre Fläche mehr Licht) und die Pizza auf dem Stein.
Jede Lage der Kuppel = Block am Rücken + Mittelblock + zwei 45°-Schrägen (Achteck von oben gesehen); die Maße folgen einer Kugel.
Der Bogen besteht aus fünf Keilsteinen alle 30 Grad; zwei Drehpunkte reichen, weil sich 90° auseinander liegende Steine einen teilen.
"""
import math

ZIEGEL, STEIN, FEUER = "#a05238", "#8a3b2c", "#ff983c"  # Ziegelfarbe = Trittkante der Lagen, die Wände tragen Textur
KANTE = "#d0602f"                # Innenkante der Keilsteine, vom Feuer angestrahlt
HOLZ, WURST, KNOB, ROT, EISEN, RAUCH, TEIG = "#b9743e", "#a02a34", "#f3e4d0", "#c8303a", "#3a1c26", "#e0a894", "#c98a4c"
VORN = 3.2                       # Rückwand: Platz für ein Cape davor
BODEN, LOCH, LOCH_OBEN = -10.4, 3.0, -4.4
#        unten, oben, halbe Breite, hinten, Schräge
LAGEN = ((BODEN, -4.4, 6.0, 9.2, 2.6), (-4.4, -2.9, 5.65, 8.9, 2.5), (-2.9, -1.75, 4.95, 8.25, 2.3), (-1.75, -1.0, 4.0, 7.4, 2.0))


def build(h):
    c = h.hat("pizza_oven_pack", {"en_us": "Pizza Oven Pack", "de_de": "Steinofen-Rucksack"}, anchor="belt", slot="back", glow=True, reward="salami_pizza_oven_pack")
    ecke = {s: h.pivot(c, (0, VORN, 0), (0, 0, -45 * s), name="schraege") for s in (1, -1)}
    w2 = math.sqrt(0.5)
    for i, (u, o, w, y, k) in enumerate(LAGEN):
        wb, ys = w - k, y - k
        if o <= LOCH_OBEN:
            for s in (1, -1):
                a, b = sorted((s * LOCH, s * w))
                h.box(c, ZIEGEL, (a, VORN, u), (b, ys, o), name="wand_l" if s > 0 else "wand_r")
        else:
            h.box(c, ZIEGEL, (-w, VORN, u), (w, ys, o), name="seite")
            h.box(c, ZIEGEL, (-wb, ys, u), (wb, y, o), name="mitte")
        weit, halb = (w + ys - VORN) * w2, k * w2
        mitte = ((w + wb) / 2 - (y + ys) / 2 + VORN) * w2
        for s in (1, -1):
            h.box(c, ZIEGEL, (s * mitte - halb, weit - 0.95, u), (s * mitte + halb, weit, o - 0.04), ecke[s], name="schraeg")

    h.box(c, STEIN, (-2.7, VORN, -1.0), (2.7, 6.3, -0.5), name="kranz")

    # Feuerloch
    h.box(c, FEUER, (-LOCH, VORN + 0.02, BODEN), (LOCH, 3.6, LOCH_OBEN), name="flamme_a")
    for s in (1, -1):
        a, b = sorted((s * LOCH, s * 4.45))
        h.box(c, STEIN, (a, 8.0, BODEN - 0.05), (b, 9.9, -6.6), name="pfeiler")
    p = h.pivot(c, (0, 6.7, BODEN), (20, 0, 0), name="flammen")
    h.box(c, FEUER, (-2.75, -1.1, 0), (2.75, -1.0, 6), p, name="flamme_b")
    h.box(c, FEUER, (-2.5, 0, 0), (2.5, 0.1, 6), p, name="flamme_c")
    # Bogen: hinter den Keilsteinen liegt Glut, sie leuchtet durch die Fugen
    zm = -7.1
    h.box(c, FEUER, (-2.25, 9.5, zm + 3.0), (2.25, 9.65, zm + 3.9), name="glut")
    for s in (1, -1):
        for x0, x1, u, o in ((2.4, 3.45, 1.75, 2.85), (2.95, 4.2, 0.3, 1.45)):
            a, b = sorted((s * x0, s * x1))
            h.box(c, FEUER, (a, 9.5, zm + u), (b, 9.65, zm + o), name="glut")
    dreh = {30: h.pivot(c, (0, 0, zm), (0, 30, 0), name="bogen"), 60: h.pivot(c, (0, 0, zm), (0, 60, 0), name="bogen")}
    ri, ra, t = 2.95, 4.5, 0.93
    h.box(c, STEIN, (-0.9, 8.6, zm + ri), (0.9, 10.2, zm + ra + 0.35), name="keil")
    for g, p in dreh.items():
        y = 9.95 if g == 30 else 10.03
        h.box(c, KANTE, (-t, 8.6, ri), (t, y, ra), p, name="keil_schraeg")
        h.box(c, KANTE, (-ra, 8.6, -t), (-ri, y, t), p, name="keil_schraeg")
    # Bodenplatte, Füße, Scheite
    h.box(c, STEIN, (-6.3, VORN - 0.05, -11.6), (6.3, 10.2, BODEN), name="platte")
    for s in (1, -1):
        a, b = sorted((s * 4.3, s * 5.9))
        h.box(c, STEIN, (a, 7.4, -13.7), (b, 9.5, -11.6), name="fuss")
    for x, r, y in ((-2.75, 8, 9.7), (0, -14, 10.1), (2.75, 20, 9.5)):
        p = h.pivot(c, (x, 0, -12.7), (0, r, 0), name="scheit")
        h.box(c, HOLZ, (-1.05, 5.2, -1.05), (1.05, y, 1.05), p, name="scheit")
    # Pizza
    p = h.pivot(c, (0, 8.0, -9.1), (-28, 0, 0), name="pizza")
    h.box(c, TEIG, (-2.5, -2.5, 0), (2.5, 2.5, 0.1), p, name="pizza")
    # Schornstein links in der Schulter der Kuppel, der Rauch zieht am Kopf vorbei nach außen
    h.box(c, STEIN, (1.9, 6.2, -2.95), (3.9, 8.2, 0.6), name="schlot")
    h.box(c, STEIN, (1.6, 6.0, 0.6), (4.2, 8.4, 1.2), name="kranz")
    p = h.pivot(c, (2.9, 7.2, 1.15), (0, 22, 28), name="rauch")
    h.box(c, RAUCH, (-3.1, -0.05, 0), (2.5, 0.05, 7.47), p, name="rauch")
    # Pizzaschieber über der rechten Schulter
    p = h.pivot(c, (-3.4, 4.7, -3), (0, -28, 0), name="schieber")
    h.box(c, HOLZ, (-0.45, -0.45, 0), (0.45, 0.45, 10), p, name="stiel")
    h.box(c, HOLZ, (-2.5, -0.15, 9), (2.5, 0.15, 15), p, name="blatt")
    # Gurte bis zum Bauchgurt, Rückenpolster zwischen Körper und Ofen
    for s in (1, -1):
        a, b = sorted((s * 2.0, s * 3.3))
        h.box(c, ROT, (a, -2.65, -9.6), (b, -2.3, 0.1), name="gurt")
        h.box(c, ROT, (a, -2.65, 0.05), (b, 3.3, 0.37), name="gurt")
    h.box(c, ROT, (-4.1, -2.75, -10.6), (4.1, -2.3, -9.4), name="gurt")
    h.box(c, HOLZ, (-0.9, -2.95, -10.8), (0.9, -2.6, -9.2), name="schnalle")
    for u, o in ((-3.0, -1.2), (-10.2, -8.6)):
        h.box(c, ZIEGEL, (-3.4, 2.05, u), (3.4, VORN, o), name="seite")
    # Baumelndes
    p = h.pivot(c, (6.1, 9.0, -3.6), (0, 0, 20), name="wurst")
    p["swing"] = [9, 0, 3]
    h.box(c, WURST, (-0.85, -0.85, -5.2), (0.85, 0.85, -1.2), p, name="wurst")
    h.box(c, WURST, (-0.5, -0.5, -5.7), (0.5, 0.5, -0.2), p, name="zipfel")
    p = h.pivot(c, (7.4, 5.5, -3.4), (0, 0, -10), name="knob")
    p["swing"] = [6, 0, 4]
    for x, y, z in ((0.35, 0.3, -1.6), (-0.4, 0.1, -2.8), (0.4, 0.3, -4.0), (-0.1, 0.1, -5.2)):
        h.box(c, KNOB, (x - 0.75, y - 0.75, z - 0.6), (x + 0.75, y + 0.75, z + 0.6), p, name="knolle")
    h.box(c, KNOB, (-0.3, -0.3, -1.2), (0.3, 0.3, 0.6), p, name="zopf")
    p = h.pivot(c, (-7.7, 5.0, -3.6), (0, 0, 12), name="handschuh")
    p["swing"] = [6, 0, 4]
    h.box(c, KNOB, (-1.25, -0.6, -1.6), (1.25, 0.6, -0.5), p, name="stulpe")
    h.box(c, ROT, (-1.1, -0.45, -4.6), (1.1, 0.45, -1.5), p, name="handschuh")
    h.box(c, ROT, (-1.9, -0.4, -3.3), (-1.0, 0.4, -1.9), p, name="handschuh")
    p = h.pivot(c, (-4.5, 9.6, -7), (0, 0, 45), name="tuer")
    p["swing"] = [0, 0, 5]
    h.box(c, EISEN, (-3.6, 0, -2.88), (0, 0.3, 2.88), p, name="tuer")
