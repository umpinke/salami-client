"""Große Over-Ear-Kopfhörer: schlanker Bügel im Bogen, weiche Polster, matte weiße Schalen mit feinem Leuchtring.

Jede Schale ist ein Stapel echter Achtecke aus je vier Balken (0°, 45°, 90°, 135° um x), außen immer 0.05 versetzt; darauf
liegt eine glatte Scheibe mit dem Leuchtring.
"""
import math

WHITE, PAD, METAL = "#eceef2", "#7d8492", "#a6adb9"
CUP_Z = 3.7  # Mitte der Ohren

# Name, Farbe, Halbmesser, x innen, x außen
LAYERS = [
    ("polster", PAD, 2.55, 4.56, 5.55),
    ("schale", WHITE, 2.75, 5.40, 6.20),
    ("schale_rand", WHITE, 2.40, 6.10, 6.60),
]
# Bogen des Bügels von oben Mitte nach außen (x, z): bleibt überall außerhalb der zweiten Skin-Schicht (4.5 / 8.5)
ARC = [(3.0, 9.62), (4.55, 9.2), (5.4, 8.25), (5.55, 6.9)]


def build(h):
    c = h.hat("headphones", {"en_us": "Headphones", "de_de": "Kopfhörer"}, anchor="head")

    def box(name, color, low, high, parent=None):
        h.box(c, color, low, high, parent=parent, name=name)

    # Beide Schalen teilen sich die Drehpunkte (die Achse geht durch beide Ohren), das spart Teile
    turns = [None] + [h.pivot(c, (0, 0, CUP_Z), (a, 0, 0), name=f"schale_{a}") for a in (90, 45, 135)]
    for s in (-1, 1):
        for name, color, r, inner, outer in LAYERS:
            w = r * math.tan(math.radians(22.5))
            for i, turn in enumerate(turns):
                a, b = sorted((s * (inner + i * 0.05), s * (outer + i * 0.05)))
                z = 0 if turn else CUP_Z
                box(name, color, (a, -w, z - r), (b, w, z + r), turn)

        # Außenscheibe mit dem Leuchtring: eine dünne Platte, deren Ecken durchsichtig sind (weiß auf weiß)
        a, b = sorted((s * 6.72, s * 6.82))
        box("scheibe", WHITE, (a, -2.2, CUP_Z - 2.2), (b, 2.2, CUP_Z + 2.2))

        # Bügelbogen: jedes Stück etwas schmaler als das vorige, so liegen keine Seiten aufeinander
        for i, (p, q) in enumerate(zip(ARC, ARC[1:])):
            dx, dz = q[0] - p[0], q[1] - p[1]
            angle = math.degrees(math.atan2(-dz, dx))
            joint = h.pivot(c, (s * p[0], 0, p[1]), (0, angle if s > 0 else 180 - angle, 0), name="bogen")
            length, depth = math.hypot(dx, dz), 0.92 - 0.06 * (i + 1)
            box("buegel", WHITE, (-0.1, -depth, -0.3 + 0.02 * i), (length + 0.1, depth, 0.3 - 0.02 * i), joint)
        # Schieber aus Metall zwischen Bügel und Schale
        a, b = sorted((s * 5.36, s * 5.76))
        box("schieber", METAL, (a, -0.45, 5.6), (b, 0.45, 7.2))

    box("buegel_oben", WHITE, (-3.1, -0.92, 9.32), (3.1, 0.92, 9.92))
    box("kopfpolster", PAD, (-2.9, -0.78, 8.62), (2.9, 0.78, 9.4))
