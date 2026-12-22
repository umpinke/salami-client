"""Triceratops: offener Helm mit Stirnkappe, Schnabelschirm, drei Hörnern und fächerförmigem Nackenschild."""

from math import cos, radians, sin

SKIN, FRILL = "#4d7f8f", "#e0894a"
HORN, BEAK, DARK = "#f1e3c2", "#a08a6c", "#2a2430"

TILT = 18  # Nackenschild nach hinten gekippt
FLARE = 7  # jede Platte noch etwas mehr: flacher Trichter
#: Platten: Winkel im Fächer → Radius bis zum Rand (oben höher als an den Seiten)
PLATES = {0: 8.5, 30: 8.6, 60: 8.0, 90: 7.0}
INNER = 3.9  # erst ab hier, dann überdecken sich nur Nachbarplatten


def build(h):
    hat = h.hat("triceratops", {"en_us": "Triceratops", "de_de": "Triceratops"}, anchor="head")

    def box(name, color, low, high, parent=None):
        h.box(hat, color, low, high, parent=parent, name=name)

    def both(name, color, low, high):
        """Würfel links (+x) und gespiegelt rechts."""
        box(name, color, low, high)
        box(name, color, (-high[0], low[1], low[2]), (-low[0], high[1], high[2]))

    # ---- Stirnkappe: sitzt über der zweiten Skin-Schicht, Gesicht bleibt frei
    box("kappe", SKIN, (-4.85, -4.85, 7.0), (4.85, 5.2, 8.95))
    box("kappe_oben", SKIN, (-3.7, -4.0, 8.8), (3.7, 5.5, 9.75))
    both("schlaefe", SKIN, (4.1, -1.6, 3.6), (5.25, 5.0, 7.4))
    both("braue", SKIN, (1.5, -5.3, 8.2), (5.45, -1.3, 10.1))
    both("auge", DARK, (4.6, -4.2, 7.3), (5.15, -2.4, 8.6))

    # ---- Schirm: Schnauze mit Schnabel und Nasenhorn
    box("schirm", SKIN, (-3.0, -6.9, 7.3), (3.0, -4.3, 9.1))
    box("schirm_ruecken", SKIN, (-1.7, -7.5, 8.15), (1.7, -4.2, 9.65))
    box("schnabel", BEAK, (-2.2, -8.1, 7.1), (2.2, -6.7, 8.8))
    box("schnabel_spitze", BEAK, (-1.3, -8.9, 6.4), (1.3, -7.8, 8.4))
    nose = h.pivot(hat, (0, -6.2, 9.4), (24, 0, 0), name="nasenhorn")
    box("nasenhorn", HORN, (-1.05, -1.05, -0.4), (1.05, 1.05, 1.2), nose)
    box("nasenhorn_spitze", HORN, (-0.6, -0.65, 1.1), (0.6, 0.55, 2.4), nose)
    box("nasenhorn_ende", HORN, (-0.3, -0.4, 2.3), (0.3, 0.25, 3.1), nose)

    # ---- Stirnhörner: drei Abschnitte, erst nach vorn, dann nach oben gebogen
    for side in (1, -1):
        root = h.pivot(hat, (side * 3.2, -3.4, 9.3), (62, 0, side * 14), name="stirnhorn")
        box("horn_unten", HORN, (-1.15, -1.15, 0.2), (1.15, 1.15, 3.6), root)
        mid = h.pivot(hat, (0, 0, 3.3), (-24, 0, 0), root, name="stirnhorn_mitte")
        box("horn_mitte", HORN, (-0.85, -0.85, -0.3), (0.85, 0.85, 3.0), mid)
        tip = h.pivot(hat, (0, 0, 2.8), (-20, 0, 0), mid, name="stirnhorn_spitze")
        box("horn_spitze", HORN, (-0.5, -0.5, -0.3), (0.5, 0.5, 2.1), tip)
        # eigener Drehpunkt an derselben Stelle: eine zweite Farbe in "tip" wäre eine vierte Ebene
        end = h.pivot(hat, (0, 0, 2.8), (-20, 0, 0), mid, name="stirnhorn_ende")
        box("horn_ende", HORN, (-0.26, -0.26, 2.0), (0.26, 0.26, 2.9), end)

    # ---- Nackenschild
    shield = h.pivot(hat, (0, 4.7, 6.3), (-TILT, 0, 0), name="kragen")
    box("nacken", SKIN, (-4.4, -0.1, -4.4), (4.4, 1.5, 4.6), shield)

    # Rand und Zacken: gleich ausgerichtete Platten teilen sich einen Drehpunkt (spart Teile)
    shared = {}

    def turned(kind, angle):
        angle %= 90
        if (kind, angle) not in shared:
            shared[kind, angle] = h.pivot(hat, (0, 0, 0), (0, angle, 0), shield, name=f"{kind}_{angle}")
        return shared[kind, angle], angle

    def at(kind, angle, name, color, radius, half_wide, half_long, y0, y1, extra=0):
        """Würfel im Abstand radius beim Fächerwinkel angle, auf dem gemeinsamen Drehpunkt."""
        parent, base = turned(kind, angle + extra)
        a = radians(angle - base)
        x, z = radius * sin(a), radius * cos(a)
        quarter = round((angle + extra - base) / 90) % 2
        hx, hz = (half_long, half_wide) if quarter else (half_wide, half_long)
        box(name, color, (x - hx, y0, z - hz), (x + hx, y1, z + hz), parent)

    for angle in (-90, -60, -30, 0, 30, 60, 90):
        radius = PLATES[abs(angle)]
        odd = abs(angle) in (30, 90)  # Nachbarn liegen versetzt, damit nichts flimmert
        depth = 0.22 if odd else 0.0
        plate = h.pivot(hat, (0, 0, 0), (-FLARE, angle, 0), shield, name="platte")
        box("platte_zwischen" if odd else "platte", FRILL, (-2.3, 0.35 + depth, INNER), (2.3, 1.15 + depth, radius), plate)
        back = sin(radians(FLARE)) * radius
        thin = 0.15 if abs(angle) == 30 else 0.0
        at("rand", angle, "rand", SKIN, radius, 2.35, 0.55, back + 0.05 + thin, back + 1.6 - thin)
        at("zacke", angle, "zacke", HORN, radius + 0.55, 0.85, 0.85, back + 0.35 + thin, back + 1.3 - thin, extra=45)

    # Unterer Abschluss des Fächers mit einem Eckzacken
    rim, _ = turned("rand", 0)
    corner, _ = turned("zacke", 45)
    for side in (1, -1):
        x = sorted((side * 4.2, side * 7.5))
        box("rand", SKIN, (x[0], 0.55, -3.15), (x[1], 2.25, -2.1), rim)
        px, pz = side * 7.2, -3.0
        c = cos(radians(45))
        u, w = (px - pz) * c, (px + pz) * c
        box("zacke", HORN, (u - 0.8, 1.15, w - 0.8), (u + 0.8, 1.95, w + 0.8), corner)
