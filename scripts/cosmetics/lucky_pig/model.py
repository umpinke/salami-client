"""Glücksschwein: rundes Ferkel mit Kleeblatt am Ohr, Partyhut aus Salami und Ringelschwanz."""
ROSA, HELL, DUNKEL, KLEE, WURST = "#f2a0a8", "#fbc4c6", "#d97a88", "#4f9d4a", "#b8323a"


def build(h):
    c = h.hat("lucky_pig", {"en_us": "Lucky pig", "de_de": "Glücksschwein"}, anchor="shoulder", scale=0.85, bob=0.5, sway=6, buddy=True, reward="silvester_lucky_pig")
    ax, ay, az = h.SHOULDER_ANCHOR

    def at(p):
        return p[0] + ax, p[1] + ay, p[2] + az

    def box(name, farbe, a, b, eltern=None):
        h.box(c, farbe, *((a, b) if eltern else (at(a), at(b))), eltern, name=name)

    box("rumpf", ROSA, (-1.9, -1.7, 0.9), (1.9, 2.5, 4.3))
    box("rumpf_rund", ROSA, (-2.2, -1.3, 1.3), (2.2, 2.1, 3.9))
    for x in (-1.2, 1.2):
        for y in (-1.0, 1.7):
            box("bein", ROSA, (x - 0.55, y - 0.55, 0), (x + 0.55, y + 0.55, 1.2))
    k = h.pivot(c, at((0, -1.7, 4.0)), (6, 0, 4), name="kopf")
    box("kopf", ROSA, (-1.9, -2.2, -1.4), (1.9, 0.9, 1.9), k)
    box("backe", ROSA, (-2.15, -1.7, -1.1), (2.15, 0.5, 1.4), k)
    box("ruessel", HELL, (-0.95, -2.95, -0.75), (0.95, -2.1, 0.5), k)
    for s in (-1, 1):
        o = h.pivot(c, (s * 1.35, -0.7, 1.7), (-25, s * 18, 0), k, name="ohr")
        box("ohr", DUNKEL, (-0.6, -0.25, 0), (0.6, 0.25, 1.3), o)
    # Partyhut
    p = h.pivot(c, (0, -0.4, 1.85), (-6, -10, 0), k, name="hut")
    for i, (r, name, farbe) in enumerate(((1.15, "wurst", WURST), (0.8, "creme", "#f6e3cf"), (0.45, "wurst", WURST))):
        box(name, farbe, (-r, -r, i * 0.8), (r, r, i * 0.8 + 0.8), p)
    box("bommel", "#ffb35c", (-0.4, -0.4, 2.3), (0.4, 0.4, 3.1), p)
    # vierblättriges Kleeblatt im Maul
    b = h.pivot(c, (1.0, -2.75, -0.75), (0, 35, 0), k, name="klee")
    box("klee_stiel", "#2f7236", (-0.1, -0.1, 0), (0.1, 0.1, 1.0), b)
    box("klee", KLEE, (-0.8, -0.1, 0.6), (0.8, 0.1, 2.2), b)
    # Ringelschwanz
    box("schwanz", DUNKEL, (-0.2, 2.4, 3.0), (0.2, 3.2, 3.4))
    box("schwanz", DUNKEL, (-0.2, 2.9, 3.3), (0.2, 3.3, 4.1))
    box("schwanz", DUNKEL, (-0.2, 2.5, 3.8), (0.6, 3.1, 4.2))
