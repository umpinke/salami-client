"""E-Gitarre auf dem Rücken: Korpus an der rechten Hüfte, Hals über die linke Schulter am Kopf vorbei, Gurt quer über die Brust.

Der Korpus ist eine eigene Form aus zwei Achtecken und zwei Hörnern; der Verlauf im Lack entsteht aus drei Lagen.
"""
import math

RAND, LACK, MITTE = "#14285e", "#2161c4", "#49a9f5"
NECK, BOARD, HEAD = "#d9b27c", "#3a2a24", "#14285e"
CHROME, BLACK, STRAP, PEARL = "#c4cad5", "#15171d", "#3a2a24", "#eef1f6"
TILT = 36
OBEN, UNTEN = (3.0, 0.3), (-4.0, -9.0)
W = 0.75
T = math.tan(math.radians(22.5))


def build(h):
    c = h.hat("guitar", {"en_us": "Electric guitar", "de_de": "E-Gitarre"}, anchor="belt", slot="back")

    def box(name, color, low, high, parent=None):
        h.box(c, color, low, high, parent=parent, name=name)

    g = h.pivot(c, (-0.9, 0, -8.5), (0, TILT, 0), name="gitarre")
    # Bauch und Schulter: je drei Achtecke übereinander, Rand dunkel, Mitte hell
    for tag, z, radien in (("bauch", -1.35, (2.45, 2.15, 1.45)), ("schulter", 1.1, (1.85, 1.55))):
        turned = h.pivot(c, (0, 0, z), (0, 45, 0), g, name=tag)
        for (name, color, y0, y1), r in zip((("korpus", RAND, 2.74, 3.52), ("lack", LACK, 2.9, 3.6), ("mitte", MITTE, 3.0, 3.65)), radien):
            w = r * T
            for i, (parent, at) in enumerate(((g, z), (turned, 0))):
                e = 0.012 * i
                box(name, color, (-r, y0 + e, at - w), (r, y1 - e, at + w), parent)
                box(name, color, (-w, y0 + e, at - r), (w, y1 - e - 0.006, at + r), parent)
    # Hörner, das linke länger
    for x, z, turn, length in ((-1.2, 1.5, -10, 2.15), (1.2, 1.5, 14, 1.6)):
        horn = h.pivot(c, (x, 0, z), (0, turn, 0), g, name="horn")
        box("korpus", RAND, (-0.52, 2.76, 0), (0.52, 3.5, length), horn)
        box("korpus", RAND, (-0.3, 2.78, length - 0.05), (0.3, 3.48, length + 0.28), horn)
        box("lack", LACK, (-0.28, 2.9, 0), (0.28, 3.57, length - 0.05), horn)
    # Schlagbrett unter den Reglern
    plate = h.pivot(c, (1.3, 0, -0.95), (0, -14, 0), g, name="schlagbrett")
    box("schlagbrett", PEARL, (-0.55, 3.6, -1.25), (0.5, 3.72, 1.55), plate)
    for z in (-0.85, -0.2, 0.45):
        box("regler", CHROME, (-0.2, 3.7, z - 0.2), (0.2, 3.92, z + 0.2), plate)

    # Hals, Griffbrett, Kopfplatte (eigene, schräge Form)
    box("hals", NECK, (-0.44, 3.1, 1.3), (0.44, 3.62, 9.3), g)
    box("griffbrett", BOARD, (-0.5, 3.6, 1.0), (0.5, 3.84, 9.3), g)
    box("sattel", PEARL, (-0.5, 3.6, 9.25), (0.5, 3.9, 9.42), g)
    for x0, x1, z0, z1 in ((-0.62, 0.66, 9.4, 9.95), (-0.82, 0.86, 9.9, 11.1), (-0.82, 0.5, 11.05, 11.45), (-0.82, 0.05, 11.4, 11.75)):
        box("kopf", HEAD, (x0, 3.12, z0), (x1, 3.6, z1), g)
    for s in (-1, 1):
        for i in range(3):
            z = 10.05 + i * 0.42
            a, b = sorted((s * 0.82, s * 1.24))
            box("mechanik", CHROME, (a, 3.22, z - 0.12), (b, 3.48, z + 0.14), g)
            box("mechanik", CHROME, (s * 0.45 - 0.1, 3.58, z - 0.1), (s * 0.45 + 0.1, 3.74, z + 0.1), g)

    # Tonabnehmer, Steg, Saiten
    for z in (0.62, -0.55):
        box("rahmen", CHROME, (-0.82, 3.6, z - 0.33), (0.82, 3.78, z + 0.33), g)
        box("tonabnehmer", BLACK, (-0.72, 3.6, z - 0.24), (0.72, 3.86, z + 0.24), g)
    box("steg", CHROME, (-0.72, 3.6, -1.9), (0.72, 3.88, -1.5), g)
    box("saiten", PEARL, (-0.35, 3.9, -1.7), (0.35, 3.96, 9.3), g)

    dx, dz = OBEN[0] - UNTEN[0], OBEN[1] - UNTEN[1]
    winkel, halb = math.degrees(math.atan2(dx, dz)), math.hypot(dx, dz) / 2
    p = h.pivot(c, ((OBEN[0] + UNTEN[0]) / 2, 0, (OBEN[1] + UNTEN[1]) / 2), (0, winkel, 0), name="gurt_punkt")
    box("gurt", STRAP, (-W, -2.62, -halb + 1.0), (W, -2.32, halb), p)
    box("gurt_rueck", STRAP, (-W, 2.3, -halb + 1.0), (W, 2.6, halb), p)
    box("gurt_schnalle", CHROME, (-W - 0.14, -2.78, 2.5), (W + 0.14, -2.34, 3.3), p)
    box("gurt_quer", STRAP, (2.2, -2.55, 0.04), (3.7, 2.55, 0.28))
    box("gurt_huefte", STRAP, (-4.36, -2.64, -9.25), (-2.9, 2.64, -7.8))
