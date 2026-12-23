"""Schattenflügel: hoher, kantiger Arm mit Krallen, darunter zwei Lagen spitzer Schwingen. Je Flügel ein Drehpunkt."""

import math

from mathutils import Matrix

BLADE, COVER, ARMOR = "#2d2a39", "#3b3748", "#4a4658"
ROOT = (1.5, 3.5, -4.4)
SWEEP = 30  # Grad nach hinten


def turn(angle, twist, side):
    """Schwinge hängt nach unten; ``angle`` schwenkt die Spitze nach außen, ``twist`` stellt sie wie eine Schindel schräg."""
    m = Matrix.Rotation(math.radians(-angle * side), 3, "Y") @ Matrix.Rotation(math.radians(twist * side), 3, "Z")
    return [math.degrees(a) for a in m.to_euler("XYZ")]


# Ansatz (nach außen, nach oben), Winkel der Spitze, Länge
FLIGHT = [
    (10.6, 5.4, 66, 11.0), (9.6, 5.8, 51, 13.8), (7.8, 5.8, 37, 15.8), (5.4, 4.2, 24, 14.6), (3.0, 2.2, 11, 12.0),
]
COVERS = [(9.2, 5.8, 58, 7.4), (7.4, 5.8, 38, 8.6), (4.4, 3.4, 20, 7.8)]


def span(side, x0, x1, y, z0, z1):
    a, b = sorted((x0 * side, x1 * side))
    return (a, -y, z0), (b, y, z1)


def build(h):
    c = h.hat("shadow_wings", {"en_us": "Shadow Wings", "de_de": "Schattenflügel"}, anchor="wings")
    for side, tag in ((1, "l"), (-1, "r")):
        wing = h.pivot(c, (ROOT[0] * side, ROOT[1], ROOT[2]), (0, 0, SWEEP * side), name=f"fluegel_{tag}")
        wing["swing"] = [0, 8 * side, 3 * side]
        for i, (x, z, angle, length) in enumerate(FLIGHT):
            p = h.pivot(c, (x * side, (0.0, 0.16, 0.0, 0.2, 0.0)[i], z), turn(angle, 5, side), wing, name="schwinge")
            h.box(c, BLADE, (-1.9, -0.12, -length), (1.9, 0.12, 0), p, name=f"schwinge_{tag}")
        for x, z, angle, length in COVERS:
            p = h.pivot(c, (x * side, 0, z), turn(angle, 3, side), wing, name="deck")
            h.box(c, COVER, (-1.9, -0.34, -length), (1.9, 0.32, 0), p, name=f"deck_{tag}")
        # Arm: zwei kantige Schienen, Kralle am Handgelenk
        p = h.pivot(c, (-0.6 * side, 0, -0.8), (0, -43 * side, 0), wing, name="arm")
        h.box(c, ARMOR, *span(side, -0.2, 12.6, 0.6, -0.9, 0.9), p, name=f"arm_{tag}")
        p = h.pivot(c, (8.2 * side, 0, 7.6), (0, 24 * side, 0), wing, name="hand")
        h.box(c, ARMOR, *span(side, -0.3, 4.6, 0.52, -0.8, 0.8), p, name=f"hand_{tag}")
        p = h.pivot(c, (8.6 * side, 0, 7.6), turn(158, 0, side), wing, name="kralle")
        h.box(c, ARMOR, (-0.8, -0.35, -4.6), (0.8, 0.35, 0), p, name=f"kralle_{tag}")
