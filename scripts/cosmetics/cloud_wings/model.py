"""Wolkenflügel: je Flügel ein Drehpunkt am Rücken, darin drei gefächerte Lagen (Schwungfedern, Deckfedern, Armkante)."""

import math

from mathutils import Matrix

WHITE, SOFT, EDGE = "#eef3f9", "#f3f6fb", "#fbfcfe"
ROOT = (1.5, 3.45, -3.9)  # zwischen den Schulterblättern, knapp hinter der zweiten Skin-Schicht
SWEEP = 27  # Grad nach hinten


def turn(angle, twist, side):
    """Feder hängt nach unten; ``angle`` schwenkt die Spitze nach außen, ``twist`` stellt sie wie eine Schindel schräg."""
    m = Matrix.Rotation(math.radians(-angle * side), 3, "Y") @ Matrix.Rotation(math.radians(twist * side), 3, "Z")
    return [math.degrees(a) for a in m.to_euler("XYZ")]


# Ansatz (nach außen, nach oben), Winkel der Spitze, Länge
FLIGHT = [
    (10.4, 3.5, 75, 10.0), (10.0, 3.6, 63, 11.6), (9.2, 4.2, 51.5, 12.2), (7.9, 4.6, 40.5, 12.8),
    (6.0, 4.0, 30, 12.6), (4.0, 2.6, 20, 11.8), (2.1, 1.2, 10, 10.6),
]
COVER = [(9.8, 3.3, 72, 6.2), (9.0, 4.2, 51, 7.0), (6.9, 4.4, 35, 7.4), (4.6, 2.9, 22, 7.0), (2.2, 1.4, 11, 6.4)]


def build(h):
    c = h.hat("cloud_wings", {"en_us": "Cloud Wings", "de_de": "Wolkenflügel"}, anchor="wings")
    for side, tag in ((1, "l"), (-1, "r")):
        wing = h.pivot(c, (ROOT[0] * side, ROOT[1], ROOT[2]), (0, 0, SWEEP * side), name=f"fluegel_{tag}")
        wing["swing"] = [0, 9 * side, 4 * side]
        for i, (x, z, angle, length) in enumerate(FLIGHT):
            p = h.pivot(c, (x * side, 0.13 * (i % 2), z), turn(angle, 5, side), wing, name="feder")
            h.box(c, WHITE, (-1.5, -0.1, -length), (1.5, 0.1, 0), p, name=f"schwung_{tag}")
        for i, (x, z, angle, length) in enumerate(COVER):
            p = h.pivot(c, (x * side, 0.14 * (i % 2), z), turn(angle, 3, side), wing, name="feder")
            h.box(c, SOFT, (-1.6, -0.3, -length), (1.6, 0.3, 0), p, name=f"deck_{tag}")
        # Armkante: Oberarm steigt zum Handgelenk, Hand läuft fast waagrecht aus
        p = h.pivot(c, (-0.6 * side, 0, -0.5), (0, -34 * side, 0), wing, name="arm")
        h.box(c, EDGE, *span(side, -0.4, 9.9, -0.55, -2.2, 0.9), p, name=f"arm_{tag}")
        p = h.pivot(c, (7.3 * side, 0, 4.95), (0, 15 * side, 0), wing, name="arm")
        h.box(c, EDGE, *span(side, -0.2, 5.4, -0.45, -1.9, 0.9), p, name=f"hand_{tag}")


def span(side, x0, x1, y, z0, z1):
    a, b = sorted((x0 * side, x1 * side))
    return (a, y, z0), (b, -y, z1)
