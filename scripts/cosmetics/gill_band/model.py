"""Kiemen-Haarreif: schmaler rosa Reif, je Seite drei zarte, fedrige Axolotl-Kiemen, oben ein kleines Axolotl-Gesicht."""

HAUT, STIEL, FEDER, MINT = "#84bfff", "#1c65f1", "#2572f8", "#6fe3c4"

# Höhe am Kopf, Neigung nach außen, Schwung nach hinten, Länge
KIEMEN = (("oben", 7.3, 42, 14, 7.6), ("mitte", 5.5, 74, 27, 8.3), ("unten", 3.7, 106, 38, 6.8))


def build(h):
    c = h.hat("gill_band", {"en_us": "Gill Headband", "de_de": "Kiemen-Haarreif"}, anchor="head", slot="top", reward="axolotl_gill_band")

    def box(name, farbe, a, b, p=None):
        h.box(c, farbe, a, b, p, name=name)

    # Reif: oben flach, an den Ecken abgestuft, seitlich bis unters Ohr
    box("reif_oben", HAUT, (-3.95, -0.85, 8.55), (3.95, 0.65, 9.25))
    for s, tag in ((1, "l"), (-1, "r")):
        def paar(name, farbe, x0, x1, y0, y1, z0, z1):
            e = sorted((s * x0, s * x1))
            box(name, farbe, (e[0], y0, z0), (e[1], y1, z1))

        paar("reif_ecke", HAUT, 3.75, 4.9, -0.81, 0.61, 8.1, 8.95)
        paar("reif_seite", HAUT, 4.56, 5.25, -0.85, 0.65, 2.3, 8.6)
        # Polster, aus dem die Kiemen wachsen: abgerundet durch zwei Lagen
        paar("polster_" + tag, HAUT, 4.7, 5.62, -1.5, 1.3, 3.3, 7.6)
        paar("polster_aussen_" + tag, HAUT, 5.0, 5.9, -1.1, 0.9, 2.85, 8.05)
        # Blasen
        paar("blase", MINT, 5.3, 6.15, -1.95, -1.1, 6.35, 7.2)
        paar("blase", MINT, 5.65, 6.2, -1.85, -1.3, 5.5, 6.05)

        for name, z, neigung, schwung, lang in KIEMEN:
            p = h.pivot(c, (s * 5.5, -0.05, z), (0, s * neigung, s * schwung), name="kieme_" + name)
            box("stiel", STIEL, (-0.34, -0.3, 0), (0.34, 0.3, lang * 0.4), p)
            box("feder_" + tag, FEDER, (-2.25, -0.05, 0.4), (2.25, 0.05, lang + 0.4), p)
            box("quer", FEDER, (-0.06, -1.5, 0.9), (0.06, 1.5, lang * 0.8), p)

    # kleines Gesicht oben auf dem Reif
    box("gesicht", HAUT, (-2.1, -1.6, 8.75), (2.1, 0.9, 10.85))
    box("stirn", HAUT, (-1.6, -1.3, 10.6), (1.6, 0.6, 11.2))
    box("kamm", FEDER, (-0.08, -1.1, 11.15), (0.08, 1.7, 12.5))
