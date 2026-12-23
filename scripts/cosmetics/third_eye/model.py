"""Drittes Auge: schwebt vor der Stirn. Lider aus dunklem Silber, Iris in Türkis und Violett mit Schlitzpupille, ringsum Splitter."""
import math

LID, LID_UNTEN, LEERE = "#8f93ad", "#5f627c", "#120c26"
RING, IRIS, HELL, PUPILLE, GLANZ, SPLITTER = "#7a4dff", "#35d6d6", "#a6fff2", "#07040f", "#ffffff", "#8a5cff"
UMRISS = [(-2.75, 0.0), (-1.55, 0.92), (0.0, 1.28), (1.55, 0.92), (2.75, 0.0)]
T = math.tan(math.radians(22.5))


def build(h):
    c = h.hat("third_eye", {"en_us": "Third eye", "de_de": "Drittes Auge"}, anchor="head", glow=True, bob=0.4, slot="face", reward="mystery_third_eye")
    eye = h.pivot(c, (0, -5.75, 6.25), name="auge")

    def box(name, color, low, high, parent=eye):
        h.box(c, color, low, high, parent=parent, name=name)

    # Lider: vier Schienen oben, vier unten
    for up, name, color in ((1, "lid", LID), (-1, "lid_unten", LID_UNTEN)):
        for i, ((x0, z0), (x1, z1)) in enumerate(zip(UMRISS, UMRISS[1:])):
            dx, dz = x1 - x0, up * (z1 - z0)
            length = math.hypot(dx, dz)
            lid = h.pivot(c, (x0, 0, up * z0), (0, -math.degrees(math.atan2(dz, dx)), 0), eye, name="lid")
            e = 0.015 * (i % 2)
            box(name, color, (-0.1, -0.34 + e, -0.19), (length + 0.1, 0.3 - e, 0.19), lid)
    # Augapfel: Stufen verschwinden hinter den Lidern
    for x, z in ((2.35, 0.32), (1.75, 0.72), (1.0, 1.08)):
        box("leere", LEERE, (-x, -0.1, -z), (x, 0.2, z))
    turned = h.pivot(c, (0, 0, 0), (0, 45, 0), eye, name="iris_schraeg")
    for name, color, r, y in (("ring", RING, 1.0, -0.17), ("iris", IRIS, 0.8, -0.23), ("hell", HELL, 0.42, -0.28)):
        w = r * T
        for parent, e in ((eye, 0), (turned, 0.01)):
            box(name, color, (-r, y + e, -w), (r, 0, w), parent)
            box(name, color, (-w, y + e + 0.005, -r), (w, 0, r), parent)
    box("pupille", PUPILLE, (-0.13, -0.34, -0.74), (0.13, 0, 0.74))
    box("pupille", PUPILLE, (-0.2, -0.33, -0.45), (0.2, 0, 0.45))
    box("glanz", GLANZ, (0.26, -0.38, 0.3), (0.5, 0, 0.54))
    # Splitter: Strahlen über dem Auge, ein Tropfen darunter
    for angle, r, half in ((0, 2.35, 0.62), (32, 2.45, 0.42), (-32, 2.45, 0.42), (62, 2.75, 0.3), (-62, 2.75, 0.3), (180, 2.0, 0.36)):
        a = math.radians(angle)
        ray = h.pivot(c, (r * math.sin(a), 0, r * math.cos(a)), (0, angle, 0), eye, name="splitter")
        box("splitter", SPLITTER, (-0.16, -0.16, -half), (0.16, 0.16, half), ray)
        box("splitter", SPLITTER, (-0.09, -0.09, -half - 0.2), (0.09, 0.09, half + 0.26), ray)
