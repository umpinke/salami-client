"""Dämonenhörner: schwarzes Gestein mit Glutrissen, nach außen und oben geschwungen, Spitzen aus Lava, Funken darum."""
import math

STEIN, GLUT, SPITZE, FUNKE = "#2a1518", "#ff5a2a", "#ffc061", "#ff7a3a"
#          Winkel nach außen (0 = hoch), Länge, halbe Breite
GLIEDER = ((74, 2.3, 1.3), (50, 2.3, 1.15), (22, 2.4, 0.95), (-6, 2.3, 0.74), (-30, 2.0, 0.5))
FUNKEN = ((8.9, -1.0, 9.0, 0.26), (9.6, 0.8, 12.2, 0.2), (4.6, -1.4, 13.6, 0.24), (6.6, 1.2, 16.4, 0.18))


def build(h):
    c = h.hat("demon_horns", {"en_us": "Demon Horns", "de_de": "Dämonenhörner"}, anchor="head", slot="top", glow=True, reward="shop_demon_horns")
    for s, tag in ((1, "l"), (-1, "r")):
        h.box(c, STEIN, (min(s * 3.2, s * 4.75), -2.2, 5.2), (max(s * 3.2, s * 4.75), 1.2, 8.35), name="sockel")
        x, z = 3.9, 6.9
        for i, (winkel, lang, breit) in enumerate(GLIEDER):
            p = h.pivot(c, (s * x, -0.5, z), (0, s * winkel, 0), name="glied")
            h.box(c, STEIN, (-breit, -breit, -0.45), (breit, breit, lang), p, name=f"horn{i}_{tag}")
            if i < 3:
                h.box(c, GLUT, (-breit - 0.14, -breit - 0.14, lang - 0.5), (breit + 0.14, breit + 0.14, lang - 0.08), p, name="ring")
            x += math.sin(math.radians(winkel)) * lang
            z += math.cos(math.radians(winkel)) * lang
        p = h.pivot(c, (s * x, -0.5, z), (0, s * -44, 0), name="spitze")
        h.box(c, SPITZE, (-0.27, -0.27, -0.3), (0.27, 0.27, 1.3), p, name="spitze")
        for fx, fy, fz, r in FUNKEN:
            h.box(c, FUNKE, (s * fx - r, fy - r, fz - r), (s * fx + r, fy + r, fz + r), name="funke")
