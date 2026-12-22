"""Dino-Kapuze: T-Rex-Kopf eines Kuschel-Overalls, das Gesicht schaut aus dem offenen Maul."""

import math

GREEN, LIGHT = "#62b04a", "#76c25a"
SPIKE, GUM, TOOTH = "#f29a3a", "#d9687a", "#fdf8ea"
WHITE, BLACK, NOSTRIL = "#ffffff", "#1d1a24", "#2f5c2a"
C = math.sqrt(0.5)


def build(h):
    hat = h.hat("dino_hood", {"en_us": "Dino hood", "de_de": "Dino-Kapuze"}, anchor="head")

    def box(name, color, low, high):
        h.box(hat, color, low, high, name=name)

    def both(name, color, low, high):
        """Würfel links (+x) und gespiegelt rechts; Namen _l/_r, damit nur die Außenseiten Textur tragen."""
        box(name + "_l", color, low, high)
        box(name + "_r", color, (-high[0], low[1], low[2]), (-low[0], high[1], high[2]))

    # Rauten: ein gemeinsamer, um 45° gedrehter Drehpunkt je Richtung – alle Zacken darin sind zusammen ein Teil.
    along = h.pivot(hat, (0, 0, 0), (45, 0, 0), name="zacken_laengs")
    across = h.pivot(hat, (0, 0, 0), (0, 45, 0), name="zacken_quer")

    def diamond_x(name, color, x0, x1, y, z, size):
        """Raute, die man von der Seite sieht: Mitte (y, z), Kante size, von x0 bis x1."""
        a, b, s = (y + z) * C, (z - y) * C, size / 2
        h.box(hat, color, (x0, a - s, b - s), (x1, a + s, b + s), parent=along, name=name)

    def diamond_y(name, color, y0, y1, x, z, size):
        """Raute, die man von vorn sieht: Mitte (x, z), Kante size, von y0 bis y1."""
        a, b, s = (x - z) * C, (x + z) * C, size / 2
        h.box(hat, color, (a - s, y0, b - s), (a + s, y1, b + s), parent=across, name=name)

    # Kapuze: oben und hinten abgestuft, damit sie weich wirkt
    box("haube_oben", GREEN, (-4.85, -4.65, 8.05), (4.85, 4.95, 9.55))
    box("haube_decke", GREEN, (-4.1, -4.4, 9.3), (4.1, 4.1, 10.35))
    both("haube_seite", GREEN, (4.05, -4.3, 0.1), (5.3, 4.6, 8.75))
    box("haube_hinten", GREEN, (-4.55, 4.05, -0.6), (4.55, 5.35, 8.95))
    both("kiefer_seite", LIGHT, (4.6, -5.05, 0.2), (5.6, 0.4, 1.9))

    # Schnauze: hinten hoch, nach vorn flacher und schmaler
    box("schnauze", GREEN, (-4.2, -7.6, 7.75), (4.2, -4.35, 9.7))
    box("schnauze_spitze", GREEN, (-3.5, -8.5, 7.9), (3.5, -7.4, 9.4))
    box("nasenruecken", GREEN, (-2.6, -6.6, 9.5), (2.6, -4.2, 10.6))
    both("nasenhoecker", LIGHT, (0.7, -8.3, 9.2), (2.5, -6.7, 10.15))
    both("nasenloch", NOSTRIL, (1.15, -8.4, 9.5), (2.05, -8.15, 9.95))
    box("gaumen", GUM, (-3.8, -8.1, 7.4), (3.8, -4.55, 7.85))

    # Maulrand um das Gesicht und Unterkiefer
    both("maulrand", GUM, (4.1, -4.7, 0.15), (4.95, -4.2, 8.2))
    box("unterkiefer", GREEN, (-4.9, -5.55, -0.95), (4.9, -4.15, 0.35))
    box("kinn", GREEN, (-3.7, -6.2, -0.85), (3.7, -5.45, 0.2))

    # Zähne: vorn eine Reihe mit größeren Eckzähnen, seitlich an der Schnauze und unten kleinere
    for x, size, y in ((-2.95, 1.25, -8.0), (-1.45, 1.0, -7.92), (0, 1.0, -7.92), (1.45, 1.0, -7.92), (2.95, 1.25, -8.0)):
        diamond_y("zahn_vorn", TOOTH, y, y + 0.7, x, 7.42, size)
    for side in (-1, 1):
        x = sorted((side * 3.05, side * 3.7))
        for y in (-6.5, -5.22):
            diamond_x("zahn_seite", TOOTH, x[0], x[1], y, 7.42, 0.85)
        for x in (2.55, 3.8):
            diamond_y("zahn_unten", TOOTH, -5.35, -4.8, side * x, 0.35, 0.8)

    # Augen
    both("augenhoehle", GREEN, (2.0, -4.1, 9.2), (5.45, -0.7, 12.05))
    both("augapfel", WHITE, (2.35, -4.55, 9.45), (5.8, -1.5, 11.8))
    both("lid", LIGHT, (2.15, -4.8, 11.65), (6.0, -1.2, 12.5))
    both("pupille", BLACK, (2.85, -4.67, 9.8), (4.35, -4.45, 11.45))
    both("pupille", BLACK, (5.7, -3.9, 9.8), (5.92, -2.4, 11.45))
    both("glanz", WHITE, (3.6, -4.75, 10.75), (4.15, -4.6, 11.3))
    both("glanz", WHITE, (5.85, -3.75, 10.75), (6.0, -3.2, 11.3))

    # Kamm vom Scheitel den Hinterkopf hinunter
    for y, z, size in ((-2.75, 10.3, 1.6), (0.0, 10.35, 2.1), (3.3, 10.3, 2.4), (5.35, 7.75, 2.3), (5.4, 4.65, 2.0), (5.4, 1.95, 1.6)):
        diamond_x("zacke_oben" if z > 9 else "zacke_hinten", SPIKE, -0.85, 0.85, y, z, size)
