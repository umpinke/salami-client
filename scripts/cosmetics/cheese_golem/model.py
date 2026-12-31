"""Käsegolem-Kumpel: schwerer Golem aus Käseblöcken mit Wachspanzer – gesteuert von einer Maus, die in seiner Brust sitzt."""

KAESE, LOCH, WACHS = "#ffc957", "#4a1c14", "#b02a30"
MAUS, HELL, ROSA, BASILIKUM, ROSMARIN = "#c08562", "#ffe9cf", "#ff9fb0", "#4f9a44", "#3f8048"
ARM, STIEL, BAUCHFELL = "#c8702a", "#b5603c", "#8a5240"  # Innenseiten der Arme bleiben dunkel: so steht eine Fuge zwischen Arm und Brust

MITTE = 1.12  # gerade so weit außen, dass die breiten Schultern nicht in den Haaren des Spielers stecken
TIEFER = 0.85  # Schulterkumpel schweben sonst einen Pixel hoch: der schwere Golem steht fast auf
# Brustbild: 13 × 13 Bildpunkte zu 0,385 – das Loch ist 11 breit und 11 hoch (siehe texture.py)
BB = 0.385
BX, BZ = -6.5 * BB, 0.5


def build(h):
    c = h.hat("cheese_golem", {"en_us": "Cheese Golem Buddy", "de_de": "Käsegolem-Kumpel"}, anchor="shoulder", scale=0.61, bob=0.12, sway=3, buddy=True, reward="salami_cheese_golem")
    ax, ay, az = h.SHOULDER_ANCHOR

    def at(x, y, z):
        return x + ax + MITTE, y + ay, z + az - TIEFER

    def box(name, farbe, a, b, p=None):
        h.box(c, farbe, at(*a) if p is None else a, at(*b) if p is None else b, p, name=name)

    def seiten(name, farbe, a, b, p=None):
        for s in (1, -1):
            x = sorted((s * a[0], s * b[0]))
            box(name, farbe, (x[0], a[1], a[2]), (x[1], b[1], b[2]), p)

    # ---- Beine und Bauch: schmal und nach hinten gesetzt, die Fäuste tragen das Gewicht (Gorilla-Stand)
    seiten("bein", KAESE, (0.14, -0.3, 0), (1.25, 1.4, 1.6))
    box("bauch", KAESE, (-1.3, -0.75, 1.4), (1.3, 1.5, 2.9))

    # ---- Oberkörper, nach vorn gebeugt: ein Block, dessen Vorderseite ein rundes Loch hat; darin die dunkle Höhle
    t = h.pivot(c, at(0, 0.6, 2.2), (8, 0, 0), name="leib")
    vorn = -1.85
    box("rumpf", KAESE, (BX, vorn, BZ), (-BX, 1.65, BZ + 13 * BB), t)
    lx, z0, z1 = 5.5 * BB, BZ + BB, BZ + 12 * BB
    box("hoehle", LOCH, (-lx, 1.2, z0), (lx, 1.32, z1), t)
    seiten("hoehle", LOCH, (lx, -1.5, z0), (lx + 0.1, 1.3, z1), t)
    for z in (z0 - 0.1, z1):
        box("hoehle", LOCH, (-lx, -1.5, z), (lx, 1.3, z + 0.1), t)
    # Mauseschwanz: kommt aus einem Käseloch und hängt als S herunter, zur Spitze hin dünner
    sx, sz = -1.72, 1.95
    box("schwanz", ROSA, (sx - 0.19, 1.5, sz - 0.19), (sx + 0.19, 2.42, sz + 0.19), t)
    for dx, oben, unten, d in ((0.12, 0.05, -0.42, 0.185), (0.3, -0.3, -0.72, 0.18), (0.38, -0.62, -1.1, 0.175), (0.24, -1.0, -1.42, 0.165), (0.02, -1.3, -1.68, 0.155), (-0.22, -1.54, -1.86, 0.145), (-0.48, -1.62, -1.88, 0.135), (-0.68, -1.42, -1.76, 0.125), (-0.76, -1.16, -1.5, 0.11)):
        box("schwanz", ROSA, (sx + dx - d, 2.22 - d, sz + unten), (sx + dx + d, 2.22 + d, sz + oben), t)

    # ---- Wachskragen und Kopf: winzig, tief zwischen die Schultern gezogen
    box("kragen", WACHS, (-2.56, -1.98, 5.28), (2.56, 1.74, 5.72), t)
    k = h.pivot(c, (0, -1.0, 5.6), (-6, 0, 0), t, name="kopf")
    box("kopf", KAESE, (-1.2, -1.2, -0.1), (1.2, 0.8, 1.6), k)
    box("kappe", WACHS, (-1.33, -1.36, 1.42), (1.33, 0.93, 1.92), k)

    def blatt(name, farbe, ort, dreh, breit, hoch, p):
        q = h.pivot(c, ort, dreh, p, name=name)
        box(name, farbe, (-breit / 2, -0.05, 0), (breit / 2, 0.05, hoch), q)

    # ---- Arme: riesige Wachsschultern; die Arme laufen vor dem Bauch zusammen, die Fäuste stehen auf dem Boden, die linke vorn
    for s, n, kipp, vor, neig in ((1, "_l", 9, -0.35, -17), (-1, "_r", 11, 0.0, -14)):
        a = h.pivot(c, (s * 2.95, -0.05, 5.0), (-3, s * kipp, 0), t, name="schulter" + n)
        x0, x1 = sorted((s * -0.95, 1.35 if s > 0 else -1.1))  # innen kürzer: dort sind die Haare des Spielers
        box("schulter" + n, WACHS, (x0, -2.0, -1.35), (x1, 2.05, 1.25), a)
        x0, x1 = sorted((s * -0.65, 1.1 if s > 0 else -0.85))
        box("schulter" + n, WACHS, (x0, -1.55, 1.25), (x1, 1.6, 1.75), a)
        u = h.pivot(c, at(s * 3.0, -0.5, 6.2), (neig, s * 18.5, 0), name="arm" + n)
        box("arm" + n, ARM, (-0.74, -0.88, -5.4), (0.74, 0.88, 0.3), u)
        box("tief", LOCH, (-0.67, -0.81, -3.9), (0.67, 0.81, -0.2), u)
        x0, x1 = sorted((s * 0.38, s * 2.27))
        box("faust", WACHS, (x0, -3.0 + vor, 0), (x1, -0.75 + vor, 1.79))
        blatt("rosmarin", ROSMARIN, ((0.1, 0.5, 1.7) if s < 0 else (0.3, 0.6, 1.7)), (-10, 3 if s < 0 else 14, s * -28), 1.25, 1.85, a)

    # ---- Die Maus sitzt IN der Höhle: nur Gesicht und Schnauze kommen bis an den Lochrand
    m = h.pivot(c, (0, -1.0, 2.25), (-13, 0, 0), t, name="maus")
    box("maus_leib", BAUCHFELL, (-0.7, -0.4, -1.3), (0.7, 0.9, -0.3), m)
    seiten("maus_leib", BAUCHFELL, (0.6, -1.15, -0.62), (1.2, -0.2, -0.27), m)
    box("latz", HELL, (-0.32, -0.47, -1.3), (0.32, -0.38, -0.3), m)
    box("maus_kopf", MAUS, (-0.96, -0.85, -0.3), (0.96, 0.85, 1.38), m)
    box("schnauze", HELL, (-0.44, -1.3, -0.26), (0.44, -0.8, 0.4), m)

    box("rosa", ROSA, (-0.18, -1.45, 0.16), (0.18, -1.2, 0.48), m)

    # ---- Steuerpult aus Wachs auf der unteren Lochlippe, zwei Hebel, die Pfoten fest um die Knäufe
    box("pult", WACHS, (-1.25, -2.4, 0.66), (1.25, -1.7, 1.12), t)
    for s, n in ((1, "_l"), (-1, "_r")):
        o = h.pivot(c, (s * 0.85, -0.35, 1.1), (4, s * 20, s * 8), m, name="ohr" + n)
        box("ohr", MAUS, (-0.75, -0.1, -0.2), (0.75, 0.1, 1.3), o)
        q = h.pivot(c, (s * 0.72, -2.05, 1.0), (0, s * 14, 0), t, name="hebel" + n)
        box("hebel", STIEL, (-0.13, -0.13, 0.0), (0.13, 0.13, 1.2), q)
        kx = s * 1.02
        box("pult", WACHS, (kx - 0.23, -2.28, 2.1), (kx + 0.23, -1.82, 2.58), t)
        box("schwanz", ROSA, (kx - 0.3, -2.36, 1.85), (kx + 0.3, -1.7, 2.2), t)

    # ---- Basilikum wächst aus der Kappe
    blatt("basilikum", BASILIKUM, (0.25, -0.1, 1.86), (18, 28, 20), 1.0, 1.4, k)
    blatt("basilikum", BASILIKUM, (-0.2, -0.05, 1.86), (-10, -38, -15), 0.9, 1.2, k)
