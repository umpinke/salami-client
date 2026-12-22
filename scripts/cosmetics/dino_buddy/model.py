"""Dino-Kumpel: kleiner T-Rex mit großem Kopf, winzigen Ärmchen, Rückenzacken und Stummelschwanz."""

import math

GREEN, BELLY, SPIKE = "#62b04a", "#efe2a0", "#f29a3a"
WHITE, BLACK, NOSTRIL, MOUTH = "#fdf8ea", "#1d1a24", "#2f5c2a", "#c9506a"
C = math.sqrt(0.5)

# Schwanz: Wurzel (y, z) und Abschnitte (Neigung in Grad, + = nach oben; Länge, Breite, Höhe)
TAIL_ROOT = (0.95, 1.95)
TAIL = ((-14, 1.6, 1.9, 1.75), (12, 1.35, 1.4, 1.25), (42, 1.25, 0.9, 0.8))


def build(h):
    c = h.hat("dino_buddy", {"en_us": "Dino buddy", "de_de": "Dino-Kumpel"}, anchor="shoulder", bob=0.5, sway=10, buddy=True)
    ax, ay, az = h.SHOULDER_ANCHOR  # Boden unter den Füßen, unten in der Mitte

    def box(name, color, low, high):
        h.box(c, color, (low[0] + ax, low[1] + ay, low[2] + az), (high[0] + ax, high[1] + ay, high[2] + az), name=name)

    def both(name, color, low, high):
        """Würfel links (+x) und gespiegelt rechts."""
        box(name, color, low, high)
        box(name, color, (-high[0], low[1], low[2]), (-low[0], high[1], high[2]))

    # Alle Zacken sitzen in einem einzigen um 45° gekippten Drehpunkt (ein Teil).
    spikes = h.pivot(c, (ax, ay, az), (45, 0, 0), name="zacken")

    def spike(y, z, size, width):
        """Raute, von der Seite gesehen: Mitte (y, z), Kante size."""
        a, b, s = (y + z) * C, (z - y) * C, size / 2
        h.box(c, SPIKE, (-width / 2, a - s, b - s), (width / 2, a + s, b + s), parent=spikes, name="zacke")

    # ---- Kopf
    box("kopf", GREEN, (-1.8, -1.65, 3.95), (1.8, 1.35, 6.9))
    box("kopf_oben", GREEN, (-1.45, -1.35, 6.8), (1.45, 1.0, 7.15))
    box("schnauze", GREEN, (-1.4, -3.3, 4.55), (1.4, -1.55, 5.75))
    box("maul", MOUTH, (-1.15, -3.0, 4.2), (1.15, -1.6, 4.72))
    box("kiefer", BELLY, (-1.25, -3.05, 3.75), (1.25, -1.5, 4.25))
    both("nasenloch", NOSTRIL, (0.45, -3.36, 5.25), (0.8, -3.2, 5.5))
    for y0 in (-3.2, -2.45):
        both("zahn", WHITE, (1.12, y0, 4.3), (1.46, y0 + 0.34, 4.62))
    both("zahn", WHITE, (0.42, -3.36, 4.3), (0.76, -3.05, 4.62))
    both("auge", BLACK, (0.98, -1.8, 5.45), (1.89, -0.8, 6.72))
    both("augenglanz", WHITE, (1.2, -1.86, 6.1), (1.6, -1.7, 6.52))  # nach vorn
    both("augenglanz", WHITE, (1.7, -1.5, 6.1), (1.95, -1.1, 6.52))  # zur Seite

    # ---- Körper
    box("koerper", GREEN, (-1.4, -1.0, 1.0), (1.4, 1.3, 4.05))
    box("ruecken", GREEN, (-1.25, 1.1, 1.15), (1.25, 1.65, 2.95))
    box("bauch", BELLY, (-1.05, -1.15, 1.1), (1.05, -0.9, 3.85))

    # ---- Beine
    both("schenkel", GREEN, (0.7, -0.75, 0.5), (1.85, 1.05, 2.3))
    both("fuss", GREEN, (0.6, -1.45, 0.0), (1.8, 0.8, 0.7))
    for x in (0.65, 1.05, 1.45):
        both("kralle", WHITE, (x, -1.65, 0.05), (x + 0.3, -1.3, 0.35))

    # ---- Ärmchen
    for side in (-1, 1):
        arm = h.pivot(c, (ax + side * 1.45, ay - 0.75, az + 3.2), (-58, 0, side * 12), name="arm")
        h.box(c, GREEN, (-0.25, -0.25, -0.95), (0.25, 0.25, 0.25), parent=arm, name="arm")
        for x in (-0.19, 0.03):
            h.box(c, WHITE, (x, -0.13, -1.17), (x + 0.16, 0.12, -0.9), parent=arm, name="armkralle")

    # ---- Schwanz: jeder Abschnitt ein eigener Drehpunkt am Ende des vorigen
    y, z = TAIL_ROOT
    for i, (angle, length, width, height) in enumerate(TAIL):
        part = h.pivot(c, (ax, ay + y, az + z), (angle, 0, 0), name="schwanz")
        h.box(c, GREEN, (-width / 2, -0.3 if i else 0, -height / 2), (width / 2, length, height / 2), parent=part, name=f"schwanz{i + 1}")
        r = math.radians(angle)
        for t, size in (((1.0, 0.85),), ((0.72, 0.72),), ((0.62, 0.55),))[i]:
            spike(y + math.cos(r) * t - math.sin(r) * height / 2, z + math.sin(r) * t + math.cos(r) * height / 2, size, 0.4 - i * 0.06)
        y, z = y + math.cos(r) * length, z + math.sin(r) * length

    # ---- Zacken über Kopf und Rücken
    spike(-0.7, 7.13, 0.75, 0.5)
    spike(0.55, 7.1, 0.9, 0.5)
    spike(1.35, 6.1, 0.9, 0.5)
    spike(1.35, 4.8, 0.9, 0.5)
    spike(1.3, 3.5, 0.9, 0.45)
