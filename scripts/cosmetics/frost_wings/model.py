"""Frostflügel: Eiskristalle strahlen wie ein halber Schneestern vom Rücken aus, die großen tragen Sterne."""

import math

from mathutils import Matrix

ICE, SMALL, STAR = "#b9e2fa", "#7ab9ec", "#eefaff"
ROOT = (1.8, 3.65, -4.6)
SWEEP = 26  # Grad nach hinten


def turn(angle, twist, side):
    """Kristall hängt nach unten; ``angle`` schwenkt die Spitze nach außen (90 = waagrecht), ``twist`` dreht um seine Achse."""
    m = Matrix.Rotation(math.radians(-angle * side), 3, "Y") @ Matrix.Rotation(math.radians(twist * side), 3, "Z")
    return [math.degrees(a) for a in m.to_euler("XYZ")]


# Winkel, Beginn und Ende (Abstand vom Ansatz), halbe Breite
LARGE = [(128, 0.8, 15.6, 1.75), (103, 0.8, 17.2, 1.95), (78, 0.8, 16.0, 1.95), (53, 0.8, 13.6, 1.8), (28, 0.8, 10.8, 1.6)]
LITTLE = [(115.5, 2.5, 13.0, 1.2), (90.5, 2.5, 13.4, 1.25), (65.5, 2.5, 12.0, 1.2), (40.5, 2.5, 9.8, 1.1)]
# Sterne auf den Spitzen der großen: halbe Größe; der Kristall endet in der Sternmitte
STARS = [2.2, 2.6, 2.3, 1.9, 1.6]


def build(h):
    c = h.hat("frost_wings", {"en_us": "Frost Wings", "de_de": "Frostflügel"}, anchor="wings", glow=True)
    for side, tag in ((1, "l"), (-1, "r")):
        wing = h.pivot(c, (ROOT[0] * side, ROOT[1], ROOT[2]), (0, 0, SWEEP * side), name=f"fluegel_{tag}")
        wing["swing"] = [0, 7 * side, 3 * side]
        for angle, start, end, half in LARGE:
            p = h.pivot(c, (0, 0, 0), turn(angle, 6, side), wing, name="kristall")
            h.box(c, ICE, (-half, -0.25, -end), (half, 0.25, -start), p, name=f"kristall_{tag}")
        for angle, start, end, half in LITTLE:
            p = h.pivot(c, (0, 0, 0), turn(angle, 6, side), wing, name="splitter")
            h.box(c, SMALL, (-half, -0.15, -end), (half, 0.15, -start), p, name=f"splitter_{tag}")
        for (angle, _start, distance, _half), half in zip(LARGE, STARS):
            a = math.radians(angle)
            p = h.pivot(c, (math.sin(a) * distance * side, 0, -math.cos(a) * distance), turn(angle, 6, side), wing, name="stern")
            h.box(c, STAR, (-half, -0.06, -half), (half, 0.06, half), p, name="stern")
        p = h.pivot(c, (0, 0, 0), (0, 45, 0), wing, name="herz")
        h.box(c, ICE, (-1.25, -0.6, -1.25), (1.25, 0.6, 1.25), p, name="herz")
