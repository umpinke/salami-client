"""Schmale moderne Sonnenbrille: durchgehende Oberkante, randlose dunkle Gläser, flache Bügel bis hinter die Ohren."""
FRAME, LENS, METAL = "#1a1c22", "#232c3f", "#c9ced8"
# Gläser in drei Stufen, damit die untere Kante rund wirkt: x innen, x außen, z unten, z oben
LENS_STEPS = [("glas_a", 0.5, 4.5, 3.25, 4.5), ("glas_b", 0.75, 4.25, 2.85, 3.25), ("glas_c", 1.25, 3.75, 2.65, 2.85)]


def build(h):
    c = h.hat("shades", {"en_us": "Sunglasses", "de_de": "Sonnenbrille"}, anchor="head")

    def box(name, color, low, high, parent=None):
        h.box(c, color, low, high, parent=parent, name=name)

    box("oberkante", FRAME, (-4.62, -5.06, 4.4), (4.62, -4.62, 4.75))
    box("steg", FRAME, (-0.65, -5.0, 3.95), (0.65, -4.66, 4.45))
    for s in (-1, 1):
        side = "l" if s > 0 else "r"
        for name, x0, x1, z0, z1 in LENS_STEPS:
            a, b = sorted((s * x0, s * x1))
            box(f"{name}_{side}", LENS, (a, -4.95, z0), (b, -4.68, z1))

        def temple(name, color, x0, x1, low, high, parent=None):
            a, b = sorted((s * x0, s * x1))
            box(name, color, (a, *low), (b, *high), parent)

        temple("scharnier", FRAME, 4.56, 5.0, (-5.0, 3.95), (-4.2, 4.7))
        temple("akzent", METAL, 4.8, 5.06, (-4.1, 4.2), (-3.2, 4.45))
        temple("buegel", FRAME, 4.6, 4.92, (-4.3, 4.05), (1.6, 4.6))
        ear = h.pivot(c, (0, 1.4, 4.33), (-38, 0, 0), name="ohr")
        temple("buegel_ende", FRAME, 4.66, 4.86, (-0.1, -0.24), (2.5, 0.24), ear)
