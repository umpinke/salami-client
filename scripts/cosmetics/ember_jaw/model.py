"""Glutkiefer: vorstehender Monsterkiefer aus Basalteisen, Zickzack aus Reißzähnen vor einem Rachen voll Glut, zwei gebogene Hauer."""
import math

EISEN, KANTE, KERN, GLUT, LEDER = "#241619", "#3a2224", "#ff7a2c", "#ff6a28", "#5a2e22"
ZAHN_O, ZAHN_U, TIEFE = "#e6c4a0", "#d9b088", "#6a2c1c"
ECKE, WINKEL = (3.0, -6.9), 57  # hier knickt der Kiefer zu den Wangen ab
OBEN, UNTEN = 2.05, -0.45  # Zahnfleisch
#         x, y vorn, Länge, halbe Breite
ZAEHNE_O = ((-3.25, -6.4, 1.35, 0.46), (-1.74, -6.75, 1.75, 0.58), (0.05, -6.8, 2.0, 0.64), (1.82, -6.75, 1.6, 0.58), (3.25, -6.4, 1.35, 0.46))
ZAEHNE_U = ((-2.54, -6.7, 1.2, 0.48), (-0.87, -6.72, 1.5, 0.5), (0.97, -6.72, 1.3, 0.5), (2.56, -6.7, 1.4, 0.48))  # außen stehen die Hauer
#        Neigung nach außen, Länge, halbe Dicke, Farbe (auch der Deckel)
HAUER = ((32, 2.3, 0.76, "#96562e"), (17, 1.9, 0.62, "#b8854e"), (1, 1.6, 0.48, "#c89e70"), (-16, 1.0, 0.34, "#d4ac7e"), (-28, 0.85, 0.2, "#eecb98"))


def build(h):
    c = h.hat("ember_jaw", {"en_us": "Ember Jaw", "de_de": "Glutkiefer"}, anchor="head", slot="face", glow=True, reward="shop_ember_jaw")

    def zahn(name, farbe, z, r, x, y, lang, b, wurzel):
        """vorn der ausgeschnittene Zacken, dahinter sein Kern als Dicke; r = 1 nach oben, -1 nach unten"""
        def stueck(name, farbe, breit, vorn, hinten, ende):
            za, ze = sorted((-0.1 * r, r * lang * ende))
            h.box(c, farbe, (x - b * breit, y + vorn, z + za), (x + b * breit, y + hinten, z + ze), name=name)
        stueck(name, farbe, 1, 0, 0.06, 1)
        stueck("kern", TIEFE, 0.5, 0.065, 0.6, 0.72)
        if wurzel:
            stueck("kern", TIEFE, 0.96, 0.07, 0.75, 0.32)

    h.box(c, KERN, (-2.95, -5.6, -0.7), (2.95, -4.55, 2.45), name="rachen")
    h.box(c, EISEN, (-3.0, -6.9, OBEN), (3.0, -4.6, 2.98), name="kinn")
    h.box(c, KANTE, (-1.35, -7.2, 2.2), (1.35, -4.62, 3.25), name="nase")
    h.box(c, EISEN, (-3.0, -7.05, -2.05), (3.0, -4.3, UNTEN), name="kinn")
    h.box(c, KANTE, (-1.3, -7.4, -2.35), (1.3, -4.7, -0.75), name="kinnplatte")
    for z in ZAEHNE_O:
        zahn("zahn_o", ZAHN_O, OBEN, -1, *z, True)
    for z in ZAEHNE_U:
        zahn("zahn_u", ZAHN_U, UNTEN, 1, *z, abs(z[0]) < 1)

    for s, tag in ((1, "l"), (-1, "r")):
        def kiste(name, farbe, a, b, parent=None):
            h.box(c, farbe, (min(s * a[0], s * b[0]), a[1], a[2]), (max(s * a[0], s * b[0]), b[1], b[2]), parent, name=name)

        e = h.pivot(c, (s * ECKE[0], ECKE[1], 0), (0, 0, s * WINKEL), name="knick")
        kiste("ecke", EISEN, (0, 0.03, OBEN - 0.05), (3.5, 1.5, 3.05), e)
        kiste("ecke", EISEN, (0, -0.05, -1.9), (3.1, 1.5, UNTEN + 0.05), e)
        kiste("eck_glut", GLUT, (0.35, 0.6, -0.6), (3.6, 1.2, 2.4), e)

        # Hauer: wächst aus einer Fassung an der Ecke, fünf Stücke im Bogen
        y, z = 0.15, -1.25
        p = h.pivot(c, (s * 1.5, y, z), (24, 0, 0), e, name="fassung")
        kiste("fassung", KANTE, (-0.95, -0.95, -0.55), (0.95, 0.95, 1.05), p)
        for i, (grad, lang, dick, farbe) in enumerate(HAUER):
            p = h.pivot(c, (s * 1.5, y, z), (grad, 0, 0), e, name="hauer")
            kiste(f"hauer{i}", farbe, (-dick, -dick, -0.2 if i else 0.7), (dick, dick, lang), p)
            y -= math.sin(math.radians(grad)) * lang
            z += math.cos(math.radians(grad)) * lang

        # Wange: Glutspalt, darüber zwei überlappende Panzerplatten zum Kinn hin, darunter der Ast des Unterkiefers
        kiste("wange", GLUT, (4.55, -4.5, -0.6), (4.8, -0.6, 2.4))
        k = h.pivot(c, (s * 4.6, -0.6, 1.9), (11, 0, 0), name="panzer")
        kiste(f"platte_{tag}", KANTE, (0.05, -4.4, -0.45), (0.85, -1.4, 1.05), k)
        kiste(f"platte_{tag}", KANTE, (0.02, -1.8, -0.3), (0.55, 0.4, 0.9), k)
        k = h.pivot(c, (s * 4.6, -0.6, 1.4), (24, 0, 0), name="unterkiefer")
        kiste(f"ast_{tag}", KANTE, (0.08, -4.6, -1.45), (0.76, -2.1, 0.0), k)
        kiste(f"ast_{tag}", KANTE, (0.1, -2.4, -1.2), (0.5, 0.3, 0.12), k)
        kiste("gelenk", EISEN, (4.58, -1.1, 0.95), (5.48, 0.7, 2.75))
        kiste("riemen", LEDER, (4.56, 0.4, 1.3), (4.82, 4.8, 2.41))
    h.box(c, LEDER, (-4.6, 4.55, 1.28), (4.6, 4.84, 2.39), name="riemen")
    h.box(c, EISEN, (-0.95, 4.8, 0.93), (0.95, 5.08, 2.73), name="gelenk")
