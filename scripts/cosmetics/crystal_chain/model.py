"""Zwei Ketten übereinander: oben kräftige silberne Glieder, darunter eine feine Kette mit gefasstem Kristall."""
import math

SILVER, EDGE, FINE, GEM, CORE = "#c3c9d4", "#7d8594", "#aeb5c2", "#4aa8f0", "#d8f1ff"
THICK = [(3.25, 0.05), (2.35, -1.75), (0.0, -2.95)]  # x, z des Verlaufs, nach außen → Mitte
THIN = [(3.75, 0.05), (2.75, -3.3), (0.0, -5.0)]


def build(h):
    c = h.hat("crystal_chain", {"en_us": "Crystal chain", "de_de": "Kristallkette"}, anchor="belt", slot="neck")

    def box(name, color, low, high, parent=None):
        h.box(c, color, low, high, parent=parent, name=name)

    def strands(points, front):
        """Drehpunkt und Länge je Abschnitt, links und rechts; −z zeigt entlang der Kette."""
        for s in (-1, 1):
            for p, q in zip(points, points[1:]):
                dx, dz = s * (q[0] - p[0]), q[1] - p[1]
                yield h.pivot(c, (s * p[0], front, p[1]), (0, math.degrees(math.atan2(-dx, -dz)), 0), name="strang"), math.hypot(dx, dz)

    for joint, length in strands(THICK, -2.62):
        n = round(length / 0.6)
        step = length / n
        for i in range(n):
            z = -(i + 0.5) * step
            if i % 2:
                box("glied_kante", EDGE, (-0.12, -0.24, z - 0.5), (0.12, 0.2, z + 0.5), joint)
            else:
                box("glied", SILVER, (-0.4, -0.15, z - 0.45), (0.4, 0.13, z + 0.45), joint)
    for joint, length in strands(THIN, -2.42):
        box("fein", FINE, (-0.11, -0.1, -length - 0.05), (0.11, 0.1, 0), joint)
    # hinten im Nacken
    for name, color, x, z, d, y in (("nacken", SILVER, 3.35, -0.42, 0.3, 2.5), ("nacken_fein", FINE, 3.85, -0.95, 0.11, 2.42)):
        box(name, color, (-x, y - 0.12, z - d), (x, y + 0.14, z + d))

    # Anhänger: Kristall über Eck in einer Fassung mit vier Krallen
    p = h.pivot(c, (0, -2.72, -5.0), name="anhaenger")
    p["swing"] = [4, 0, 6]
    box("oese", SILVER, (-0.24, -0.12, -0.42), (0.24, 0.12, 0.2), p)
    k = h.pivot(c, (0, -0.3, -0.4), (0, 0, 45), p, name="kristall_punkt")
    box("fassung", SILVER, (-0.4, -0.4, -0.35), (0.4, 0.4, 0.02), k)
    box("fassung_breit", SILVER, (-0.62, -0.62, -0.72), (0.62, 0.62, -0.32), k)
    box("kristall", GEM, (-0.54, -0.54, -2.5), (0.54, 0.54, -0.6), k)
    box("kristall_unten", GEM, (-0.36, -0.36, -3.05), (0.36, 0.36, -2.45), k)
    box("kristall_spitze", CORE, (-0.17, -0.17, -3.45), (0.17, 0.17, -3.0), k)
    for x, y in ((-0.6, -0.6), (0.6, 0.6), (-0.6, 0.6), (0.6, -0.6)):
        box("kralle", SILVER, (x - 0.1, y - 0.1, -1.25), (x + 0.1, y + 0.1, -0.5), k)
