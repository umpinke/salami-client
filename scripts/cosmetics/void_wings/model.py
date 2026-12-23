"""Leerenschwingen: ein Arm aus schwarzem Gestein mit glühendem Riss, darunter lose schwebende Klingen, die von Schwarz
über Violett zu türkisen Spitzen auslaufen. Je Flügel ein Drehpunkt.
"""
import math

STEIN, KLINGE, SPITZE, SPLITTER = "#1b1530", "#2a1c55", "#4fd6e8", "#8a5cff"
ROOT = (1.6, 3.9, -4.6)
SWEEP = 28  # Grad nach hinten

# Beginn (nach außen, nach oben), Winkel (0 = nach unten, 90 = waagrecht), Länge des Balkens, halbe Breite
KLINGEN = [(12.6, 6.9, 64, 8.6, 1.0), (10.3, 6.5, 47, 11.8, 1.2), (7.4, 5.3, 32, 13.0, 1.3), (4.6, 3.0, 18, 11.2, 1.2), (2.3, 0.4, 5, 7.6, 1.0)]
ARM = [((-0.6, -0.9), (7.6, 7.4), 0.85), ((7.2, 7.5), (13.6, 9.0), 0.62)]


def build(h):
    c = h.hat("void_wings", {"en_us": "Void Wings", "de_de": "Leerenschwingen"}, anchor="wings", glow=True, reward="mystery_void_wings")
    for side, tag in ((1, "l"), (-1, "r")):
        wing = h.pivot(c, (ROOT[0] * side, ROOT[1], ROOT[2]), (0, 0, SWEEP * side), name=f"fluegel_{tag}")
        wing["swing"] = [0, 8 * side, 4 * side]

        def rod(name, color, p, q, half, thick, y=0.0):
            dx, dz = q[0] - p[0], q[1] - p[1]
            rail = h.pivot(c, (p[0] * side, y, p[1]), (0, math.degrees(math.atan2(dx, dz)) * side, 0), wing, name=name)
            h.box(c, color, (-half, -thick, 0), (half, thick, math.hypot(dx, dz)), rail, name=f"{name}_{tag}")
            return rail

        for i, (p, q, half) in enumerate(ARM):
            rod("arm", STEIN, p, q, half, half * 0.8)
        # Krallen: am Ellbogen nach oben, am Ende nach außen
        rod("kralle", STEIN, (7.0, 7.2), (8.6, 12.2), 0.42, 0.36)

        # lose Klingen, versetzt hintereinander
        for i, (x, z, angle, length, half) in enumerate(KLINGEN):
            blade = h.pivot(c, (x * side, (-0.2, 0.2, -0.25, 0.15, -0.2)[i], z), (0, -angle * side, 0), wing, name="klinge")
            h.box(c, KLINGE, (-half, -0.2, -length), (half, 0.2, 0), blade, name=f"klinge_{tag}")
            tip = h.pivot(c, (0, 0, -length), (0, 45, 0), blade, name="spitze")
            e = half / math.sqrt(2)
            h.box(c, SPITZE, (-e, -0.17, -e), (e, 0.17, e), tip, name=f"spitze_{tag}")

        # Splitter im Abstand über Eck
        dust = h.pivot(c, (0, 0, 0), (0, 45, 0), wing, name="staub")
        for x, z, r in ((16.6, 8.2, 0.42), (15.2, 11.4, 0.3), (10.9, 11.6, 0.36), (17.8, 4.6, 0.26), (4.0, 7.4, 0.3)):
            x *= side
            u, v = (x - z) / math.sqrt(2), (x + z) / math.sqrt(2)
            h.box(c, SPLITTER, (u - r, -r, v - r), (u + r, r, v + r), dust, name="splitter")
