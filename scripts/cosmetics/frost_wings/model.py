"""Frostflügel: ein Fächer aus geschliffenen Eiskristallen. Jeder Kristall ist ein Balken mit echter Spitze (ein übereck
gestellter Würfel, dessen Diagonale so breit ist wie der Balken); lange und kurze wechseln sich ab.
"""

import math

ICE, SMALL = "#a9dafa", "#6db1ea"
ROOT = (1.8, 3.9, -4.4)
SWEEP = 26  # Grad nach hinten

# Winkel der Spitze (0 = nach unten, 90 = waagrecht nach außen), Beginn, Ende des Balkens, halbe Breite
LARGE = [(131, 0.6, 17.2, 1.2), (107, 0.6, 18.4, 1.4), (82, 0.6, 15.8, 1.35), (56, 0.6, 12.0, 1.2)]
LITTLE = [(119, 1.6, 13.4, 0.8), (94.5, 1.6, 13.6, 0.9), (69, 1.6, 11.0, 0.85)]


def build(h):
    c = h.hat("frost_wings", {"en_us": "Frost Wings", "de_de": "Frostflügel"}, anchor="wings", glow=True)
    for side, tag in ((1, "l"), (-1, "r")):
        wing = h.pivot(c, (ROOT[0] * side, ROOT[1], ROOT[2]), (0, 0, SWEEP * side), name=f"fluegel_{tag}")
        wing["swing"] = [0, 7 * side, 3 * side]

        def crystal(name, color, angle, start, end, half, y, thick):
            p = h.pivot(c, (0, y, 0), (0, -angle * side, 0), wing, name="kristall")
            h.box(c, color, (-half, -thick, -end), (half, thick, -start), p, name=f"{name}_{tag}")
            tip = h.pivot(c, (0, 0, -end), (0, 45, 0), p, name="spitze")
            e, t = half / math.sqrt(2), thick - 0.06
            h.box(c, color, (-e, -t, -e), (e, t, e), tip, name=f"{name}spitze_{tag}")

        # Nachbarn liegen versetzt hintereinander, damit sich keine Flächen decken
        for i, (angle, start, end, half) in enumerate(LARGE):
            crystal("gross", ICE, angle, start, end, half, 0.2 * i - 0.3, 0.35)
        for angle, start, end, half in LITTLE:
            crystal("klein", SMALL, angle, start, end, half, 0.0, 0.15)

        p = h.pivot(c, (0, 0, 0), (0, 45, 0), wing, name="herz")
        h.box(c, ICE, (-1.35, -0.8, -1.35), (1.35, 0.8, 1.35), p, name=f"herz_{tag}")
