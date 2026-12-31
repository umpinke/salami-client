"""Mimik-Kumpel: Truhe mit rundem Deckel, die zubeißt – der Edelstein auf der Zunge ist nur der Köder."""

HOLZ, METALL, GLUT, SCHLUND = "#5a2a44", "#2b1a30", "#ff9a3c", "#2a0f1e"
ZAHN, ZUNGE, STEIN = "#f6ead8", "#ff5f93", "#5ff0e8"
AUF = -50  # so weit steht der Deckel offen


def build(h):
    c = h.hat("mimic_buddy", {"en_us": "Mimic Buddy", "de_de": "Mimik-Kumpel"}, anchor="shoulder", scale=0.95, bob=0.4, sway=8, glow=True, buddy=True, reward="shop_mimic_buddy")
    ax, ay, az = h.SHOULDER_ANCHOR
    ax, ay = ax + 0.5, ay + 0.2

    def at(p):
        return p[0] + ax, p[1] + ay, p[2] + az

    def box(name, farbe, a, b):
        h.box(c, farbe, at(a), at(b), name=name)

    # ---- Kasten
    box("kasten", HOLZ, (-2.1, -1.6, 0.6), (2.1, 1.6, 2.5))
    for s in (1, -1):
        x = sorted((s * 1.62, s * 2.24))
        box("ecke_vorn", METALL, (x[0], -1.74, 0.5), (x[1], -1.1, 2.42))
        box("ecke_hinten", METALL, (x[0], 1.1, 0.5), (x[1], 1.74, 2.42))
    # Rand rundum, dazwischen glüht der Boden (Oberseite des Kastens)
    box("rand_lang", METALL, (-2.28, -1.8, 2.36), (2.28, -1.3, 2.86))
    box("rand_lang", METALL, (-2.28, 1.3, 2.36), (2.28, 1.8, 2.86))
    for s in (1, -1):
        x = sorted((s * 1.8, s * 2.27))
        box("rand_kurz", METALL, (x[0], -1.32, 2.37), (x[1], 1.32, 2.85))

    # ---- Krallenfüße
    # ein Drehpunkt um 45 Grad: alle vier zeigen über die Ecken nach außen
    p = h.pivot(c, at((0, 0, 0)), (0, 0, 45), name="fuss")

    def fuss(quer, v, versatz):
        def b(name, farbe, breit, nah, fern, hoch):
            r = sorted((v * nah, v * fern))
            lo, hi = (versatz - breit, r[0]), (versatz + breit, r[1])
            if quer:
                lo, hi = lo[::-1], hi[::-1]
            h.box(c, farbe, (*lo, 0), (*hi, hoch), p, name=name)
        b("fuss", HOLZ, 0.52, 1.3, 2.62, 0.74)
        b("kralle_x" if quer else "kralle_y", ZAHN, 0.47, 2.6, 3.02, 0.4)

    fuss(False, -1, 0.2)
    fuss(True, 1, 0.2)
    fuss(False, 1, -0.2)
    fuss(True, -1, -0.2)

    # ---- Rachen: dunkle Wand mit Augen, leicht zurückgelehnt (fängt Licht), dahinter bis ans Scharnier
    r = h.pivot(c, at((0, -0.35, 2.5)), (-20, 0, 0), name="rachen")
    h.box(c, SCHLUND, (-1.8, 0.0, -0.1), (1.8, 0.4, 2.45), r, name="rachen")
    h.box(c, SCHLUND, (-1.78, 0.4, 0.0), (1.78, 1.2, 1.35), r, name="rachen_b")
    for s, n in ((1, "auge_l"), (-1, "auge_r")):
        x = sorted((s * 0.27, s * 1.62))
        h.box(c, GLUT, (x[0], -0.06, 0.92), (x[1], 0.1, 2.12), r, name=n)

    # ---- untere Zähne
    box("zahn_unten", ZAHN, (-2.12, -1.66, 2.84), (2.12, -1.46, 4.0))
    for s in (1, -1):
        x = sorted((s * 1.95, s * 2.1))
        box("zahn_seite", ZAHN, (x[0], -1.4, 2.83), (x[1], 0.6, 3.5))

    # ---- Deckel: halbe Tonne am Scharnier
    d = h.pivot(c, at((0, 1.65, 2.86)), (AUF, 3, 0), name="deckel")
    h.box(c, METALL, (-2.28, -3.5, 0.0), (2.28, 0.1, 0.45), d, name="deckelrand")
    h.box(c, HOLZ, (-2.1, -3.36, 0.44), (2.1, -0.04, 0.8), d, name="deckel_holz")
    h.box(c, HOLZ, (-2.06, -2.55, 0.8), (2.06, -0.85, 1.64), d, name="deckel_holz")
    vorn = h.pivot(c, (0, -2.95, 1.2), (45, 0, 0), d, name="daube")
    hinten = h.pivot(c, (0, -0.45, 1.2), (-45, 0, 0), d, name="daube")
    for p, n in ((vorn, "daube_v"), (hinten, "daube_h")):
        h.box(c, HOLZ, (-2.08, -0.6, -0.75), (2.08, 0.6, 0), p, name=n)
        for x in (-1.75, 1.15):
            h.box(c, METALL, (x, -0.66, -0.7), (x + 0.6, 0.66, 0.12), p, name="band")
    for x in (-1.75, 1.15):
        h.box(c, METALL, (x, -2.6, 0.85), (x + 0.6, -0.8, 1.76), d, name="band")
    # Schloss wie eine Nase
    h.box(c, METALL, (-0.55, -3.72, -0.25), (0.55, -3.45, 0.85), d, name="schloss")
    # obere Zähne
    h.box(c, ZAHN, (-2.12, -3.36, -1.2), (2.12, -3.16, 0.02), d, name="zahn_oben")
    for s in (1, -1):
        x = sorted((s * 1.95, s * 2.1))
        h.box(c, ZAHN, (x[0], -3.1, -0.7), (x[1], -1.1, 0.02), d, name="zahn_seite_o")

    # ---- Scharniere hinten
    for x in (-1.45, 0.75):
        box("scharnier", METALL, (x, 1.6, 1.0), (x + 0.7, 1.86, 2.5))
        box("bolzen", METALL, (x - 0.1, 1.62, 2.55), (x + 0.8, 2.12, 3.05))

    # ---- Zunge: über den Rand, hinunter, vorn zur Schale hochgebogen
    z1 = h.pivot(c, at((0.1, -0.4, 3.05)), (8, 0, 0), name="zunge")
    h.box(c, ZUNGE, (-0.85, -1.75, -0.15), (0.85, 0.3, 0.2), z1, name="zunge_a")
    z2 = h.pivot(c, (0, -1.7, 0.0), (62, 0, 0), z1, name="zunge")
    h.box(c, ZUNGE, (-0.83, -1.75, -0.17), (0.83, 0.1, 0.17), z2, name="zunge_b")
    z3 = h.pivot(c, (0, -1.65, 0.0), (-62, 4, 0), z2, name="zunge")
    h.box(c, ZUNGE, (-0.85, -1.5, -0.16), (0.85, 0.1, 0.18), z3, name="zunge_c")
    h.box(c, ZUNGE, (-0.55, -1.85, -0.13), (0.55, -1.48, 0.21), z3, name="zunge_c")
    # ---- Köder: zwei Würfel auf der Spitze, gegeneinander verdreht – oben eine Pyramide aus sechs Facetten
    for dreh, k in ((35, 0.55), (95, 0.52)):
        g = h.pivot(c, at((0.1, -3.42, 2.02)), (45, -35.26, dreh), name="stein")
        h.box(c, STEIN, (-k, -k, -k), (k, k, k), g, name="stein")
