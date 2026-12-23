"""Rolltop-Rucksack: höchstens 4.4 Pixel tief (y 2.3 bis 6.4), Rolle oben unter dem Kopf, zwei Gurte vorn."""
STOFF, BODEN, GURT = "#3d5160", "#26323c", "#2b3843"
AKZENT, REFLEX, SCHNALLE = "#f5a83c", "#e6edf0", "#171d23"


def build(h):
    c = h.hat("backpack", {"en_us": "Roll-top backpack", "de_de": "Rolltop-Rucksack"}, anchor="belt")

    def box(name, color, low, high, parent=None):
        h.box(c, color, low, high, parent=parent, name=name)

    # Korpus mit abgesetzten Kanten, Boden aus festerem Stoff
    box("korpus", STOFF, (-3.5, 2.3, -8.6), (3.5, 5.0, -2.2))
    box("korpus_tief", STOFF, (-3.05, 2.4, -8.6), (3.05, 5.4, -2.0))
    box("boden", BODEN, (-3.6, 2.35, -10.6), (3.6, 5.15, -8.5))
    box("boden_tief", BODEN, (-3.15, 2.45, -10.5), (3.15, 5.55, -8.4))
    # Rolltop: Hals und Rolle
    box("hals", STOFF, (-3.2, 2.6, -2.2), (3.2, 4.8, -1.5))
    box("rolle", STOFF, (-3.65, 2.75, -1.95), (3.65, 5.05, -0.7))
    # Riemen von der Rolle zur Fronttasche
    box("riemen", GURT, (-0.55, 2.7, -0.95), (0.55, 5.2, -0.6))
    box("riemen", GURT, (-0.55, 5.0, -4.9), (0.55, 5.55, -0.65))
    box("haken", AKZENT, (-0.75, 5.1, -3.85), (0.75, 5.75, -3.1))
    # Fronttasche mit Reflexstreifen
    box("fach", STOFF, (-2.6, 5.3, -9.5), (2.6, 6.3, -4.9))
    box("reflex", REFLEX, (-2.65, 5.25, -7.85), (2.65, 6.36, -7.3))
    # Tragegurte: gepolstert vorn, über die Schulter, unten schmal unter dem Arm durch
    for s in (-1, 1):
        a, b = sorted((s * 1.75, s * 3.35))
        box("gurt", GURT, (a, -2.75, -6.6), (b, -2.3, 0.2))
        box("gurt_oben", GURT, (a, -2.7, 0.05), (b, 2.9, 0.3))
        box("leiter", SCHNALLE, (a - 0.1, -2.88, -6.95), (b + 0.1, -2.35, -6.2))
        p = h.pivot(c, (s * 2.55, -2.45, -6.7), (0, -s * 32, 0), name="gurt_unten_punkt")
        box("gurt_unten", GURT, (-0.38, -0.1, -2.75), (0.38, 0.1, 0), p)
        a, b = sorted((s * 4.28, s * 4.45))
        box("gurt_seite", GURT, (a, -1.9, -9.6), (b, 1.9, -8.8))
    # Brustgurt mit farbiger Schnalle
    box("brustgurt", GURT, (-1.8, -2.6, -3.55), (1.8, -2.35, -3.05))
    box("brustschnalle", AKZENT, (-0.6, -2.78, -3.7), (0.6, -2.4, -2.9))
