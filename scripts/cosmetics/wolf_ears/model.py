"""Wolfsohren: spitz und hoch, graues Fell mit dunklen Spitzen, helle Büschel im Ohr und silberne Klemmringe."""
import math

FELL, INNEN, FLAUM, REIF, SILBER = "#4a4e58", "#75616b", "#b9bdc8", "#26282f", "#c9cfda"
AUSSEN, INNER, SPITZE = 2.15, -2.05, (0.35, 5.7)  # Fußpunkte (x nach außen) und Spitze (x, z)
STUFEN = 5


def build(h):
    c = h.hat("wolf_ears", {"en_us": "Wolf ears", "de_de": "Wolfsohren"}, anchor="head", slot="top")

    # Haarreif, knapp außerhalb der zweiten Skin-Schicht; endet über den Schläfen
    h.box(c, REIF, (-4.45, -0.5, 8.56), (4.45, 0.5, 8.92), name="reif")
    for s in (-1, 1):
        ecke = h.pivot(c, (s * 4.6, 0, 8.58), (0, s * 45, 0), name="reif_ecke")
        h.box(c, REIF, (-0.46, -0.46, -0.28), (0.46, 0.46, 0.2), ecke, name="reif")
        a, b = sorted((s * 4.56, s * 4.9))
        h.box(c, REIF, (a, -0.5, 6.2), (b, 0.5, 8.42), name="reif")

        ear = h.pivot(c, (s * 2.55, 0, 8.7), (3, s * 4, s * 16), name="ohr")

        def box(name, color, x0, x1, low, high, parent=ear):
            a, b = sorted((s * x0, s * x1))
            h.box(c, color, (a, *low), (b, *high), parent, name=name)

        # Rand: zwei schräge Schienen, nach oben in Stufen schmaler; die Stufen der Ohrmuschel verschwinden dahinter
        for foot, inward in ((AUSSEN, -1), (INNER, 1)):
            dx, dz = SPITZE[0] - foot, SPITZE[1]
            length = math.hypot(dx, dz)
            rand = h.pivot(c, (s * foot, 0, 0), (0, s * math.degrees(math.atan2(dx, dz)), 0), ear, name="rand")
            e = 0.02 if inward > 0 else 0
            box("rand", FELL, 0, inward * 0.85, (-0.62 + e, -0.3), (0.62 - e, length * 0.7), rand)
            box("rand_mitte", FELL, 0, inward * 0.52, (-0.52 + e, length * 0.68), (0.52 - e, length * 0.86), rand)
            box("rand_spitze", FELL, 0, inward * 0.26, (-0.38 + e, length * 0.84), (0.38 - e, length * 0.98), rand)
            if foot == AUSSEN:
                for z in (1.5, 2.15) if s > 0 else (1.9,):
                    box("ring", SILBER, 0.13, -1.0, (-0.76, z), (0.76, z + 0.34), rand)
        for i in range(STUFEN):
            z0, z1 = SPITZE[1] * 0.9 * i / STUFEN, SPITZE[1] * 0.9 * (i + 1) / STUFEN
            t = z0 / SPITZE[1]
            x0, x1 = AUSSEN + (SPITZE[0] - AUSSEN) * t - 0.45, INNER + (SPITZE[0] - INNER) * t + 0.45
            if x0 - x1 > 0.1:
                box("muschel", INNEN, x1, x0, (-0.16, z0 - (0.3 if i == 0 else 0)), (0.5, z1))
        # Büschel im Ohr, am inneren Rand am höchsten
        for x, lean, high in ((-1.0, 17, 3.3), (-0.35, 8, 2.6), (0.55, -10, 2.2)):
            tuft = h.pivot(c, (s * x, 0, -0.2), (6, s * lean, 0), ear, name="flaum")
            box("flaum", FLAUM, -0.24, 0.24, (-0.46, 0), (-0.12, high * 0.72), tuft)
            box("flaum", FLAUM, -0.11, 0.11, (-0.42, high * 0.7), (-0.14, high), tuft)
