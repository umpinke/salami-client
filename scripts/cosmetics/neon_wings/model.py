"""Neonflügel: fünf schlanke Klingen an einem Arm, schwarz mit Leuchtkante. Je Flügel ein Drehpunkt am Rücken."""

import math

from mathutils import Matrix

EDGE, BLADE = "#c02a9c", "#3b2a78"
ROOT = (1.5, 3.3, -4.2)
SWEEP = 26  # Grad nach hinten


def turn(angle, twist, side):
    """Klinge hängt nach unten; ``angle`` schwenkt die Spitze nach außen, ``twist`` stellt sie wie eine Schindel schräg."""
    m = Matrix.Rotation(math.radians(-angle * side), 3, "Y") @ Matrix.Rotation(math.radians(twist * side), 3, "Z")
    return [math.degrees(a) for a in m.to_euler("XYZ")]


# Ansatz (nach außen, nach oben), Winkel der Spitze, Länge, halbe Breite
BLADES = [
    (8.6, 6.0, 86, 11.6, 1.35), (8.0, 5.0, 69, 12.4, 1.35), (6.3, 3.8, 53, 12.4, 1.35),
    (4.4, 2.5, 38, 11.2, 1.35), (2.5, 1.2, 24, 9.6, 1.35),
]


def span(side, x0, x1, y, z0, z1):
    a, b = sorted((x0 * side, x1 * side))
    return (a, -y, z0), (b, y, z1)


def build(h):
    c = h.hat("neon_wings", {"en_us": "Neon Wings", "de_de": "Neonflügel"}, anchor="wings", glow=True)
    for side, tag in ((1, "l"), (-1, "r")):
        wing = h.pivot(c, (ROOT[0] * side, ROOT[1], ROOT[2]), (0, 0, SWEEP * side), name=f"fluegel_{tag}")
        wing["swing"] = [0, 8 * side, 3 * side]
        for x, z, angle, length, half in BLADES:
            p = h.pivot(c, (x * side, 0, z), turn(angle, 4, side), wing, name="klinge")
            h.box(c, BLADE, (-half, -0.15, -length), (half, 0.15, 0), p, name=f"klinge_{tag}")
        # Dorn am Handgelenk, zeigt nach oben außen
        p = h.pivot(c, (8.2 * side, 0, 5.6), turn(146, 0, side), wing, name="dorn")
        h.box(c, EDGE, (-0.95, -0.22, -5.4), (0.95, 0.22, 0), p, name=f"dorn_{tag}")
        p = h.pivot(c, (-0.6 * side, 0, -0.9), (0, -36 * side, 0), wing, name="arm")
        h.box(c, EDGE, *span(side, -0.3, 11.6, 0.4, -0.8, 0.8), p, name=f"arm_{tag}")
