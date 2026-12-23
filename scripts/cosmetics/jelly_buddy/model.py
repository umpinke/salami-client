"""Quallen-Kumpel: leuchtende Glocke aus Achtecken im Verlauf von Rosa zu Hellblau, gewellte Tentakel, zwei ruhige Augen."""
import math

SAUM, ROSA, LILA, BLAU = "#ffe3f6", "#f2a6de", "#c49cf6", "#9db8ff"
ARM, TENTAKEL, AUGE, GLANZ = "#ffd2ef", "#b9a6fa", "#2c1f52", "#ffffff"
T = math.tan(math.radians(22.5))


def build(h):
    c = h.hat("jelly_buddy", {"en_us": "Jellyfish buddy", "de_de": "Quallen-Kumpel"}, anchor="shoulder", scale=0.9, glow=True, bob=1.0, sway=10, buddy=True)
    ax, ay, az = h.SHOULDER_ANCHOR  # Boden unter der Qualle, Mitte

    def box(name, color, low, high, parent=None):
        if parent is None:
            low, high = [[v + a for v, a in zip(p, (ax, ay, az))] for p in (low, high)]
        h.box(c, color, low, high, parent=parent, name=name)

    turned = h.pivot(c, (ax, ay, az), (0, 0, 45), name="glocke_schraeg")
    for name, color, r, z0, z1 in (
        ("saum", SAUM, 2.42, 3.02, 3.42), ("rosa", ROSA, 2.25, 3.3, 4.55), ("lila", LILA, 1.95, 4.5, 5.35), ("blau", BLAU, 1.4, 5.3, 5.9), ("blau", BLAU, 0.75, 5.85, 6.15),
    ):
        w = r * T
        for parent, e in ((None, 0), (turned, 0.012)):
            box(name, color, (-r, -w, z0 + e), (r, w, z1 - e), parent)
            box(name, color, (-w, -r, z0 + e), (w, r, z1 - e), parent)
    # Lichtpunkte auf der Glocke
    for x, y, z in ((-0.5, -1.98, 5.0), (0.62, -1.98, 4.82), (1.98, 0.3, 4.95), (-1.98, -0.2, 4.8), (0.2, 1.98, 4.9)):
        box("punkt", SAUM, (x - 0.13, y - 0.13, z - 0.13), (x + 0.13, y + 0.13, z + 0.13))
    for s in (-1, 1):
        a, b = sorted((s * 0.36, s * 0.76))
        box("auge", AUGE, (a, -2.33, 3.62), (b, -2.1, 4.32))
        box("auge", AUGE, (a - 0.07, -2.31, 3.74), (b + 0.07, -2.1, 4.2))
        box("glanz", GLANZ, (s * 0.56 - 0.17, -2.38, 4.0), (s * 0.56 + 0.03, -2.2, 4.22))
    # Mundarme: versetzte Glieder in der Mitte
    for x, y, d in ((-0.55, -0.2, 0.16), (0.55, 0.25, -0.16), (0.0, -0.55, 0.14)):
        for i, (z0, z1) in enumerate(((2.2, 3.1), (1.4, 2.3), (0.65, 1.5))):
            r = 0.36 - 0.07 * i
            m = x + d * (i % 2 * 2 - 1)
            box("mundarm", ARM, (m - r, y - r, z0), (m + r, y + r, z1))
    # Tentakel: nach außen geneigt, das untere Glied schwingt zurück
    for i in range(8):
        angle = math.radians(22.5 + 45 * i)
        x, y = 1.72 * math.sin(angle), -1.72 * math.cos(angle)
        long = 1.45 if i % 2 else 1.15
        tilt = 13
        p = h.pivot(c, (ax + x, ay + y, az + 3.1), (-tilt * math.cos(angle), -tilt * math.sin(angle), 0), name="tentakel")
        box("tentakel", TENTAKEL, (-0.17, -0.17, -long), (0.17, 0.17, 0), p)
        q = h.pivot(c, (0, 0, -long + 0.05), (28 * math.cos(angle), 28 * math.sin(angle), 0), p, name="tentakel_ende")
        box("tentakel_ende", TENTAKEL, (-0.12, -0.12, -long), (0.12, 0.12, 0.05), q)
