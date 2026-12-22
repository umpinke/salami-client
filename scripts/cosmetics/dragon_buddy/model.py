"""Glücksdrachen-Kumpel: kleiner chinesischer Drache, unten eingerollt, S-förmig aufgerichtet, mit goldener Perle."""

import math

from mathutils import Euler, Vector

RED, BELLY, GOLD, HORN = "#d23a2e", "#f7dc94", "#f6a321", "#f3e6c4"
WHITE, BLACK, MOUTH = "#fffaf0", "#1d1a24", "#7e1c28"
PEARL = "#ffd23c"
C = math.sqrt(0.5)


def build(h):
    c = h.hat("dragon_buddy", {"en_us": "Lucky dragon buddy", "de_de": "Glücksdrachen-Kumpel"}, anchor="shoulder", bob=0.8, sway=10, buddy=True)
    ax, ay, az = h.SHOULDER_ANCHOR  # Boden unter dem Drachen, Mitte

    def at(p):
        return (p[0] + ax, p[1] + ay, p[2] + az)

    def box(name, color, low, high):
        h.box(c, color, at(low), at(high), name=name)

    def both(name, color, low, high):
        """Würfel links (+x) und gespiegelt rechts."""
        box(name + "_l", color, low, high)
        box(name + "_r", color, (-high[0], low[1], low[2]), (-low[0], high[1], high[2]))

    def chain(start, segments, make):
        """Gelenkige Kette: jeder Abschnitt ein eigener Drehpunkt am Ende des vorigen, Länge entlang z."""
        p = Vector(start)
        for i, (rotation, length) in enumerate(segments):
            make(i, lambda: h.pivot(c, at(p), rotation, name="abschnitt"), length)
            p = p + Euler([math.radians(a) for a in rotation], "XYZ").to_matrix() @ Vector((0, 0, length))

    # Rauten: je Blickrichtung ein gemeinsamer, um 45° gedrehter Drehpunkt (zusammen je ein Teil)
    along = h.pivot(c, (ax, ay, az), (45, 0, 0), name="flammen_laengs")
    across = h.pivot(c, (ax, ay, az), (0, 45, 0), name="flammen_quer")

    def flame_x(name, y, z, size, width, x=0.0):
        """Raute, von der Seite gesehen: Mitte (y, z), Kante size."""
        a, b, s = (y + z) * C, (z - y) * C, size / 2
        h.box(c, GOLD, (x - width / 2, a - s, b - s), (x + width / 2, a + s, b + s), parent=along, name=name)

    def flame_y(name, x, z, size, y0, y1):
        """Raute, von vorn gesehen: Mitte (x, z), Kante size."""
        a, b, s = (x - z) * C, (x + z) * C, size / 2
        h.box(c, GOLD, (a - s, y0, b - s), (a + s, y1, b + s), parent=across, name=name)

    # ---- Eingerollter Körper: unten ein achteckiger Ring, darauf eine kleinere Windung
    box("ring_vorn", RED, (-1.3, -1.5, 0.0), (1.4, -0.22, 1.0))
    box("ring_seite", RED, (-1.95, -0.75, 0.06), (1.85, 0.95, 0.95))
    box("ring_hinten", RED, (-0.9, 0.5, 0.12), (0.9, 1.9, 1.05))
    ring = h.pivot(c, at((0, 0.1, 0)), (0, 0, 45), name="ring_ecken")
    h.box(c, RED, (-1.6, -0.6, 0.18), (1.7, 0.7, 0.9), parent=ring, name="ring_ecke")
    h.box(c, RED, (-0.8, -1.35, 0.24), (0.78, 1.82, 0.84), parent=ring, name="ring_ecke")
    box("windung", RED, (-1.4, -0.55, 0.74), (1.35, 1.5, 1.6))

    # ---- Schwanz: verlässt den Ring vorn links und rollt sich außen nach oben
    def tail(i, part, length):
        w = (1.05, 0.85, 0.65)[i]
        h.box(c, RED, (-w / 2, -w / 2, -0.3), (w / 2, w / 2, length), parent=part(), name=f"schwanz{i + 1}")
    chain((1.0, -0.85, 0.6), (((0, 78, 0), 1.35), ((-14, 38, 0), 1.05), ((-14, -4, 0), 0.9)), tail)
    flame_y("quaste", 3.05, 3.0, 1.1, -0.75, 0.0)
    flame_y("quaste_spitze", 2.88, 3.8, 0.75, -0.62, -0.13)

    # ---- Hinterfüße
    both("fuss", RED, (0.35, -2.1, 0.05), (1.25, -1.2, 0.75))
    for x in (0.4, 0.9):
        both("kralle", WHITE, (x, -2.3, 0.11), (x + 0.28, -1.95, 0.38))

    # ---- Rumpf: S-Kurve aus drei Abschnitten
    def trunk(i, part, length):
        w, d = ((1.65, 1.4), (1.55, 1.3), (1.4, 1.25))[i]
        h.box(c, RED, (-w / 2, -d / 2, -0.3), (w / 2, d / 2, length + 0.2), parent=part(), name=f"rumpf{i + 1}")
        if i < 2:
            h.box(c, BELLY, (-w / 2 + 0.25, -d / 2 - 0.13, -0.2), (w / 2 - 0.25, -d / 2 + 0.2, length + 0.05), parent=part(), name=f"bauch{i + 1}")
    chain((0, 1.0, 1.15), (((48, 0, 0), 1.8), ((-42, 0, 0), 1.9), ((48, 0, 0), 1.4)), trunk)

    # ---- Vorderbeinchen, das linke hält die Perle
    for side, turn, length, name in ((1, (87, 0, 15), 1.45, "arm_l"), (-1, (118, 0, -4), 1.2, "arm_r")):
        arm = h.pivot(c, at((side * 0.85, 0.1, 2.95)), turn, name=name)
        h.box(c, RED, (-0.28, -0.3, -0.25), (0.28, 0.3, length), parent=arm, name=name)
    px, py, pz = 1.32, -1.8, 3.1
    box("perle", PEARL, (px - 0.6, py - 0.45, pz - 0.45), (px + 0.6, py + 0.45, pz + 0.45))
    box("perle", PEARL, (px - 0.45, py - 0.6, pz - 0.6), (px + 0.45, py + 0.6, pz + 0.6))

    # ---- Kopf
    box("kopf", RED, (-1.6, -1.95, 4.85), (1.6, 0.55, 7.0))
    box("schnauze", RED, (-1.2, -3.35, 4.95), (1.2, -1.8, 5.65))
    box("nuester", RED, (-1.3, -3.5, 5.3), (1.3, -2.75, 5.9))
    both("nasenloch", MOUTH, (0.5, -3.56, 5.48), (0.95, -3.4, 5.74))
    box("maul", MOUTH, (-1.0, -3.1, 4.67), (1.0, -1.7, 5.05))
    box("kiefer", BELLY, (-1.05, -3.0, 4.35), (1.05, -1.3, 4.75))
    both("zahn", WHITE, (0.75, -3.42, 4.61), (1.06, -3.05, 5.0))
    box("bart", GOLD, (-0.45, -2.85, 3.85), (0.45, -2.3, 4.45))
    both("auge", BLACK, (0.58, -2.1, 5.7), (1.72, -1.05, 6.75))
    both("augenglanz", WHITE, (0.78, -2.17, 6.2), (1.22, -2.0, 6.64))
    both("braue", GOLD, (0.6, -2.25, 6.82), (1.85, -1.2, 7.12))

    # ---- Barthaare
    both("barthaar", GOLD, (1.25, -3.3, 3.85), (1.47, -3.08, 5.55))
    both("barthaar", GOLD, (1.3, -3.36, 3.75), (1.95, -3.14, 3.97))

    # ---- Geweih
    for side, name in ((1, "geweih_l"), (-1, "geweih_r")):
        horn = h.pivot(c, at((side * 0.75, -0.5, 6.85)), (-22, side * 20, 0), name=name)
        h.box(c, HORN, (-0.2, -0.2, 0), (0.2, 0.2, 2.0), parent=horn, name=name)
        h.box(c, HORN, (-0.13, -0.84, 0.75), (0.13, -0.1, 1.07), parent=horn, name=name)
        h.box(c, HORN, (-0.19, -0.92, 0.95), (0.19, -0.54, 1.45), parent=horn, name=name)
        out = sorted((side * 0.1, side * 0.75))
        h.box(c, HORN, (out[0], -0.15, 1.35), (out[1], 0.15, 1.65), parent=horn, name=name)

    # ---- Mähne und Rückenflamme
    box("maehne", GOLD, (-1.67, 0.4, 4.9), (1.67, 0.95, 7.06))
    flame_x("maehne_seite", 0.15, 6.32, 1.05, 3.75)
    flame_x("maehne_seite", 0.35, 5.1, 1.2, 3.9)
    flame_x("maehne_flamme", 0.9, 6.95, 1.05, 1.3)
    flame_x("maehne_flamme", 1.05, 5.95, 1.15, 1.9)
    flame_x("maehne_flamme", 0.95, 4.95, 1.1, 2.3)
    for y, z, size, width in ((1.3, 4.1, 0.85, 0.56), (1.3, 3.25, 0.8, 0.46), (0.75, 2.5, 0.75, 0.56), (1.5, 1.5, 0.85, 0.46)):
        flame_x("flamme", y, z, size, width)
