"""Axolotl-Kumpel: rosa, mit leuchtenden Kiemen, hält eine Scheibe Salami."""
HAUT, BAUCH, KIEME, FLOSSE = "#f79ac0", "#ffd3e2", "#e8307e", "#ff6fa6"
SALAMI = "#b8323a"


def build(h):
    c = h.hat("axolotl_buddy", {"en_us": "Axolotl Buddy", "de_de": "Axolotl-Kumpel"}, anchor="shoulder", scale=0.86, bob=0.5, sway=9, buddy=True, reward="shop_axolotl_buddy")
    ax, ay, az = h.SHOULDER_ANCHOR

    def at(p):
        return p[0] + ax, p[1] + ay, p[2] + az

    def box(name, farbe, a, b):
        h.box(c, farbe, at(a), at(b), name=name)

    # sitzt aufrecht: Bauch, Kopf, Schwanz nach hinten hoch
    box("rumpf", HAUT, (-1.25, -0.9, 0.35), (1.25, 1.2, 3.1))
    box("po", HAUT, (-1.45, -0.6, 0.0), (1.45, 1.6, 1.5))
    box("bauch", BAUCH, (-0.85, -1.05, 0.45), (0.85, -0.85, 2.9))
    box("kopf", HAUT, (-2.3, -1.95, 2.9), (2.3, 1.35, 5.75))
    box("schnauze", HAUT, (-1.75, -2.25, 3.05), (1.75, -1.9, 4.45))
    box("kamm", FLOSSE, (-0.2, -1.0, 5.7), (0.2, 1.6, 6.35))
    # Kiemen: je Seite drei Federn
    for s, tag in ((1, "l"), (-1, "r")):
        for z, winkel, lang in ((5.25, 38, 2.5), (4.4, 72, 2.7), (3.55, 104, 2.2)):
            p = h.pivot(c, at((s * 2.1, 0.35, z)), (0, s * winkel, s * (16 if s > 0 else 58)), name="kieme")
            h.box(c, KIEME, (-0.24, -0.2, 0), (0.24, 0.2, lang), p, name="kieme_stiel")
            h.box(c, FLOSSE, (-0.72, -0.07, 0.5), (0.72, 0.07, lang + 0.35), p, name="kieme_feder")
        fuss = sorted((s * 0.55, s * 1.6))
        box("fuss", FLOSSE, (fuss[0], -1.65, 0.0), (fuss[1], -0.4, 0.55))
        arm = h.pivot(c, at((s * 1.2, -0.75, 2.45)), (62, 0, s * 22), name="arm")
        h.box(c, HAUT, (-0.32, -0.32, -0.2), (0.32, 0.32, 1.45), arm, name="arm")
    # Salamischeibe: rund (Textur) vor dem Bauch
    scheibe = h.pivot(c, at((0, -2.3, 1.75)), (0, 0, 0), name="scheibe")
    h.box(c, SALAMI, (-1.3, -0.16, -1.3), (1.3, 0.16, 1.3), scheibe, name="salami")
    # Schwanz mit Flosse
    p = h.pivot(c, at((0, 1.4, 0.7)), (-58, 0, 0), name="schwanz")
    h.box(c, HAUT, (-0.55, -0.5, -0.2), (0.55, 0.5, 1.9), p, name="schwanz")
    q = h.pivot(c, (0, 0, 1.7), (34, 0, 0), p, name="schwanz")
    h.box(c, HAUT, (-0.36, -0.36, -0.2), (0.36, 0.36, 2.1), q, name="schwanz")
    h.box(c, FLOSSE, (-0.09, -1.0, -0.3), (0.09, 1.0, 2.9), q, name="flosse")
