"""Schattengeist-Kumpel: rundlicher Kapuzengeist mit wabernden Zipfeln, der eine kleine Seelenlaterne hält."""

CLOTH, SLEEVE, WISP = "#5b4596", "#6d53ae", "#7f62c6"
HEM, VOID = "#8a68d0", "#120e1e"
EYE, GLINT = "#d3b2ff", "#fdf8ff"
METAL, LIGHT, SHARD = "#d9b65c", "#7cf0dc", "#a583f0"
LOWEST = 0.51  # so hoch läge der tiefste Punkt (Schweif) sonst über dem Boden


def build(h):
    c = h.hat("spirit_buddy", {"en_us": "Shadow spirit buddy", "de_de": "Schattengeist-Kumpel"}, anchor="shoulder", glow=True, bob=1.2, sway=14, buddy=True)
    ax, ay, az = h.SHOULDER_ANCHOR  # Boden unter dem Geist, Mitte
    az -= LOWEST

    def at(p):
        return (p[0] + ax, p[1] + ay, p[2] + az)

    def box(name, color, low, high, parent=None):
        """Ohne Drehpunkt ab dem Ankerpunkt gemessen."""
        if parent is None:
            low, high = at(low), at(high)
        h.box(c, color, low, high, parent=parent, name=name)

    def both(name, color, low, high):
        """Würfel links (+x) und gespiegelt rechts."""
        box(name + "_l", color, low, high)
        box(name + "_r", color, (-high[0], low[1], low[2]), (-low[0], high[1], high[2]))

    # ---- Kapuzenkopf: ineinander steckende Würfel, damit er rund wirkt
    box("kopf", CLOTH, (-1.95, -1.35, 3.6), (1.95, 1.5, 5.95))
    box("kopf_hinten", CLOTH, (-1.5, -1.25, 3.4), (1.5, 1.95, 5.63))
    box("kopf_oben", CLOTH, (-1.45, -1.4, 5.7), (1.45, 1.3, 6.5))

    # Gesicht: Schwärze in der Kapuzenöffnung, Rand ringsum
    box("leere", VOID, (-1.44, -1.6, 3.5), (1.44, -1.2, 5.8))
    both("rand_seite", HEM, (1.42, -1.9, 3.65), (1.84, -1.16, 5.5))
    both("rand_ecke", HEM, (1.0, -1.96, 5.3), (1.64, -1.09, 5.85))
    box("rand_oben", HEM, (-1.15, -2.04, 5.6), (1.15, -1.27, 6.1))
    box("rand_unten", HEM, (-1.56, -1.84, 3.3), (1.56, -1.02, 3.72))

    # Augen: hoher und breiter Würfel ineinander, damit sie oval wirken
    both("auge", EYE, (0.4, -1.71, 3.95), (1.0, -1.5, 5.3))
    both("auge_breit", EYE, (0.26, -1.77, 4.15), (1.14, -1.44, 5.1))
    both("augenglanz", GLINT, (0.36, -1.83, 4.6), (0.67, -1.67, 4.95))

    # ---- Kapuzenspitze, fällt nach hinten und zur Außenseite (vom Kopf des Spielers weg)
    tip = h.pivot(c, at((0, 0.1, 6.3)), (-14, 8, 0), name="spitze1")
    box("spitze1", CLOTH, (-1.0, -1.0, -0.3), (1.0, 1.0, 0.75), tip)
    tip2 = h.pivot(c, (0, 0.1, 0.65), (-26, 24, 0), tip, name="spitze2")
    box("spitze2", CLOTH, (-0.6, -0.6, -0.3), (0.6, 0.6, 0.85), tip2)
    tip3 = h.pivot(c, (0, 0.0, 0.7), (-30, 48, 0), tip2, name="spitze3")
    box("spitze3", CLOTH, (-0.34, -0.34, -0.2), (0.33, 0.33, 1.2), tip3)

    # ---- Rumpf, nach unten schmaler
    box("rumpf", CLOTH, (-1.45, -1.1, 2.1), (1.45, 1.25, 3.7))
    box("rumpf_breit", CLOTH, (-1.68, -0.85, 2.3), (1.68, 1.0, 3.35))

    box("rumpf_unten", CLOTH, (-1.2, -0.92, 1.45), (1.2, 0.95, 2.2))

    # ---- Großer Schweif: weht nach hinten außen und rollt sich am Ende hoch
    tail = h.pivot(c, at((0.1, 0.2, 2.4)), (24, -30, 0), name="schweif1")
    box("schweif1", CLOTH, (-0.95, -0.85, -1.25), (0.95, 0.85, 0.2), tail)
    tail2 = h.pivot(c, (0, 0.05, -1.05), (26, -36, 0), tail, name="schweif2")
    box("schweif2", CLOTH, (-0.62, -0.56, -1.2), (0.62, 0.56, 0.2), tail2)
    tail3 = h.pivot(c, (0, 0.05, -1.05), (44, -44, 0), tail2, name="schweif3")
    box("schweif3", WISP, (-0.36, -0.34, -0.8), (0.36, 0.34, 0.2), tail3)
    for low, high in (  # ausgefranstes Ende: drei Strähnen, kein hohles Rohr
        ((-0.31, -0.29, -1.3), (-0.05, 0.03, -0.3)),
        ((0.05, -0.12, -1.08), (0.31, 0.29, -0.3)),
        ((-0.25, 0.08, -0.98), (0.0, 0.3, -0.35)),
    ):
        box("schweif3", WISP, low, high, tail3)

    # ---- Drei kleine Zipfel am Saum
    for name, spot, turn, w, d, l1, l2 in (
        ("zipfel_vl", (0.75, -0.5, 2.4), (-12, -24, 0), 1.5, 0.95, 1.0, 1.65),
        ("zipfel_vr", (-0.62, -0.52, 2.4), (-16, 17, 0), 1.6, 0.9, 1.2, 1.85),
        ("zipfel_hr", (-0.7, 0.6, 2.4), (26, 20, 0), 1.4, 1.0, 1.1, 1.8),
    ):
        p = h.pivot(c, at(spot), turn, name=name)
        box(name, CLOTH, (-w / 2, -d / 2, -l1), (w / 2, d / 2, 0.2), p)
        box(name + "_ende", CLOTH, (-w * 0.27, -d * 0.27, -l2), (w * 0.27, d * 0.27, -l1 + 0.2), p)

    # ---- Ärmchen halten die Laterne
    for side, name in ((1, "arm_l"), (-1, "arm_r")):
        p = h.pivot(c, at((side * 1.4, -0.6, 2.95)), (106, 0, -side * 22), name=name)
        box(name, SLEEVE, (-0.4, -0.42, -0.35), (0.4, 0.42, 1.6), p)

    # ---- Seelenlaterne
    y, z = -2.05, 1.3
    box("laterne_boden", METAL, (-0.66, y - 0.66, z), (0.66, y + 0.66, z + 0.24))
    box("laterne_licht", LIGHT, (-0.52, y - 0.52, z + 0.15), (0.52, y + 0.52, z + 1.2))
    box("laterne_dach", METAL, (-0.72, y - 0.72, z + 1.1), (0.72, y + 0.72, z + 1.36))
    box("laterne_kappe", METAL, (-0.36, y - 0.36, z + 1.3), (0.36, y + 0.36, z + 1.62))

    # ---- Schwebende Splitter
    for i, (spot, turn, s, l) in enumerate((
        ((2.75, -0.9, 5.6), (12, 24, 45), 0.27, 0.65),
        ((2.6, 2.0, 4.1), (-14, -20, 45), 0.22, 0.5),
        ((-1.35, 2.75, 5.3), (-16, 18, 45), 0.25, 0.6),
    ), 1):
        p = h.pivot(c, at(spot), turn, name="splitter")
        box(f"splitter{i}", SHARD, (-s, -s, -l * 0.6), (s, s, l * 0.6), p)
        box(f"splitter{i}", SHARD, (-s * 0.55, -s * 0.55, -l), (s * 0.55, s * 0.55, l), p)
