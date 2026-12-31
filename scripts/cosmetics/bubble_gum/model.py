"""Kaugummiblase vor dem Mund: vorn eine durchscheinende Kuppe, dahinter klebt die empörte Fliege; ein Faden zieht sich zur Wange.

Die Kugel besteht aus Lagen: je Achse fünf Würfel, von denen nur die ausgeschnittenen Ringe an den Enden gezeichnet werden.
Die vorderste Lage ist die Kuppe: ein schmaler Rand mit Fensterglanz, dazwischen sieht man hinein.
"""
GUMMI, ZAEH, TIEFE = "#ff6fb5", "#ffa3d1", "#c93a8a"
BAUCH, STREIF = "#4a2058", "#2a1230"
ARM, ARM_HINTEN = "#f0b4f0", "#b872c2"
AUGE, FLUEGEL = "#22d9c9", "#fff4fb"

Z = 0.385                                            # Kantenlänge eines Bildpunkts der Blase
#        halbe Breite, halbe Tiefe (in Bildpunkten) – dieselben Zahlen stehen in texture.py
LAGEN = ((3, 6), (4, 5), (5, 4), (6, 3), (6, 2))
MITTE = (0, -7.65, -0.15)
K = 0.8                                             # Größe der Fliege


def build(h):
    c = h.hat("bubble_gum", {"en_us": "Bubble Gum", "de_de": "Kaugummiblase"}, anchor="head", slot="face", reward="shop_bubble_gum")

    def box(name, farbe, low, high, parent=None):
        return h.box(c, farbe, low, high, parent, name=name)

    # ---- Blase, etwas nach unten hängend
    blase = h.pivot(c, MITTE, (6, 0, 0), name="blase")
    for i, (r, t) in enumerate(LAGEN, 1):
        r, t = r * Z, t * Z
        box(f"tief{i}", GUMMI, (-r, -t, -r), (r, t, r), blase)
        box(f"quer{i}", GUMMI, (-t, -r, -r), (t, r, r), blase)
        box(f"hoch{i}", GUMMI, (-r, -r, -t), (r, r, t), blase)

    # Rückwand hinter der Fliege: von hinten durchleuchteter Kaugummi
    box("grund", TIEFE, (-5 * Z, 2.6 * Z, -5 * Z), (5 * Z, 2.8 * Z, 5 * Z), blase)

    # ---- Fliege, ganz hinter der Blasenhaut: Flügel als V, schräge Augen mit Lid, verschränkte Arme, Streifenbauch, Beinchen
    f = h.pivot(c, (0, -9.3, -0.14), (0, 0, 0), name="fliege")

    def teil(name, farbe, low, high, an=f):
        box(name, farbe, [v * K for v in low], [v * K for v in high], an)

    teil("bauch", BAUCH, (-0.42, -0.24, -0.72), (0.42, 0.3, -0.05))
    teil("bauch", BAUCH, (-0.36, -0.2, -0.98), (0.36, 0.26, -0.72))
    teil("bauch", BAUCH, (-0.2, -0.16, -1.2), (0.2, 0.22, -0.98))
    teil("streif", STREIF, (-0.39, -0.23, -0.94), (0.39, 0.29, -0.8))
    teil("streif", STREIF, (-0.14, -0.3, -0.05), (0.14, 0.2, 0.46))
    for s in (-1, 1):
        def quer(name, farbe, x0, x1, y0, y1, z0, z1, an=f):
            teil(name, farbe, (min(s * x0, s * x1), y0, z0), (max(s * x0, s * x1), y1, z1), an)
        # Fühler, Beinchen
        quer("streif", STREIF, 0.08, 0.2, -0.2, -0.08, 0.4, 0.74)
        quer("streif", STREIF, 0.2, 0.36, -0.2, -0.08, 0.68, 0.8)
        quer("streif", STREIF, 0.3, 0.66, -0.12, 0, -0.92, -0.8)
        quer("streif", STREIF, 0.54, 0.66, -0.12, 0, -1.16, -0.92)
        # verschränkte Arme: zwei schräge, helle Unterarme übereinander, die Hand liegt auf dem anderen Arm
        vorn = s < 0
        arm = ARM if vorn else ARM_HINTEN
        a = h.pivot(c, (0, (-0.5 if vorn else -0.36) * K, -0.42 * K), (0, s * 13, 0), f, name="armpunkt")
        quer("arm", arm, -0.36, 0.56, -0.07, 0.07, -0.085, 0.085, a)
        quer("arm", arm, 0.41, 0.58, -0.04, 0.24, 0.085, 0.3, a)
        quer("arm", arm, -0.5, -0.36, -0.07, 0.07, -0.06, 0.14, a)
        e = h.pivot(c, (s * 0.35 * K, -0.3 * K, 0.24 * K), (0, s * -14, 0), f, name="augenpunkt")
        teil("auge", AUGE, (-0.34, -0.28, -0.34), (0.34, 0.28, 0.34), e)
        g = h.pivot(c, (s * 0.36 * K, 0.16 * K, -0.1 * K), (0, s * 50, 0), f, name="fluegelpunkt")
        teil("fluegel", FLUEGEL, (-0.4, 0, 0), (0.4, 0.07, 1.24), g)

    # ---- Lippen mit gestuften Ecken, dahinter der gezogene Hals als Trichter, der zur Blase hin absinkt
    box("lippe", GUMMI, (-1.2, -4.72, 1.1), (1.2, -4.3, 1.86))
    box("lippe", GUMMI, (-0.9, -4.8, 0.88), (0.9, -4.3, 2.08))
    box("hals", GUMMI, (-0.72, -5.05, 0.92), (0.72, -4.7, 1.86))
    box("hals", GUMMI, (-0.5, -5.35, 0.6), (0.5, -4.95, 1.46))
    box("hals", GUMMI, (-0.72, -5.8, 0.1), (0.72, -5.25, 1.24))

    # ---- Faden: dick am Mund, dünn und durchhängend in der Mitte, dann der flache, schiefe Fleck mit Tropfen
    for x0, x1, z0, z1 in ((-1.6, -1.1, 1.2, 1.62), (-2.0, -1.5, 1.04, 1.32), (-2.5, -1.9, 0.92, 1.13), (-2.86, -2.4, 0.96, 1.26)):
        box("faden", GUMMI, (x0, -4.72, z0), (x1, -4.5, z1))
    box("klecks", GUMMI, (-3.76, -4.72, 0.82), (-2.7, -4.5, 1.5))
    box("klecks", GUMMI, (-3.92, -4.67, 0.98), (-3.1, -4.5, 1.7))
    box("klecks", GUMMI, (-3.5, -4.67, 0.62), (-2.56, -4.5, 1.32))
    box("klecks", GUMMI, (-3.42, -4.64, 0.22), (-3.12, -4.5, 0.7))
    box("licht", ZAEH, (-3.62, -4.77, 1.18), (-3.24, -4.66, 1.36))
    box("licht", ZAEH, (-1.52, -4.77, 1.42), (-1.2, -4.68, 1.54))
