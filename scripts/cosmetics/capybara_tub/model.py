"""Capybara im Badezuber: sitzt bis zum Kinn im heißen Wasser, Handtuch und Mandarine auf dem Kopf, und lässt sich durch nichts stören."""
import math

FELL, SCHNAUZE, HOLZ, REIF = "#c98d50", "#83512f", "#9c4a2a", "#5a2024"
WASSER, TUCH, MANDARINE, BLATT = "#35d6c8", "#ffe9d6", "#ff9a2e", "#4f9a3a"
ENTE, SCHNABEL, SCHILD = "#ffd23f", "#ff7a2a", "#e6b27a"
SCHAUM, KRALLE, DUNKEL = "#fff4e8", "#6b3f26", "#2a120f"

R = 3.25          # Zuber außen
WAND = 0.42       # Dicke der Dauben
SPIEGEL = 3.08    # Wasserspiegel
MITTE = (1.3, 0.1)  # neben dem Kopf des Spielers


def build(h):
    c = h.hat("capybara_tub", {"en_us": "Hot Tub Capybara", "de_de": "Capybara im Badezuber"}, anchor="shoulder", scale=0.86, bob=0.6, sway=5, buddy=True, reward="shop_capybara_tub")
    ax, ay, az = h.SHOULDER_ANCHOR
    ax, ay = ax + MITTE[0], ay + MITTE[1]

    def at(p):
        return p[0] + ax, p[1] + ay, p[2] + az

    def box(name, farbe, a, b):
        h.box(c, farbe, at(a), at(b), name=name)

    # ---- Zuber: zwölf Dauben in drei gedrehten Kreuzen (das erste ungedreht, spart einen Drehpunkt)
    t15 = math.tan(math.radians(15))
    t, innen = R * t15, R - WAND
    # Höhe je Daube (vorn, hinten, rechts, links im gedrehten Kreuz): vorn niedriger, dort schwappt es über
    HOCH = (((-1, 2.97), (1, 3.36)), ((-1, 3.28), (1, 3.3))), (((-1, 3.2), (1, 3.28)), ((-1, 3.4), (1, 3.26))), (((-1, 3.38), (1, 3.42)), ((-1, 3.14), (1, 3.4)))
    for i in range(3):
        p = h.pivot(c, at((0, 0, 0)), (0, 0, 30 * i), name="zuber") if i else None

        def b(name, farbe, u, o):
            h.box(c, farbe, at(u) if p is None else u, at(o) if p is None else o, p, name=name)

        for s, hoch in HOCH[i][0]:
            y = sorted((s * innen, s * R))
            b("daube_y", HOLZ, (-t, y[0], 0), (t, y[1], hoch))
        for s, hoch in HOCH[i][1]:
            x = sorted((s * innen, s * R))
            b("daube_x", HOLZ, (x[0], -t, 0), (x[1], t, hoch))
        d, r = 0.013 * i, R + 0.15
        q = r * t15
        for z in (0.5, 1.98):
            b("reif", REIF, (-q, -r, z + d), (q, r, z + 0.46 + d))
            b("reif", REIF, (-r, -q, z + d), (r, q, z + 0.46 + d))
        if i == 2:  # zweiter, kürzerer Schwall links vorn
            b("schwall_x", WASSER, (-R - 0.2, -0.62, 2.2), (-innen + 0.1, 0.62, 3.22))
    box("boden", HOLZ, (-2.84, -1.55, -0.03), (2.84, 1.55, 0.2))
    box("boden", HOLZ, (-1.55, -2.84, -0.06), (1.55, 2.84, 0.2))
    box("boden", HOLZ, (-2.1, -2.1, -0.09), (2.1, 2.1, 0.2))
    w = 2.84  # zusammen mit der Maske in texture.py: füllt das Zwölfeck und sticht nirgends durch den Rand
    box("wasser", WASSER, (-w, -w, SPIEGEL - 0.12), (w, w, SPIEGEL))
    box("schwall_y", WASSER, (-0.86, -R - 0.21, 1.62), (0.86, -innen + 0.25, SPIEGEL + 0.05))

    # ---- Schaum: flache Kissen, je zwei versetzte Lagen
    for x, y, a, b_ in ((1.95, 1.55, 0.6, 0.5), (-1.45, 2.0, 0.65, 0.45), (-2.3, 0.3, 0.4, 0.5)):
        box("schaum", SCHAUM, (x - a, y - b_, 3.0), (x + a, y + b_, 3.26))
        box("schaum", SCHAUM, (x - a + 0.28, y - b_ + 0.06, 3.26), (x + a - 0.06, y + b_ - 0.26, 3.48))

    # ---- Kopf: ein Ziegel, das Kinn liegt auf dem Wasser
    k = h.pivot(c, at((0.0, 0.3, 3.0)), (0, 0, 7), name="kopf")

    def kopf(name, farbe, u, o, eltern=k):
        h.box(c, farbe, u, o, eltern, name=name)

    kopf("kopf", FELL, (-1.6, -2.0, 0.0), (1.6, 1.3, 3.2))
    kopf("schnauze", "#a86f45", (-1.2, -3.1, 0.22), (1.2, -1.95, 1.82))
    for s in (1, -1):
        x = sorted((s * 1.2, s * 1.84))
        kopf("ohr", KRALLE, (x[0], 0.5, 2.85), (x[1], 1.02, 3.7))
        kopf("ohr_innen", "#d98a68", (x[0] + 0.17, 0.44, 3.02), (x[1] - 0.17, 0.52, 3.5))

    # Handtuch, zwei Lagen
    kopf("tuch", TUCH, (-1.25, -1.3, 3.2), (1.2, 0.95, 3.52))
    kopf("tuch", TUCH, (-1.12, -1.17, 3.52), (1.14, 0.85, 3.84))
    # Mandarine
    m = (0.05, -0.15)
    kopf("frucht", MANDARINE, (m[0] - 0.95, m[1] - 0.95, 4.04), (m[0] + 0.95, m[1] + 0.95, 5.1))
    kopf("frucht", MANDARINE, (m[0] - 0.7, m[1] - 0.7, 3.84), (m[0] + 0.7, m[1] + 0.7, 5.34))
    b = h.pivot(c, (m[0], m[1], 5.44), (38, -14, -20), k, name="blatt")
    kopf("blatt", BLATT, (0.02, -0.42, 0), (1.27, 0.42, 0.08), b)
    kopf("stiel", KRALLE, (m[0] - 0.14, m[1] - 0.14, 5.3), (m[0] + 0.14, m[1] + 0.14, 5.64))

    # ---- Hinterfuß: Ferse auf dem Rand, Sohle nach außen, Zehen in die Luft
    f = h.pivot(c, at((2.6, -1.75, 3.42)), (0, -14, -48), name="fuss")
    h.box(c, FELL, (-1.3, -0.48, -0.1), (0.5, 0.48, 0.66), f, name="fuss")
    h.box(c, FELL, (0.45, -0.78, -0.55), (0.95, 0.78, 0.95), f, name="fuss")
    for y, z in ((-0.54, 1.2), (0, 1.34), (0.54, 1.2)):
        h.box(c, KRALLE, (0.42, y - 0.2, 0.85), (1.05, y + 0.2, z), f, name="zehe")

    # ---- Quietscheente
    x, y = -2.05, -1.15
    box("ente", ENTE, (x - 0.42, y - 0.4, SPIEGEL - 0.05), (x + 0.42, y + 0.7, 3.74))
    box("ente", ENTE, (x - 0.36, y - 0.56, 3.74), (x + 0.36, y + 0.16, 4.42))
    box("ente_auge", DUNKEL, (x - 0.4, y - 0.4, 4.06), (x + 0.4, y - 0.2, 4.26))
    box("schnabel", SCHNABEL, (x - 0.22, y - 0.86, 3.84), (x + 0.22, y - 0.56, 4.06))

    # ---- Türschild hinten an einem Nagel, die Schnur ist mit aufs Bild gemalt
    s = h.pivot(c, at((0, R + 0.2, 3.15)), (0, 5, 0), name="schild")
    h.box(c, SCHILD, (-1.6, 0, -2.6), (1.6, 0.16, 0), s, name="schild")

    # ---- Dampf: übereck gestellt, so sieht man jeden Kringel aus jeder Richtung
    for x, y, z, quer in ((-2.2, 1.2, 3.7, 0), (2.35, 0.75, 4.1, 1), (1.9, 2.1, 3.5, 0)):
        d = h.pivot(c, at((0, 0, 0)), (0, 0, 45), name="dampf") if quer == 0 and x < 0 else d
        u, v = (x + y) * math.sqrt(0.5), (y - x) * math.sqrt(0.5)
        q = (0.625, 0.05) if not quer else (0.05, 0.625)
        h.box(c, TUCH, (u - q[0], v - q[1], z), (u + q[0], v + q[1], z + 2.75), d, name="dampf")
