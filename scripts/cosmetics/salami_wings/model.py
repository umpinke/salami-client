"""Salamiflügel: drei Reihen Salamischeiben, geschindelt und zu den Spitzen kleiner. Je Flügel ein Drehpunkt am Rücken."""
import importlib.util, os
_s = importlib.util.spec_from_file_location("wurst", os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "salami_cap", "wurst.py"))
w = importlib.util.module_from_spec(_s)
_s.loader.exec_module(w)

ROOT = (1.9, 3.5, -4.4)
SWEEP = 25  # Grad nach hinten

# nach außen, nach oben, Tiefe (größer = weiter hinten, liegt von hinten gesehen oben), Durchmesser, Bildpunkte, Bild
SCHEIBEN = [
    (2.7, 1.2, 0.90, 6.4, 10, "gross1"), (6.7, 4.2, 1.25, 6.8, 10, "gross2"), (11.0, 6.6, 0.90, 5.9, 10, "gross1"),
    (14.1, 8.8, 0.55, 4.7, 8, "mittel1"), (16.3, 10.9, 0.20, 3.5, 6, "klein"),
    (5.9, -1.5, 0.45, 6.0, 10, "gross2"), (10.2, 1.6, 0.10, 5.5, 10, "gross1"), (13.7, 4.4, -0.25, 4.3, 6, "klein"),
    (4.6, -5.6, 0.00, 5.0, 8, "mittel2"), (8.8, -3.0, -0.35, 4.4, 6, "klein"), (12.2, -0.1, -0.70, 3.7, 6, "klein"),
    (7.3, -7.7, -0.50, 3.6, 6, "klein"),
]


def build(h):
    c = h.hat("salami_wings", {"en_us": "Salami Wings", "de_de": "Salamiflügel"}, anchor="wings")
    for s in (1, -1):
        p = h.pivot(c, (ROOT[0] * s, ROOT[1], ROOT[2]), (0, 0, SWEEP * s), name="fluegel")
        p["swing"] = [0, 8 * s, 4 * s]
        for x, z, y, d, n, name in SCHEIBEN:
            w.scheibe(h, c, name, n, d, (x * s, y, z), 0.55, "y", p)
        a, b = sorted((-0.9 * s, 1.6 * s))
        h.box(c, w.PELLE, (a, -0.4, -0.6), (b, 0.8, 0.9), p, name="ansatz")
