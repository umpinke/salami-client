"""Kopfhörer um den Hals: Schalen flach auf der Brust, Bügel über die Schultern und hinter dem Nacken."""
import math

SHELL, CUSHION, ACCENT, DARK = "#3d434f", "#23262e", "#6fe0d2", "#16181d"


def build(h):
    c = h.hat("neck_headphones", {"en_us": "Neck headphones", "de_de": "Kopfhörer am Hals"}, anchor="belt", slot="neck")

    def box(name, color, low, high, parent=None):
        h.box(c, color, low, high, parent=parent, name=name)

    box("buegel_hinten", SHELL, (-3.55, 2.45, -0.95), (3.55, 2.95, -0.1))
    box("polster_hinten", CUSHION, (-2.6, 2.32, -0.87), (2.6, 3.12, -0.2))
    for s in (-1, 1):
        def side(name, color, x0, x1, low, high, parent=None):
            a, b = sorted((s * x0, s * x1))
            box(name, color, (a, *low), (b, *high), parent)

        # Bügel: hinten herunter in den Nacken, oben über die Schulter, vorn zur Schale
        corner = h.pivot(c, (s * 4.62, 2.05, 0.36), (0, s * 16, s * 142), name="bogen_hinten")
        a, b = sorted((0, s * 1.6))
        box("bogen", SHELL, (a, -0.24, -0.4), (b, 0.24, 0.4), corner)
        side("buegel_seite", SHELL, 4.36, 4.86, (-1.75, 0.04), (2.2, 0.8))
        p = h.pivot(c, (s * 4.6, -1.7, 0.42), (32, 0, 0), name="bogen_vorn")
        side("bogen_vorn", SHELL, -0.23, 0.23, (-1.7, -0.36), (0.1, 0.33), p)
        side("schieber", ACCENT, -0.16, 0.16, (-2.5, -0.25), (-1.6, 0.22), p)

        cup = h.pivot(c, (s * 2.8, -2.6, -1.95), (-10, 0, s * 20), name="schale")
        turned = h.pivot(c, (0, 0, 0), (0, 45, 0), cup, name="schale_schraeg")
        side("gabel", ACCENT, 1.45, 2.0, (-1.1, -0.35), (-0.55, 1.5), cup)
        side("gabel", ACCENT, 1.4, 1.92, (-1.08, 1.0), (-0.5, 1.75), cup)
        for name, color, r, y0, y1 in (("polster", CUSHION, 1.78, -0.62, 0.0), ("schale", SHELL, 1.95, -1.15, -0.52), ("schale_rand", SHELL, 1.68, -1.45, -1.05),
                                       ("ring", ACCENT, 1.36, -1.53, -1.2), ("spiegel", DARK, 1.12, -1.58, -1.2)):
            w = r * math.tan(math.radians(22.5))
            for parent, e in ((cup, 0), (turned, 0.03)):
                box(name, color, (-r, y0 + e, -w), (r, y1 - e, w), parent)
                box(name + "_hoch", color, (-w, y0 + e + 0.012, -r), (w, y1 - e, r), parent)
        for x, half in ((-0.42, 0.3), (0, 0.6), (0.42, 0.42)):
            box("ring", ACCENT, (x - 0.1, -1.66, -half), (x + 0.1, -1.5, half), cup)
