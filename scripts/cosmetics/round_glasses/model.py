"""Runde Metallbrille: feine achteckige Fassungen, klare Gläser (nur zwei Lichtstreifen), Nasenpads, dunkle Bügelenden."""
import math

GOLD, PAD, TIP = "#d3a95f", "#e9dccb", "#2a2420"
X, Z, R = 2.16, 3.45, 1.62  # Mitte eines Glases, Halbmesser bis zur Mitte des Drahts
D = 0.15  # halbe Drahtstärke


def build(h):
    c = h.hat("round_glasses", {"en_us": "Round glasses", "de_de": "Runde Brille"}, anchor="head")

    def box(name, color, low, high, parent=None):
        h.box(c, color, low, high, parent=parent, name=name)

    w = R * math.tan(math.radians(22.5)) + 0.05
    for s in (-1, 1):
        lens = h.pivot(c, (s * X, -4.86, Z), name="glas_punkt")
        turned = h.pivot(c, (0, 0, 0), (0, 45, 0), lens, name="glas_schraeg")
        for parent, d in ((lens, D), (turned, D - 0.02)):
            for t in (-1, 1):
                box("draht", GOLD, (-w, -d, t * R - d), (w, d, t * R + d), parent)
                box("draht_hoch", GOLD, (t * R - d, -d, -w), (t * R + d, d, w), parent)
        box("glas", "#ffffff", (-1.5, -0.04, -1.5), (1.5, 0.04, 1.5), lens)

        def side(name, color, x0, x1, low, high, parent=None):
            a, b = sorted((s * x0, s * x1))
            box(name, color, (a, *low), (b, *high), parent)

        side("backe", GOLD, X + R, 4.86, (-4.98, 3.82), (-4.72, 4.1))
        side("scharnier", GOLD, 4.58, 4.92, (-4.95, 3.76), (-4.3, 4.16))
        side("buegel", GOLD, 4.64, 4.84, (-4.4, 3.86), (0.6, 4.06))
        side("buegel_ende", TIP, 4.6, 4.88, (0.4, 3.8), (2.2, 4.12))
        ear = h.pivot(c, (0, 2.0, 3.96), (-42, 0, 0), name="ohr")
        side("buegel_ende", TIP, 4.61, 4.87, (-0.1, -0.16), (1.9, 0.16), ear)
        side("nasenpad", PAD, 0.5, 0.72, (-4.72, 2.75), (-4.3, 3.3))
    # Steg: flacher Bogen über der Nase
    box("steg", GOLD, (-0.36, -5.0, 3.98), (0.36, -4.76, 4.2))
    for s in (-1, 1):
        leg = h.pivot(c, (s * 0.3, -4.88, 4.09), (0, s * 38, 0), name="steg_schraeg")
        a, b = sorted((0, s * 0.62))
        box("steg_schraeg", GOLD, (a, -0.11, -0.1), (b, 0.11, 0.1), leg)
