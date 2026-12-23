"""Zuckerstange als Schwert: hängt links (+x) an zwei Riemen unter dem Gürtel, der Haken ist vorn der Griff, die Spitze
zeigt nach hinten unten. Der Querschnitt sind zwei gekreuzte Würfel (gebrochene Kanten), die Streifen laufen als Wendel
durch Stange und Haken; berechnet werden sie in texture.py aus denselben Maßen.
"""
import math

TANNE, GOLD, ROT, WEISS = "#1f4d38", "#d9ae4a", "#c3202e", "#f7efe2"

X = 5.45                 # Mittelebene der Stange: neben Bein und Hand
MITTE = (0.0, -14.6)     # y, z: hier läuft die Achse unter der Hand durch
NEIGUNG = -27            # Grad, vorn höher
HANG = (4.6, 0.0, -10.6)
ZELLE = 0.38             # Bildpunkt; der Querschnitt ist 5 x 3 und 3 x 5 Bildpunkte groß
BREIT, SCHMAL = 2.5 * ZELLE, 1.5 * ZELLE
HALB = 5 * ZELLE         # Breite eines Streifens längs der Stange
VORN, HINTEN = -2.25, 4.75  # Stange in Streifenbreiten: 7, also vorn und hinten gleich (siehe texture.py)
BOGEN, KNICK = 5, 40     # Stücke des Hakens und Grad je Stück


def build(h):
    c = h.hat("candy_cane", {"en_us": "Candy cane", "de_de": "Zuckerstange"}, anchor="belt")

    # ---- Gürtel mit Schnalle (schwingt nicht)
    h.box(c, TANNE, (-4.36, -2.36, -11.95), (4.36, 2.36, -9.75), name="guertel")
    for x0, x1, z0, z1 in ((-1.55, -1.05, -12.3, -9.4), (1.05, 1.55, -12.3, -9.4)):
        h.box(c, GOLD, (x0, -2.85, z0), (x1, -2.25, z1), name="schnalle_seite")
    for z0, z1 in ((-12.3, -11.83), (-9.87, -9.4)):
        h.box(c, GOLD, (-1.06, -2.8, z0), (1.06, -2.25, z1), name="schnalle_quer")

    # ---- Stange samt Riemen
    stange = h.pivot(c, HANG, name="stange")
    stange["swing"] = [6, 0, 3]
    a = math.radians(NEIGUNG)

    def auf_achse(t):
        return MITTE[0] + t * math.cos(a), MITTE[1] + t * math.sin(a)

    def abschnitt(y, z, winkel):
        return h.pivot(c, (X - HANG[0], y - HANG[1], z - HANG[2]), (winkel, 0, 0), stange, name="abschnitt")

    def kreuz(name, color, t0, t1, parent, dicker=0.0):
        b, s = BREIT + dicker, SCHMAL + dicker
        h.box(c, color, (-b, t0, -s), (b, t1, s), parent, name=name + "_a")
        # sichtbare Stirnflächen (Ringe, Enden) nicht in einer Ebene, sonst flimmern sie
        k = 0 if name in ("schaft", "haken_rot", "haken_weiss") else 0.06
        h.box(c, color, (-s, t0 + k, -b), (s, t1 - k, b), parent, name=name + "_b")

    p = abschnitt(*MITTE, NEIGUNG)
    kreuz("schaft", ROT, VORN * HALB, HINTEN * HALB, p)
    kreuz("ende", WEISS, HINTEN * HALB, HINTEN * HALB + 0.3, p, -0.16)
    # Goldringe, an denen die Riemen enden
    for y in (-2.62, 2.62):
        t = y / math.cos(a)
        kreuz("ring", GOLD, t - 0.34, t + 0.34, p, 0.13)
        z = auf_achse(t)[1]
        oben, unten = (4.55, -10.7), (X, z + 0.6)
        dx, dz = unten[0] - oben[0], oben[1] - unten[1]
        r = h.pivot(c, (oben[0] - HANG[0], y - HANG[1], oben[1] - HANG[2]), (0, -math.degrees(math.atan2(dx, dz)), 0), stange, name="riemen_punkt")
        h.box(c, TANNE, (-0.13, -0.28, -math.hypot(dx, dz)), (0.13, 0.28, 0.3), r, name="riemen")
        s = 1 if y > 0 else -1
        h.box(c, GOLD, (4.2, min(s * 2.2, s * 2.98), -11.15), (4.78, max(s * 2.2, s * 2.98), -10.3), name="riemen_niete")

    # Haken: Stück für Stück nach vorn unten gebogen, gemessen an den Mitten der Stücke
    y, z = auf_achse(VORN * HALB)
    winkel = NEIGUNG
    for i in range(BOGEN):
        winkel += KNICK if i else KNICK / 2
        w = math.radians(winkel)
        my, mz = y - math.cos(w) * HALB / 2, z - math.sin(w) * HALB / 2
        q = abschnitt(my, mz, winkel)
        rot = i % 2 == 0
        name = "haken_rot" if rot else "haken_weiss"
        # Überstand schließt den Knick außen; jedes zweite Stück (auch das erste an der Stange) ist einen Hauch schmaler (sonst flimmern die Flanken)
        kreuz(name, ROT if rot else WEISS, -3.5 * ZELLE, 3.5 * ZELLE, q, -0.06 if rot else 0)
        y, z = y - math.cos(w) * HALB, z - math.sin(w) * HALB
    kreuz("ende", WEISS, -3.5 * ZELLE - 0.25, -3.5 * ZELLE, q, -0.2)
