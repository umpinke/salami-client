"""Löwentanz: Kopf eines südchinesischen Tanzlöwen als Kapuze, das Gesicht schaut aus dem offenen Maul."""

import math

RED, FUR = "#d42a2c", "#fff3dc"
GOLD, TEAL, PINK = "#f6b32e", "#17a398", "#f0628a"
WHITE, BLACK, MIRROR = "#ffffff", "#1c1822", "#bfeaf5"
C = math.sqrt(0.5)


def build(h):
    hat = h.hat("lion_dance", {"en_us": "Lion dance", "de_de": "Löwentanz"}, anchor="head")

    def box(name, color, low, high, parent=None):
        h.box(hat, color, low, high, name=name, parent=parent)

    def flip(low, high):
        return (-high[0], low[1], low[2]), (-low[0], high[1], high[2])

    def both(name, color, low, high, parents=None):
        """Würfel links (+x) und gespiegelt rechts."""
        box(name + "_l", color, low, high, parents and parents[0])
        box(name + "_r", color, *flip(low, high), parents and parents[1])

    def pivots(name, at, rot):
        """Drehpunkt links und sein Spiegelbild rechts."""
        return (h.pivot(hat, at, rot, name=name + "_l"),
                h.pivot(hat, (-at[0], at[1], at[2]), (rot[0], -rot[1], -rot[2]), name=name + "_r"))

    # Kapuze
    box("haube_oben", RED, (-4.9, -4.7, 8.05), (4.9, 3.8, 10.6))
    box("haube_kuppe", RED, (-4.0, -4.3, 10.4), (4.0, 3.9, 12.3))
    both("haube_seite", RED, (4.05, -4.4, 0.1), (5.3, 4.0, 8.8))

    # Strahlenmähne: je Schicht drei Quadrate um die Blickachse verdreht, hinter dem Körper statt in den Schultern
    a, b = 6.3, 4.9
    box("maehne_vorn", FUR, (-a, 2.35, 5.4 - a), (a, 4.3, 5.4 + a))
    box("maehne_hinten", GOLD, (-b, 4.2, 5.4 - b), (b, 5.7, 5.4 + b))
    for i, angle in enumerate((30, 60), 1):
        ring = h.pivot(hat, (0, 0, 5.4), (0, angle, 0), name=f"maehne_{angle}")
        box("maehne_vorn", FUR, (-a, 2.35 + i * 0.12, -a), (a, 4.3 + i * 0.12, a), ring)
    ring = h.pivot(hat, (0, 0, 5.4), (0, 45, 0), name="maehne_45")
    box("maehne_hinten", GOLD, (-b, 4.1, -b), (b, 5.85, b), ring)
    box("ruecken", RED, (-4.3, 5.6, 1.1), (4.3, 6.5, 9.7))

    # Stirn, Oberlippe, Maul
    box("stirn", RED, (-4.4, -6.2, 9.4), (4.4, -4.1, 13.0))
    box("oberlippe", RED, (-5.5, -7.7, 8.1), (5.5, -4.6, 9.7))
    box("lippenfell", FUR, (-5.8, -8.2, 7.75), (5.8, -7.5, 8.9))
    both("maulfell", FUR, (4.35, -5.8, -0.5), (6.0, -4.2, 8.35))
    box("unterkiefer", RED, (-4.8, -7.2, -1.05), (4.8, -4.15, 0.3))

    # Zottel: Rauten in einem gemeinsamen, um 45° gedrehten Drehpunkt (ein Teil)
    across = h.pivot(hat, (0, 0, 0), (0, 45, 0), name="zottel")

    def tuft(name, y0, y1, x, z, size):
        a, b, s = (x - z) * C, (x + z) * C, size / 2
        box(name, FUR, (a - s, y0, b - s), (a + s, y1, b + s), across)

    for i, (z, size) in enumerate(((0.9, 1.9), (3.4, 2.1), (6.0, 1.9))):
        for side, x in (("_l", 5.95), ("_r", -5.95)):
            tuft("zottel_wange" + side, -5.55 + i * 0.1, -4.45 + i * 0.1, x, z, size)
    tuft("bart", -7.0, -5.8, 0, -2.0, 3.0)
    tuft("bart_seite_l", -6.85, -5.9, 2.9, -1.5, 2.2)
    tuft("bart_seite_r", -6.85, -5.9, -2.9, -1.5, 2.2)

    # Nase
    box("nase", TEAL, (-1.15, -8.9, 9.5), (1.15, -6.0, 11.5))
    box("nase_breit", TEAL, (-1.55, -8.65, 9.75), (1.55, -6.1, 11.1))
    both("nasenfluegel", GOLD, (1.3, -8.3, 9.55), (2.4, -6.6, 10.5))

    # Augen
    both("augenring", GOLD, (1.75, -6.9, 10.15), (5.35, -5.0, 13.35))
    both("augapfel", WHITE, (2.0, -7.7, 10.75), (5.1, -6.0, 12.75))
    both("augapfel_hoch", WHITE, (2.55, -7.6, 10.3), (4.55, -6.1, 13.15))
    both("pupille", BLACK, (2.7, -8.0, 10.95), (4.3, -7.5, 12.6))
    both("lid", TEAL, (1.6, -8.1, 13.3), (5.5, -5.4, 14.0))
    lashes = pivots("wimpern", (3.55, -7.9, 13.7), (-42, 0, 0))
    for name, x in (("innen", -1.35), ("mitte", 0.0), ("aussen", 1.35)):
        both("wimper_" + name, BLACK, (x - 0.28, -1.9, -0.16), (x + 0.28, 0.2, 0.15), lashes)

    # Brauen
    brows = pivots("braue", (3.4, -5.7, 14.6), (0, -9, 0))
    both("braue", FUR, (-1.9, -1.3, -0.7), (2.6, 1.2, 0.8), brows)
    both("braue_buschel", FUR, (-0.9, -0.95, 0.6), (1.9, 0.9, 1.6), brows)

    # Spiegel und Horn
    box("spiegel_rahmen", GOLD, (-1.2, -6.6, 11.9), (1.2, -5.9, 14.3))
    box("spiegel", MIRROR, (-0.8, -6.75, 12.3), (0.8, -6.4, 13.9))
    horn = h.pivot(hat, (0, -3.2, 12.2), (-14, 0, 0), name="horn")
    box("horn_sockel", FUR, (-1.8, -4.4, 12.1), (1.8, -1.0, 13.7))
    box("horn_mitte", TEAL, (-1.35, -1.3, 1.0), (1.35, 1.3, 4.0), horn)
    box("horn_spitze", GOLD, (-0.85, -0.3, 3.8), (0.85, 1.4, 6.2), horn)

    # Ohren
    ears = pivots("ohr", (4.8, -1.2, 10.0), (0, 14, 12))
    both("ohr", FUR, (-0.2, -0.7, -1.9), (4.0, 0.7, 1.9), ears)
    both("ohr_spitze", FUR, (3.8, -0.5, -1.2), (5.4, 0.5, 1.2), ears)

    # Pompons
    both("pompon_wange", PINK, (5.6, -6.6, 6.9), (7.2, -5.0, 8.5))
    both("pompon_wange_quer", PINK, (5.35, -6.35, 7.15), (7.45, -5.25, 8.25))
    both("pompon_scheitel", PINK, (2.0, -1.3, 12.1), (4.2, 0.9, 14.2))
