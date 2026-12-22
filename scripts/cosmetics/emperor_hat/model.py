"""Kaiserkrone (Mianguan): schwarze Kappe mit Haarnadel, darauf das lange Brett mit Perlenschnüren vorn und hinten."""

import math

BLACK, BLACK_SOFT = "#2b2633", "#383242"
GOLD, GOLD_DARK = "#dba93c", "#b98228"
RED, JADE, PEARL = "#b8242f", "#4fb58a", "#efe6d2"

TILT = 7.0  # Grad, das Brett neigt sich nach vorn
BOARD = (0.0, -0.3, 13.0)  # Mitte des Bretts


def build(h):
    hat = h.hat("emperor_hat", {"en_us": "Emperor crown", "de_de": "Kaiserkrone"}, anchor="head")

    def box(name, color, low, high, parent=None):
        h.box(hat, color, low, high, parent=parent, name=name)

    def both(name, color, low, high):
        """Würfel links (+x) und gespiegelt rechts, Namen _l/_r."""
        box(name + "_l", color, low, high)
        box(name + "_r", color, (-high[0], low[1], low[2]), (-low[0], high[1], high[2]))

    # Kappe: goldener Reif, darüber zwei Stufen, hinten etwas höher
    box("reif", GOLD, (-4.95, -4.95, 5.9), (4.95, 4.95, 7.1))
    box("kappe", BLACK, (-4.7, -4.7, 7.0), (4.7, 4.7, 10.1))
    box("kappe_oben", BLACK_SOFT, (-4.05, -3.9, 10.0), (4.05, 4.2, 11.5))
    box("stuetze", GOLD_DARK, (-2.4, -2.6, 11.4), (2.4, 2.8, 12.9))

    # Stirnschmuck
    box("stirnplatte", GOLD, (-1.35, -5.25, 6.5), (1.35, -4.6, 9.3))
    box("stirnjuwel", RED, (-0.65, -5.5, 7.2), (0.65, -5.15, 8.6))

    # Brett: schwarze Fläche in goldenem Rahmen, Unterseite rot
    board = h.pivot(hat, BOARD, (TILT, 0, 0), name="brett_neigung")
    box("brett", BLACK, (-4.3, -7.8, -0.25), (4.3, 7.8, 0.3), board)
    box("brett_unten", RED, (-3.9, -7.4, -0.45), (3.9, 7.4, -0.2), board)
    box("rahmen_vorn", GOLD, (-4.75, -8.25, -0.45), (4.75, -7.55, 0.45), board)
    box("rahmen_hinten", GOLD, (-4.75, 7.55, -0.45), (4.75, 8.25, 0.45), board)
    for side, tag in ((1, "_l"), (-1, "_r")):
        x = sorted((side * 4.1, side * 4.65))
        box("rahmen_seite" + tag, GOLD, (x[0], -7.6, -0.38), (x[1], 7.6, 0.38), board)

        for y in (-7.9, 7.9):
            low, high = sorted((side * 4.0, side * 5.0))
            box("brettecke", GOLD_DARK, (low, y - 0.5, -0.6), (high, y + 0.5, 0.6), board)

    # Perlenschnüre hängen senkrecht, auch wenn das Brett geneigt ist
    c, s = math.cos(math.radians(TILT)), math.sin(math.radians(TILT))
    for tag, edge, color, ends in (
        ("vorn", -7.9, JADE, (4.7, 5.1, 5.4, 5.5)),
        ("hinten", 7.9, JADE, (1.5, 1.1, 0.8, 0.7)),
    ):
        y, top = BOARD[1] + edge * c, BOARD[2] + edge * s
        for i in range(-3, 4):
            x, low = i * 1.3, ends[3 - abs(i)]
            box("perlenschnur_" + tag, PEARL, (x - 0.25, y - 0.25, low + 0.6), (x + 0.25, y + 0.25, top))
            box("endperle_" + tag, color, (x - 0.4, y - 0.4, low), (x + 0.4, y + 0.4, low + 0.8))

    # Haarnadel quer durch die Kappe, mit Rosetten an der Kappe und Knauf an den Enden
    box("haarnadel", GOLD, (-6.9, -0.05, 8.35), (6.9, 0.65, 9.05))
    both("rosette", GOLD_DARK, (4.6, -0.8, 7.6), (5.1, 1.4, 9.8))
    both("nadelknauf", GOLD, (6.6, -0.35, 8.05), (7.5, 0.95, 9.35))

    # Rote Kordeln an den Schläfen mit Jadeperle und Quaste
    both("kordel", RED, (5.8, 0.05, 2.6), (6.3, 0.55, 8.5))
    both("jadeperle", JADE, (5.5, -0.25, 5.0), (6.6, 0.85, 6.1))
    both("quastenkopf", GOLD, (5.65, -0.1, 2.5), (6.45, 0.7, 3.1))
    both("quaste", RED, (5.55, -0.2, 0.7), (6.55, 0.8, 2.6))
