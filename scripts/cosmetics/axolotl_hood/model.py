"""Axolotl-Kapuze: weicher, breiter Axolotl-Kopf als Plüschkapuze, runde Kiemen, Flossensaum über Scheitel und Nacken."""

HAUT, BAUCH, KIEME, SPITZE, FLOSSE = "#84bfff", "#ffe9e0", "#1c65f1", "#3388ff", "#83beff"
AUGE, MINT, SALAMI = "#1d0f1c", "#6fe3c4", "#b8323a"

# Ansatz (y, z), Neigung nach außen, Schwung nach hinten, Länge
KIEMEN = (("oben", 0.4, 9.3, 44, 12, 6.9), ("mitte", 0.9, 6.9, 77, 23, 7.3), ("unten", 1.2, 4.5, 109, 32, 6.0))


def build(h):
    c = h.hat("axolotl_hood", {"en_us": "Axolotl Hood", "de_de": "Axolotl-Kapuze"}, anchor="head", slot="head", reward="axolotl_axolotl_hood")

    def box(name, farbe, a, b, p=None):
        h.box(c, farbe, a, b, p, name=name)

    def paar(name, farbe, a, b):
        box(name + "_l", farbe, a, b)
        box(name + "_r", farbe, (-b[0], a[1], a[2]), (-a[0], b[1], b[2]))

    # Kapuze, oben und hinten in Stufen gerundet
    box("haube_oben", HAUT, (-4.95, -4.6, 8.05), (4.95, 5.0, 9.9))
    box("haube_kuppe", HAUT, (-4.2, -4.2, 9.8), (4.2, 4.3, 10.9))
    paar("haube_seite", HAUT, (4.58, -4.5, 0.25), (5.45, 4.75, 8.95))
    box("haube_hinten", HAUT, (-4.65, 4.58, -0.25), (4.65, 5.55, 9.2))

    # breiter, flacher Axolotl-Kopf über der Stirn
    box("kopf", HAUT, (-6.3, -6.5, 8.45), (6.3, -1.4, 11.75))
    box("kopf_breit", HAUT, (-6.75, -6.1, 8.95), (6.75, -1.8, 11.2))
    box("kopf_dach", HAUT, (-5.4, -6.0, 11.65), (5.4, -1.8, 12.5))
    box("schnauze", HAUT, (-5.5, -7.35, 8.15), (5.5, -6.3, 10.35))
    paar("auge", AUGE, (3.75, -6.95, 10.15), (5.15, -6.35, 11.65))

    # heller Futterrand ums Gesicht, Kinn mit zwei Pfötchen
    paar("futter", BAUCH, (4.2, -5.0, 0.2), (5.2, -4.2, 8.3))
    box("kinn", BAUCH, (-5.0, -5.35, -0.75), (5.0, -4.2, 0.45))
    paar("pfote", HAUT, (2.1, -5.85, -0.35), (3.7, -5.0, 1.0))

    # Flossensaum
    box("saum", FLOSSE, (-0.1, -1.6, 0.6), (0.1, 8.2, 14.2))

    # weicher Wulst, in dem der Saum steckt
    box("wulst", HAUT, (-0.5, -1.5, 10.8), (0.5, 4.75, 11.35))
    box("wulst", HAUT, (-0.5, 5.4, 1.9), (0.5, 6.15, 9.65))

    # Überraschung: aufgenähte Salamischeibe hinten rechts unten, Blasen über dem linken Auge
    box("flicken", SALAMI, (-4.0, 5.45, 0.9), (-1.2, 5.68, 3.7))
    box("blase", MINT, (5.55, -6.95, 12.0), (6.55, -5.95, 13.0))
    box("blase", MINT, (6.35, -6.4, 13.3), (6.95, -5.8, 13.9))

    # Plüschkiemen: dicker weicher Arm mit rundlichen Zotteln, abwechselnd oben und unten, zur Spitze kleiner
    for s in (1, -1):
        for name, y, z, neigung, schwung, lang in KIEMEN:
            p = h.pivot(c, (s * 5.3, y, z), (0, s * neigung, s * schwung), name="kieme_" + name)
            box("kern", KIEME, (-0.85, -0.8, -0.3), (0.85, 0.8, lang - 0.5), p)
            for seite, wo, breit, dick in ((-1, 0.14, 2.25, 0.62), (1, 0.24, 2.35, 0.66), (-1, 0.42, 2.45, 0.7), (1, 0.52, 2.2, 0.58), (-1, 0.7, 1.95, 0.64)):
                e = sorted((seite * s * 0.3, seite * s * breit))
                box("zottel", SPITZE, (e[0], -dick, lang * wo), (e[1], dick, lang * wo + 1.35), p)
            box("zottel", SPITZE, (-0.62, -0.6, lang - 0.9), (0.62, 0.6, lang + 0.25), p)
