"""Zerberus-Welpe: pummeliger Höllenwelpe im Sitzen. Ein Kopf schläft, einer knurrt, einer hechelt; der Schwanz brennt."""

FELL, BAUCH, PFOTE, MASKE = "#47293f", "#d68c64", "#e8a072", "#e8a072"
GLUT, FLAMME, ZUNGE, ZAHN, BAND, BLASE = "#ff5a2a", "#ffb04a", "#ff7fa0", "#f4e6d8", "#8a1f3a", "#ffd8c4"


def build(h):
    c = h.hat("cerberus_pup", {"en_us": "Cerberus Pup", "de_de": "Zerberus-Welpe"}, anchor="shoulder", scale=0.84, glow=True, bob=0.4, sway=7, buddy=True, reward="shop_cerberus_pup")
    ax, ay, az = h.SHOULDER_ANCHOR
    ax += 1.42  # etwas nach außen: der schlafende Kopf soll nicht im Spielerkopf stecken

    def at(p):
        return p[0] + ax, p[1] + ay, p[2] + az

    def box(name, farbe, a, b):
        h.box(c, farbe, at(a), at(b), name=name)

    def beide(name, farbe, a, b):
        box(name, farbe, a, b)
        box(name, farbe, (-b[0], a[1], a[2]), (-a[0], b[1], b[2]))

    # ---- Körper: breiter runder Po, oben schmal; Schenkel, heller Bauch, dicke Vorderbeine eng davor
    box("po", FELL, (-1.95, -0.7, 0.12), (1.95, 1.35, 1.5))
    box("po", FELL, (-1.5, -0.75, 1.5), (1.5, 1.15, 2.4))
    box("rumpf", FELL, (-1.15, -0.85, 2.35), (1.15, 0.95, 4.7))
    beide("schenkel", FELL, (1.2, -1.2, 0.2), (2.08, 0.35, 1.4))
    box("bauch", BAUCH, (-1.08, -1.16, 1.7), (1.08, -0.8, 2.95))
    box("bauch", BAUCH, (-1.42, -1.42, 0.25), (1.42, -0.65, 2.02))
    beide("bein", FELL, (0.11, -1.75, 0.2), (0.76, -1.3, 1.45))
    beide("pfote", PFOTE, (0.05, -2.15, 0.0), (0.85, -1.2, 0.6))
    beide("fuss", FELL, (0.98, -2.05, 0.0), (2.04, -1.1, 0.95))
    # Hälse der beiden äußeren Köpfe
    box("rumpf", FELL, (1.1, -0.3, 3.2), (2.25, 0.8, 4.5))
    box("rumpf", FELL, (-1.95, -0.3, 2.95), (-1.1, 0.7, 4.2))
    # schräger Rücken, darauf ein Glutriss vom Nacken bis zum Po
    r = h.pivot(c, at((0, 1.8, 0.2)), (12, 0, 0), name="ruecken")
    h.box(c, FELL, (-1.3, -0.7, 0), (1.3, 0, 2.75), r, name="ruecken")
    for x, z, breit, hoch in ((0.36, 0.4, 0.24, 0.45), (0.1, 0.85, 0.36, 0.4), (-0.18, 1.25, 0.34, 0.45), (0.04, 1.7, 0.36, 0.4), (0.32, 2.1, 0.26, 0.55), (0.16, 3.44, 0.36, 0.38), (-0.1, 3.82, 0.24, 0.45)):
        h.box(c, GLUT, (x - breit / 2, -0.1, z), (x + breit / 2, 0.06, z + hoch), r, name="riss")
    # ---- ein Halsband für alle drei
    box("band", BAND, (-1.36, -1.32, 2.9), (1.36, 1.15, 3.45))
    for x in (-0.72, 0.72):
        box("stachel", ZAHN, (x - 0.18, -1.72, 3.0), (x + 0.18, -1.27, 3.35))
    for x in (-0.9, 0, 0.9):
        box("stachel", ZAHN, (x - 0.18, 1.1, 3.0), (x + 0.18, 1.55, 3.35))
    box("marke", BAND, (-0.42, -1.52, 2.14), (0.42, -1.37, 3.0))

    def kopf(tag, ort, dreh, w, ohren, nase, rand=1.625):
        k = h.pivot(c, at(ort), dreh, name="kopf_" + tag)

        def kb(name, farbe, a, b):
            h.box(c, farbe, a, b, k, name=name + "_" + tag)

        kb("schaedel", FELL, (-w, -1.1, 0), (w, 0.9, 2.15))
        kb("schnauze", MASKE, (-0.6, -1.65, nase), (0.6, -1.05, nase + 0.66))
        kb("strubbel", FELL, (-rand, 0.0, -0.05), (rand, 0.16, 2.7))
        for s, stufen in zip((-1, 1), ohren):
            for i, (x, z, b, hoch, tief, *y) in enumerate(stufen):
                y = y[0] if y else -0.35
                name = "glut" if i == len(stufen) - 1 else "ohr"
                kb(name, GLUT if name == "glut" else FELL, (s * x - b / 2, y - tief / 2, z), (s * x + b / 2, y + tief / 2, z + hoch))
        return kb

    # Ohren: Stufen aus (Abstand zur Mitte, Höhe, Breite, Länge, Tiefe)
    spitz = ((0.72, 2.05, 1.14, 0.42, 0.62), (0.77, 2.44, 0.78, 0.4, 0.52), (0.83, 2.8, 0.4, 0.44, 0.38))
    keck = ((0.6, 2.05, 1.02, 0.42, 0.62), (0.7, 2.44, 0.7, 0.4, 0.52), (0.8, 2.8, 0.38, 0.42, 0.38))
    schlapp = ((1.0, 1.88, 0.74, 0.44, 0.7, -0.95), (1.1, 1.42, 0.62, 0.5, 0.42, -1.2), (1.12, 1.02, 0.42, 0.44, 0.36, -1.2))
    muede = ((0.62, 2.0, 0.9, 0.4, 0.6), (0.66, 2.35, 0.6, 0.32, 0.5), (0.66, 2.62, 0.38, 0.36, 0.4))
    kb = kopf("mitte", (0.2, -0.65, 4.45), (6, 0, 0), 1.3, (spitz, spitz), 0.05)
    kb("zahn", ZAHN, (0.3, -1.71, -0.2), (0.5, -1.53, 0.16))
    kb("zahn", ZAHN, (-0.5, -1.71, -0.2), (-0.3, -1.53, 0.16))
    kb = kopf("schlaf", (-1.8, -0.9, 2.55), (9, -10, -6), 1.13, (schlapp, muede), -0.03, 1.5)
    kb("blase", BLASE, (-1.22, -1.95, -0.38), (-0.22, -1.7, 0.62))
    kb = kopf("hechel", (2.5, -0.4, 3.05), (-4, 22, 12), 1.13, (keck, keck), 0.36)
    kb("zunge", ZUNGE, (-0.3, -1.6, -0.62), (0.3, -1.42, 0.34))

    # ---- Schwanz: Stummel, darauf die Flamme, seitlich herausgestreckt
    box("bein", FELL, (1.5, 1.0, 0.45), (2.2, 1.7, 1.1))
    q = h.pivot(c, at((2.0, 1.35, 0.75)), (0, 56, 12), name="flamme")
    h.box(c, FLAMME, (-1.05, -0.06, 0), (1.05, 0.06, 3.3), q, name="flamme_quer")
    h.box(c, FLAMME, (-0.06, -1.05, 0), (0.06, 1.05, 3.3), q, name="flamme_laengs")
