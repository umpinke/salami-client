"""Runenkreis: leicht gekippter, dünner Ring, fünf Runentafeln außen herum, Kristall in der Mitte."""

import math

from mathutils import Euler, Vector

RING, NODE = "#8a5fd6", "#d9b65c"
STONE, RIM = "#4b3b7d", "#b98cff"
CRYSTAL, CORE, SHARD = "#a87bf2", "#e6d2ff", "#c9a2ff"

CENTER = (0.0, 0.0, 12.8)
RADIUS = 5.0    # Ringmitte bis zur Mitte einer Seite
CRYSTAL_AT = (0.0, 0.0, 13.0)
ORBIT = 6.75    # Abstand der Tafeln von der Mitte
#          Name, Richtung (0 = vorn, + = links), Höhe, Neigung nach außen, Schräglage
TABLETS = (("vorn_l", 36, 0.4, -13, 9), ("vorn_r", -36, -0.2, 10, 7),
           ("seite_l", 108, -0.4, 14, -9), ("seite_r", -108, 0.55, -12, -11), ("hinten", 180, 0.2, 12, 8))
#          Richtung, Abstand, Höhe, halbe Kante
SHARDS = ((0, 6.7, -0.7, 0.36), (8, 6.2, 1.5, 0.22), (72, 6.9, 1.7, 0.34), (-72, 6.9, -1.2, 0.36),
          (-64, 6.3, 1.4, 0.22), (144, 6.8, -1.1, 0.3), (-144, 6.8, 1.6, 0.36), (150, 6.4, 1.6, 0.22))


def around(radius, angle, z=0.0):
    a = math.radians(angle)
    return radius * math.sin(a), -radius * math.cos(a), z


def build(h):
    c = h.hat("rune_halo", {"en_us": "Rune halo", "de_de": "Runenkreis"}, anchor="head", glow=True, bob=0.6, sway=20)

    circle = h.pivot(c, CENTER, (5, -4, 0), name="kreis")

    # ---- achteckiger Ring: vier Seiten gerade, vier um 45° gedreht (etwas flacher, damit nichts flimmert)
    diagonal = h.pivot(c, (0, 0, 0), (0, 0, 45), circle, name="ring_schraeg")
    half = RADIUS * math.tan(math.radians(22.5))
    for parent, thick, high in ((circle, 0.25, 0.25), (diagonal, 0.19, 0.19)):
        for s in (-1, 1):
            r = s * RADIUS
            h.box(c, RING, (-half, r - thick, -high), (half, r + thick, high), parent, name="ring")
            h.box(c, RING, (r - thick, -half, -high), (r + thick, half, high), parent, name="ring")
    for sx in (-1, 1):
        for sy in (-1, 1):
            for x, y in ((half, RADIUS), (RADIUS, half)):
                x, y = x * sx, y * sy
                h.box(c, NODE, (x - 0.38, y - 0.38, -0.38), (x + 0.38, y + 0.38, 0.38), circle, name="ring_knoten")

    # ---- Runentafeln
    for name, angle, z, lean, roll in TABLETS:
        p = h.pivot(c, around(ORBIT, angle, z), (lean, roll, angle), circle, name="tafel_punkt")
        h.box(c, STONE, (-1.1, -0.27, -1.5), (1.1, 0.27, 1.5), p, name=f"tafel_{name}")
        h.box(c, STONE, (-0.62, -0.21, 1.45), (0.62, 0.21, 2.0), p, name="tafel_kappe")
        h.box(c, STONE, (-0.62, -0.21, -2.0), (0.62, 0.21, -1.45), p, name="tafel_fuss")
        h.box(c, RIM, (-1.27, -0.11, -1.67), (1.27, 0.11, 1.67), p, name="tafel_rand")

    # ---- Kristall: steht aufrecht über Eck, oben länger als unten, helle Spitzen, der lange Schaft trägt die Textur
    k = h.pivot(c, CRYSTAL_AT, (0, 0, 45), name="kristall_punkt")
    for name, color, w, low, high in (
            ("kristall_mitte", CRYSTAL, 0.84, -0.95, 1.3),
            ("kristall_oben", CRYSTAL, 0.57, 1.25, 2.15), ("kristall_unten", CRYSTAL, 0.57, -1.6, -0.9),
            ("kristall_spitze_oben", CORE, 0.28, 2.1, 3.05), ("kristall_spitze_unten", CORE, 0.28, -2.3, -1.55)):
        h.box(c, color, (-w, -w, low), (w, w, high), k, name=name)

    # ---- Splitter zwischen den Tafeln, alle an einem Drehpunkt (ein Teil), auf die Spitze gestellt
    turned = (45, 35.26, 0)
    back = Euler([math.radians(a) for a in turned], "XYZ").to_matrix().transposed()
    p = h.pivot(c, (0, 0, 0), turned, circle, name="splitter_punkt")
    for angle, r, z, size in SHARDS:
        at, half_size = back @ Vector(around(r, angle, z)), Vector((size, size, size))
        h.box(c, SHARD, at - half_size, at + half_size, p, name="splitter")
