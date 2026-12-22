"""Glückslaterne am Seidengürtel. Links (+x) hängt die Papierlaterne, rechts (−x) ein Glücksknoten mit Jade-Ring."""

import math

SILK, SASH, GOLD, JADE = "#b3202c", "#c42a33", "#d9a93f", "#4fae86"
PAPER, CORD, TASSEL = "#d8362f", "#e0b04a", "#c1242c"

HANG_Y, HANG_Z = -2.68, -10.85  # Aufhängepunkte: vor dem Arm (y −2, zweite Schicht −2.25)
LANTERN_X, KNOT_X = 6.65, 6.0  # Mitte von Laterne und Knoten, Abstand zum Bein (4.25) samt Schwingen


def build(h):
    c = h.hat("lantern_belt", {"en_us": "Lucky lantern", "de_de": "Glückslaterne"}, anchor="belt")

    # ---- Gürtel (schwingt nicht)
    h.box(c, SILK, (-4.34, -2.36, -11.7), (4.34, 2.36, -9.8), name="guertel")
    for z, name in ((-9.94, "borte_oben"), (-11.8, "borte_unten")):
        h.box(c, GOLD, (-4.44, -2.46, z), (4.44, 2.46, z + 0.26), name=name)

    # Schnalle: goldener Achteck-Rahmen, darin die Jade-Scheibe
    def disc(color, y0, y1, r, step, name):
        for i, (x, z) in enumerate(((r, r * 0.45), (r * 0.76, r * 0.76), (r * 0.45, r))):
            h.box(c, color, (-x, y0 - i * step, -10.75 - z), (x, y1, -10.75 + z), name=name)

    disc(GOLD, -2.8, -2.3, 1.62, 0.05, "schnalle_rahmen")
    disc(JADE, -3.02, -2.5, 1.2, 0.05, "schnalle_jade")
    h.box(c, GOLD, (-0.36, -3.3, -11.11), (0.36, -2.34, -10.39), name="schnalle_mitte")
    for s in (-1, 1):
        x0, x1 = sorted((s * 2.2, s * 2.95))
        h.box(c, GOLD, (x0, -2.62, -11.15), (x1, -2.31, -10.35), name="beschlag")

    # Schleife hinten
    h.box(c, SASH, (-0.62, 2.3, -11.55), (0.62, 3.15, -9.95), name="schleife_knoten")
    for s in (-1, 1):
        loop = h.pivot(c, (s * 0.4, 2.7, -10.7), (0, -s * 18, 0), name="schleife_punkt")
        x0, x1 = sorted((0, s * 2.3))
        h.box(c, SASH, (x0, -0.24, -0.72), (x1, 0.26, 0.72), loop, name="schleife_schlaufe")
        end = h.pivot(c, (s * 0.35, 2.66 + 0.03 * s, -11.2), (5, -s * 13, 0), name="schleife_ende_punkt")
        h.box(c, SASH, (-0.5, -0.13, -3.4 - 0.3 * s), (0.5, 0.13, 0), end, name="schleife_ende")

    # Knebel an den vorderen Gürtelecken, daran hängen Laterne und Knoten
    for s in (-1, 1):
        x0, x1 = sorted((s * 3.9, s * 5.2))
        h.box(c, GOLD, (x0, -2.9, -11.06), (x1, -2.38, -10.5), name="knebel")
        x0, x1 = sorted((s * 4.72, s * 5.36))
        h.box(c, JADE, (x0, -3.0, -11.17), (x1, -2.31, -10.39), name="knebel_perle")

    def hanger(side, x, bottom):
        """Schwingender Drehpunkt am Knebel samt schräger Kordel bis (x, bottom)."""
        top = side * 5.04
        p = h.pivot(c, (top, HANG_Y, HANG_Z), name="anhaenger")
        p["swing"] = [10, 0, 5]
        dx, dz = side * x - top, HANG_Z - bottom
        cord = h.pivot(c, (0, 0, 0), (0, -math.degrees(math.atan2(dx, dz)), 0), p, name="kordel_punkt")
        h.box(c, CORD, (-0.17, -0.17, -math.hypot(dx, dz)), (0.17, 0.17, 0), cord, name="kordel")
        return p, dx

    # ---- Laterne (links)
    p, x = hanger(1, LANTERN_X, -13.0)

    def at(color, rx, ry, z0, z1, name):
        h.box(c, color, (x - rx, -ry, z0 - HANG_Z), (x + rx, ry, z1 - HANG_Z), p, name=name)

    mid = -15.75
    at(GOLD, 0.32, 0.32, -13.5, -12.85, "laterne_knauf")
    at(GOLD, 1.3, 0.85, -14.0, -13.42, "laterne_kappe_oben")
    at(GOLD, 0.85, 1.3, -14.05, -13.47, "laterne_kappe_oben")
    at(PAPER, 2.0, 1.05, mid - 0.95, mid + 0.95, "laterne_x")
    at(PAPER, 1.05, 2.0, mid - 1.0, mid + 1.0, "laterne_y")
    at(PAPER, 1.6, 1.6, mid - 1.45, mid + 1.45, "laterne_mitte")
    at(PAPER, 1.2, 1.2, mid - 1.85, mid + 1.85, "laterne_hoch")
    at(GOLD, 1.3, 0.85, -18.0, -17.5, "laterne_kappe_unten")
    at(GOLD, 0.85, 1.3, -17.95, -17.45, "laterne_kappe_unten")
    at(JADE, 0.4, 0.4, -18.5, -17.9, "quaste_perle")
    at(GOLD, 0.56, 0.56, -18.85, -18.42, "quaste_kopf")
    at(TASSEL, 0.5, 0.5, -20.5, -18.8, "quaste_oben")
    at(TASSEL, 0.62, 0.62, -21.95, -20.4, "quaste_unten")

    # ---- Glücksknoten (rechts)
    p, x = hanger(-1, KNOT_X, -12.6)
    knot = h.pivot(c, (x, 0, -14.0 - HANG_Z), (0, 45, 0), p, name="knoten_punkt")
    for i in (-1, 0, 1):
        r = 1.2 if i else 1.0
        h.box(c, TASSEL, (-r, -0.24, i * 0.66 - 0.24), (r, 0.16, i * 0.66 + 0.24), knot, name="knoten_quer")
        h.box(c, TASSEL, (i * 0.66 - 0.24, -0.16, -r), (i * 0.66 + 0.24, 0.24, r), knot, name="knoten_hoch")

    ring = -16.55  # Mitte des Jade-Rings: vier Balken, die Ecken bleiben frei → achteckig
    for s in (-1, 1):
        z0, z1 = sorted((s * 0.6, s * 1.12))
        at(JADE, 0.66, 0.26, ring + z0, ring + z1, "ring_quer")
        x0, x1 = sorted((s * 0.6, s * 1.12))
        h.box(c, JADE, (x + x0, -0.2, ring - 0.72 - HANG_Z), (x + x1, 0.2, ring + 0.72 - HANG_Z), p, name="ring_hoch")
    at(GOLD, 0.46, 0.42, -17.98, -17.55, "quaste_kopf_klein")
    at(TASSEL, 0.4, 0.34, -19.5, -17.92, "quaste_klein_oben")
    at(TASSEL, 0.52, 0.46, -20.95, -19.4, "quaste_klein_unten")
