"""Kapuze der Leere: spitze Kapuze mit schwarzem Inneren, zwei Augen und schwebendem Auge im Dreieck."""

import math

from mathutils import Matrix

CLOTH, RAG = "#3b2c62", "#46366f"
HEM, VOID, EYE = "#7352b8", "#0b0912", "#c9a2ff"
METAL = "#d9b65c"

SLOPE, NOD, FLARE = 45, 5, 7    # Dachneigung, Neigung des Firsts nach vorn, Ausstellen der Seiten
RIDGE = (0, 0, 14.0)    # First über der Kopfmitte


def turn(*steps):
    """Drehungen (Achse, Grad) nacheinander im schon gedrehten System → Euler-Winkel für h.pivot."""
    m = Matrix.Identity(3)
    for axis, angle in steps:
        m = m @ Matrix.Rotation(math.radians(angle), 3, axis)
    return tuple(math.degrees(a) for a in m.to_euler("XYZ"))


def build(h):
    hat = h.hat("void_hood", {"en_us": "Void hood", "de_de": "Kapuze der Leere"}, anchor="head")

    def box(name, color, low, high, parent=None):
        h.box(hat, color, low, high, parent=parent, name=name)

    def mirror(name, color, low, high, parents=(None, None), shift=0.0):
        """Links (+x) und gespiegelt rechts; shift versetzt rechts in y, wo sich beide Hälften in einer Ebene träfen."""
        box(name + "_l", color, low, high, parents[0])
        box(name + "_r", color, (-high[0], low[1] + shift, low[2]), (-low[0], high[1] + shift, high[2]), parents[1])

    # Dach: zwei Schrägen, Stirnband und Saum im selben Drehpunkt
    roof = tuple(h.pivot(hat, RIDGE, turn(("X", NOD), ("Y", s * SLOPE)), name="dach" + n) for s, n in ((1, "_l"), (-1, "_r")))
    # Bei 45° läge die Stirnseite der einen Hälfte in der Dachfläche der anderen: deshalb beginnen sie 0.06 neben dem First.
    mirror("dach", CLOTH, (0.06, -5.4, -0.95), (8.0, 4.9, 0), roof, 0.06)
    mirror("giebel", CLOTH, (0.1, 4.2, -4.6), (7.3, 5.2, -0.3), roof, 0.06)
    mirror("stirn", CLOTH, (0.1, -6.2, -3.7), (7.8, -4.8, 0.16), roof, 0.06)
    mirror("stirn_ecke", CLOTH, (7.6, -6.14, -3.64), (9.1, -4.86, -1.6), roof, 0.06)
    mirror("saum_stirn", HEM, (3.57, -6.42, -4.1), (9.35, -4.9, -3.2), roof, 0.06)

    # Seiten: nach unten leicht ausgestellt, Rand und Saum neben dem Gesicht hängen mit daran
    walls = tuple(h.pivot(hat, (s * 5.0, 0, 8.6), (0, -s * FLARE, 0), name="seite" + n) for s, n in ((1, "_l"), (-1, "_r")))
    mirror("seite", CLOTH, (-0.4, -4.9, -8.5), (0.45, 4.9, -0.3), walls)
    mirror("rand", CLOTH, (-1.2, -5.4, -9.3), (0.6, -4.5, -0.8), walls)
    mirror("saum_rand", HEM, (-1.55, -5.72, -9.0), (-0.65, -4.85, -3.6), walls)

    # Hinterkopf und Kragen, der vorn spitz über die Brust fällt
    box("hinten", CLOTH, (-5.5, 4.62, -0.3), (5.5, 5.5, 8.5))
    box("kragen", CLOTH, (-5.2, -5.6, -1.0), (5.2, -4.4, 0.35))
    box("kragen_mitte", CLOTH, (-3.6, -5.75, -1.8), (3.6, -4.6, 0.2))
    box("kragen_spitze", CLOTH, (-1.8, -5.9, -2.6), (1.8, -4.8, -0.2))

    # Schwärze und Augen
    box("leere", VOID, (-4.75, -4.95, 0.1), (4.75, -4.65, 8.3))
    eyes = tuple(h.pivot(hat, (s * 1.8, -5.0, 3.2), (0, -s * 15, 0), name="auge" + n) for s, n in ((1, "_l"), (-1, "_r")))
    mirror("auge", EYE, (-1.05, -0.15, -0.36), (0.95, 0.1, 0.36), eyes)
    mirror("auge_spitze", EYE, (0.85, -0.12, -0.04), (1.5, 0.1, 0.33), eyes)

    # Zipfel: rautenförmige, schmaler werdende Glieder, die nach hinten fallen
    root = h.pivot(hat, (0, 3.5, 11.0), turn(("X", -14), ("Y", 45)), name="zipfel1")
    box("zipfel1", CLOTH, (-2.0, 0, -2.0), (2.0, 4.6, 2.0), root)
    tip = h.pivot(hat, (0, 7.4, 10.3), turn(("X", -46), ("Y", 45)), name="zipfel2")
    box("zipfel2", CLOTH, (-1.3, 0, -1.3), (1.3, 3.0, 1.3), tip)
    box("zipfel_ende", CLOTH, (-0.7, 2.9, -0.7), (0.7, 4.4, 0.7), tip)

    # Zerfetzter Schulterkragen
    sides = tuple(h.pivot(hat, (s * 5.9, 0, 2.6), (0, s * 48, 0), name="fetzen" + n) for s, n in ((1, "_l"), (-1, "_r")))
    mirror("schulter", RAG, (-0.4, -4.4, -0.35), (1.5, 5.6, 0.35), sides)
    for y0, y1, length in ((-4.3, -2.6, 2.4), (-2.5, -0.9, 2.9), (-0.8, 1.0, 2.2), (1.1, 2.8, 2.9), (2.9, 5.5, 3.5)):
        mirror("fetzen", RAG, (1.3, y0, -0.25), (length, y1, 0.22), sides)
    back = h.pivot(hat, (0, 5.3, 2.4), (14, 0, 0), name="fetzen_hinten")
    box("schulter_hinten", RAG, (-6.3, -0.35, -2.6), (6.3, 0.4, 0.3), back)
    for x0, x1, length in ((-6.2, -4.1, 4.5), (-4.0, -1.6, 5.6), (-1.5, 0.7, 4.4), (0.8, 3.4, 6.1), (3.5, 6.2, 4.8)):
        box("fetzen_hinten", RAG, (x0, -0.25, -length), (x1, 0.28, -2.4), back)
        middle = (x0 + x1) / 2
        box("fetzen_spitze", RAG, (middle - 0.55, -0.18, -length - 0.9), (middle + 0.55, 0.2, -length + 0.1), back)

    # Auge im Dreieck, schwebt vor der Stirn
    y, z = -7.0, 9.75
    r = 0.85    # Abstand Mitte → Seite
    box("dreieck_unten", METAL, (-1.75, y - 0.2, z - r - 0.36), (1.75, y + 0.15, z - r))
    for name, angle, d in (("l", 60, 0.06), ("r", -60, 0.12)):
        p = h.pivot(hat, (0, y, z), (0, angle, 0), name="dreieck_" + name)
        box("dreieck_" + name, METAL, (-1.75, -0.2 + d, r), (1.75, 0.15 + d, r + 0.36), p)
    box("amulett_auge", METAL, (-0.82, y - 0.1, z - 0.42), (0.82, y + 0.15, z + 0.22))
    box("amulett_pupille", VOID, (-0.2, y - 0.2, z - 0.26), (0.2, y + 0.1, z + 0.08))
