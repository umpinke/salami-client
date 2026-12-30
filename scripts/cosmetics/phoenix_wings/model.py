"""Phönixflügel: aufgefächerte Flammenfedern von Salamirot über Orange bis fast Weiß an den Spitzen."""
import math

ARM, FEDER, FUNKE = "#7a1420", "#e8502c", "#ffa04a"
ROOT = (1.5, 3.4, -4.2)
#          Ansatz (außen, hoch), Winkel (0 = runter, 90 = waagrecht, 180 = hoch), Länge, halbe Breite
FEDERN = ((9.6, 8.6, 128, 9.6, 1.15), (9.0, 8.2, 104, 11.2, 1.25), (7.6, 7.2, 82, 11.8, 1.3), (5.8, 5.6, 61, 11.4, 1.3), (4.0, 3.8, 41, 10.6, 1.25), (2.2, 1.6, 21, 9.0, 1.15))
DECK = ((8.6, 7.8, 108, 4.8, 1.7), (6.2, 5.8, 74, 5.2, 1.75), (3.4, 3.2, 40, 4.8, 1.7))
KNOCHEN = (((-0.8, -0.8), (5.6, 5.8), 1.0), ((5.0, 5.4), (10.4, 9.4), 0.8))


def build(h):
    c = h.hat("phoenix_wings", {"en_us": "Phoenix Wings", "de_de": "Phönixflügel"}, anchor="wings", glow=True, reward="shop_phoenix_wings")
    for s, tag in ((1, "l"), (-1, "r")):
        w = h.pivot(c, (ROOT[0] * s, ROOT[1], ROOT[2]), (0, 0, 24 * s), name=f"fluegel_{tag}")
        w["swing"] = [0, 7 * s, 11 * s]
        for (x0, z0), (x1, z1), b in KNOCHEN:
            dx, dz = x1 - x0, z1 - z0
            p = h.pivot(c, (x0 * s, 0, z0), (0, math.degrees(math.atan2(dx, dz)) * s, 0), w, name="arm")
            h.box(c, ARM, (-b, -0.62, 0), (b, 0.62, math.hypot(dx, dz)), p, name="arm")
        for i, (x, z, winkel, lang, b) in enumerate(FEDERN):
            y = (i % 2) * 0.34 - 0.17
            p = h.pivot(c, (x * s, y, z), (0, -winkel * s, 0), w, name="feder")
            # ein Würfel je Feder, die Spitze schneidet die Textur aus
            h.box(c, FEDER, (-b, -0.15, -lang), (b, 0.15, 0.4), p, name=f"feder_{tag}")
        # Deckfedern: drei breite, kurze über den Ansätzen
        for x, z, winkel, lang, b in DECK:
            p = h.pivot(c, (x * s, 0, z), (0, -winkel * s, 0), w, name="deck")
            h.box(c, ARM, (-b, -0.46, -lang), (b, 0.46, 0.5), p, name=f"deck_{tag}")
        for x, z, r in ((19.0, 1.0, 0.32), (15.6, 16.2, 0.28), (20.6, 9.4, 0.36), (9.8, -9.4, 0.28)):
            h.box(c, FUNKE, (x * s - r, -r, z - r), (x * s + r, r, z + r), w, name="funke")
