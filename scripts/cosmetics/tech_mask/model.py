"""Techwear-Maske: matte Halbmaske mit Mittelgrat, zwei schrägen Filterkapseln und doppelten Riemen um den Hinterkopf."""
import math

SHELL, PANEL, DARK = "#30333c", "#3d414c", "#191b21"
STRAP, METAL, ACCENT = "#22242b", "#a9b0bd", "#ff6a2b"


def build(h):
    c = h.hat("tech_mask", {"en_us": "Techwear mask", "de_de": "Techwear-Maske"}, anchor="head", slot="face")

    def box(name, color, low, high, parent=None):
        h.box(c, color, low, high, parent=parent, name=name)

    def both(name, color, x0, x1, low, high, parent=None):
        for s in (-1, 1):
            a, b = sorted((s * x0, s * x1))
            box(name, color, (a, *low), (b, *high), parent)

    box("schale", SHELL, (-4.35, -4.85, 0.35), (4.35, -4.2, 2.55))
    box("schale_mitte", SHELL, (-2.7, -5.35, 0.2), (2.7, -4.75, 2.7))
    box("nase", SHELL, (-1.55, -5.2, 2.6), (1.55, -4.5, 3.05))
    box("kinn", SHELL, (-2.3, -5.15, -0.15), (2.3, -4.3, 0.4))
    # Mittelgrat, nach unten zurückweichend
    ridge = h.pivot(c, (0, -5.55, 2.85), (-9, 0, 0), name="grat_punkt")
    box("grat", PANEL, (-0.95, -0.3, -2.75), (0.95, 0.45, 0), ridge)
    box("grat_schmal", PANEL, (-0.5, -0.5, -2.5), (0.5, 0.4, -0.25), ridge)
    box("lasche", ACCENT, (-0.3, -0.62, -2.35), (0.3, -0.4, -1.75), ridge)
    # Seiten bis vor die Ohren
    both("seite", SHELL, 4.2, 4.62, (-4.75, 0.5), (-1.1, 2.45))
    both("seite_platte", PANEL, 4.5, 4.78, (-4.1, 0.85), (-2.0, 2.1))
    both("riemen", STRAP, 4.4, 4.66, (-1.3, 1.75), (4.6, 2.3))
    both("riemen", STRAP, 4.4, 4.62, (-1.3, 0.65), (4.55, 1.15))
    both("schnalle", METAL, 4.38, 4.84, (-0.75, 1.62), (0.05, 2.43))
    both("schnalle_unten", METAL, 4.38, 4.76, (-0.65, 0.55), (-0.1, 1.25))
    both("fahne", ACCENT, 4.6, 4.74, (0.5, 1.45), (0.95, 2.3))
    box("riemen_hinten", STRAP, (-4.5, 4.42, 1.77), (4.5, 4.68, 2.28))
    box("riemen_hinten", STRAP, (-4.5, 4.4, 0.67), (4.5, 4.63, 1.13))
    box("klett", DARK, (-1.0, 4.36, 0.55), (1.0, 4.84, 2.42))

    # Filterkapseln: Achteck aus zwei mal zwei Balken, vorn ein orangefarbener Ring und drei Lamellen
    for s in (-1, 1):
        p = h.pivot(c, (s * 2.75, -4.95, 1.25), (8, 0, s * 38), name="filter")
        q = h.pivot(c, (0, 0, 0), (0, 45, 0), p, name="filter_schraeg")
        for name, color, r, y0, y1 in (("filter", DARK, 1.32, -0.75, 0.3), ("filter_ring", ACCENT, 1.08, -0.98, -0.6), ("filter_innen", DARK, 0.86, -1.02, -0.6)):
            w = r * math.tan(math.radians(22.5))
            for parent, e in ((p, 0), (q, 0.03)):
                box(name, color, (-r, y0 + e, -w), (r, y1 - e, w), parent)
                box(name, color, (-w, y0 + e + 0.012, -r), (w, y1 - e, r), parent)
        for z, half in ((0.42, 0.5), (0, 0.68), (-0.42, 0.5)):
            box("lamelle", METAL, (-half, -1.1, z - 0.09), (half, -0.98, z + 0.09), p)
