"""Pizzadrachen-Flügel: Arm und drei Finger aus Pizzakruste, dazwischen Flughaut aus geschmolzenem Käse mit Salami.

Alle Punkte (außen, hoch) liegen in der ausgebreiteten Flügelebene ab der Schulter; dieselben Punkte stehen in texture.py.
Der Flügel knickt am dritten Finger: Innen- und Außenteil haben je einen schwingenden Drehpunkt an derselben Stelle.
Die Flughaut ist je Teil EIN Blatt (nur die Rückseite ist bemalt, das Spiel zeigt sie von vorn und hinten); der Flügel
neigt sich oben nach vorn, damit diese Seite Licht von oben bekommt.
"""
import math

KRUSTE, KRALLE, KAESE, SALAMI, BASILIKUM = "#b8743a", "#4a2415", "#f7a93c", "#a3262f", "#4f9a44"
ROOT = (1.5, 3.5, -4.4)
INNEN, AUSSEN, KNICK, NEIGUNG = 32, 12, 9.4, 15  # Grad nach hinten je Teil, Abstand der Knicklinie von der Schulter, Grad nach vorn
SCHWUNG = (4, 7)  # Grad: vor und zurück, auf und ab
T = 0.85  # Bildpunkt

ELLE, HAND = (5.5, 3.6), (8.8, 10.6)
ARM = ((-0.7, -0.9), ELLE, HAND)
F1 = (HAND, (14.4, 15.8), (22.2, 16.7))
F2 = (HAND, (16.2, 5.4), (22.8, -3.4))
F3 = (HAND, (10.4, -12.6))
SALAMI_INNEN = ((2.7, -3.2, 1.5), (6.9, -1.9, 1.9))
SALAMI_AUSSEN = ((14.0, 2.4, 1.9), (13.9, 11.1, 1.85))
BLATT_INNEN, BLATT_AUSSEN = (5.0, 0.9, 1.4), (12.9, -2.9, 1.6)


def lage(grad):
    """Drehung (x, y) eines Teils, das ``grad`` nach hinten zeigt: nach vorn geneigt, von hinten gesehen bleibt es lotrecht."""
    n, k = math.radians(NEIGUNG), math.radians(grad)
    return math.asin(math.sin(n) * math.cos(k)), math.atan2(-math.sin(n) * math.sin(k), math.cos(n))


def umrechnen(x, y, z):
    """Koordinaten des Innenteils → Koordinaten des Außenteils (beide drehen sich um dieselbe Schulter)."""
    (ki, ri), (ka, ra), k = lage(INNEN), lage(AUSSEN), math.radians(INNEN - AUSSEN)
    y, z = y * math.cos(ki) - z * math.sin(ki), y * math.sin(ki) + z * math.cos(ki)
    x, z = x * math.cos(ri) + z * math.sin(ri), z * math.cos(ri) - x * math.sin(ri)
    x, y = x * math.cos(k) - y * math.sin(k), x * math.sin(k) + y * math.cos(k)
    x, z = x * math.cos(ra) - z * math.sin(ra), z * math.cos(ra) + x * math.sin(ra)
    return x, y * math.cos(ka) + z * math.sin(ka), z * math.cos(ka) - y * math.sin(ka)


def build(h):
    c = h.hat("pizza_wings", {"en_us": "Pizza Dragon Wings", "de_de": "Pizzadrachen-Flügel"}, anchor="wings", glow=True, reward="salami_pizza_wings")
    x, y, z = umrechnen(KNICK, 0, 0)
    aus = (x - KNICK, y, z)  # die Knicklinie beider Blätter liegt genau aufeinander
    # Schwingen in Achsen des Spiels: außen dieselbe Bewegung wie innen und etwas mehr, sonst risse die Hand auf
    x, y, z = umrechnen(0, SCHWUNG[1], -SCHWUNG[0])
    mit = (round(x, 2), round(-z + 1, 2), round(y + 2, 2))
    dreh = {grad: [math.degrees(w) for w in lage(grad)] for grad in (INNEN, AUSSEN)}
    for s, tag in ((1, "l"), (-1, "r")):
        innen = h.pivot(c, (ROOT[0] * s, ROOT[1], ROOT[2]), (dreh[INNEN][0], dreh[INNEN][1] * s, INNEN * s), name=f"innen_{tag}")
        innen["swing"] = [0, SCHWUNG[0] * s, SCHWUNG[1] * s]
        aussen = h.pivot(c, (ROOT[0] * s, ROOT[1], ROOT[2]), (dreh[AUSSEN][0], dreh[AUSSEN][1] * s, AUSSEN * s), name=f"aussen_{tag}")
        aussen["swing"] = [mit[0], mit[1] * s, mit[2] * s]

        def kiste(teil, farbe, x0, x1, z0, z1, tief, name, y=0.0):
            ox, oy, oz = (0, 0, 0) if teil is innen else aus
            a, b = sorted(((x0 + ox) * s, (x1 + ox) * s))
            h.box(c, farbe, (a, oy + y - tief, z0 + oz), (b, oy + y + tief, z1 + oz), teil, name=name)

        def stange(teil, p, q, breit, tief, name, blasen=(), farbe=KRUSTE):
            ox, oy, oz = (0, 0, 0) if teil is innen else aus
            u, v = q[0] - p[0], q[1] - p[1]
            r = h.pivot(c, ((p[0] + ox) * s, oy, p[1] + oz), (0, math.degrees(math.atan2(u, v)) * s, 0), teil, name=name)
            lang = math.hypot(u, v)
            h.box(c, farbe, (-breit, -tief, -0.3), (breit, tief, lang), r, name=f"{name}_{tag}")
            if name == "spitze":  # läuft in eine verkohlte Kralle aus
                h.box(c, farbe, (-breit * 0.55, -tief * 0.6, lang), (breit * 0.55, tief * 0.6, lang + 1.4), r, name=f"{name}_{tag}")
            for wo, quer, gross, hoch, vor in blasen:  # aufgeplatzte Teigblasen, Mitte auf der Stange
                h.box(c, farbe, (quer * s - gross, -tief - vor, wo * lang - hoch), (quer * s + gross, tief + vor, wo * lang + hoch), r, name=f"{name}_{tag}")
            return r

        kiste(innen, KAESE, 0, 13 * T, 10.7 - 27 * T, 10.7, 0.05, f"hautinnen_{tag}")
        kiste(aussen, KAESE, 8.8, 8.8 + 15 * T, 17.2 - 32 * T, 17.2, 0.05, f"hautaussen_{tag}")
        for teil, scheiben in ((innen, SALAMI_INNEN), (aussen, SALAMI_AUSSEN)):
            for x, z, r in scheiben:
                kiste(teil, SALAMI, x - r, x + r, z - r, z + r, 0.2, "salami", 0.22)
        for teil, (x, z, r) in ((innen, BLATT_INNEN), (aussen, BLATT_AUSSEN)):
            kiste(teil, BASILIKUM, x - r, x + r, z - r, z + r, 0.15, f"blatt_{tag}", 0.17)

        # Blasen: Ort auf der Stange, seitlicher Versatz, halbe Breite, halbe Höhe, Überstand
        stange(innen, ARM[0], ARM[1], 1.3, 0.95, "arm", ((0.46, 0.45, 1.3, 1.05, 0.5),))
        stange(innen, ARM[1], ARM[2], 1.3, 0.8, "arm", ((0.08, -0.2, 1.3, 1.3, 0.45), (0.55, 0.45, 1.3, 0.95, 0.4), (0.97, 0, 1.45, 1.3, 0.55)))
        stange(innen, F3[0], F3[1], 0.65, 0.55, "spitze")
        stange(aussen, F1[0], F1[1], 0.8, 0.65, "finger", ((0.98, 0, 1.05, 0.9, 0.35),))
        stange(aussen, F1[1], F1[2], 0.6, 0.48, "spitze")
        stange(aussen, F2[0], F2[1], 0.75, 0.55, "finger", ((0.98, 0.2, 0.9, 0.8, 0.35),))
        stange(aussen, F2[1], F2[2], 0.55, 0.42, "spitze")

        # Kralle am Handgelenk: drei Stücke, nach außen gebogen und immer schlanker
        r = h.pivot(c, (HAND[0] * s, 0, HAND[1]), (0, -14 * s, 0), innen, name="kralle")
        for x0, x1, tief, z0, z1 in ((-1.0, 0.9, 0.7, 0.6, 2.0), (-0.75, 0.85, 0.55, 2.0, 3.2), (-0.4, 0.85, 0.42, 3.2, 4.3), (0.05, 0.95, 0.3, 4.3, 5.2), (0.5, 1.05, 0.2, 5.2, 5.9)):
            h.box(c, KRALLE, (min(x0 * s, x1 * s), -tief, z0), (max(x0 * s, x1 * s), tief, z1), r, name=f"kralle_{tag}")
