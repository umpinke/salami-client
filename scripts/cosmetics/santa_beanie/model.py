"""Weihnachtsmütze aus Strick: dicker weißer Rippenbund, der Zipfel wächst aus der Kuppe, knickt zur linken Seite des
Spielers und leicht nach hinten um und endet in einem Bommel neben dem Kopf.
"""
import math

from mathutils import Vector

ROT, BUND, BOMMEL, TANNE = "#b3202c", "#efe6d6", "#f3ebdc", "#1f4d38"
ABSTAND, BREIT = 1.5, 1.14  # Rippen des Bundes

# Mittellinie des Zipfels und halbe Breite der Stücke dazwischen
WEG = [(0.0, 0.2, 9.4), (0.55, 0.45, 11.5), (2.1, 1.0, 13.1), (4.3, 1.7, 13.3), (6.15, 2.3, 12.0), (7.15, 2.6, 10.0), (7.4, 2.7, 8.5)]
HALB = [4.0, 3.2, 2.5, 1.95, 1.5, 1.12]
ECKE = 0.74  # Anteil der schmalen Seite: zwei gekreuzte Würfel ergeben gebrochene Kanten


def dreh(richtung):
    """Drehung (x, y, z in Grad), die die z-Achse in diese Richtung legt."""
    d = Vector(richtung).normalized()
    return -math.degrees(math.asin(d.y)), math.degrees(math.atan2(d.x, d.z)), 0


def build(h):
    c = h.hat("santa_beanie", {"en_us": "Santa beanie", "de_de": "Weihnachtsmütze"}, anchor="head")

    def kreuz(name, color, r, low, high, parent=None):
        """Breiter Würfel quer (_x) und einer längs (_y); die Namen wählen die Rippenbilder."""
        s = r * ECKE
        h.box(c, color, (-r, -s, low), (r, s, high), parent, name=name + "_x")
        h.box(c, color, (-s, -r, low - 0.06), (s, r, high + 0.06), parent, name=name + "_y")

    # Bund: Kern und je sieben Rippen vorn/hinten und links/rechts
    h.box(c, BUND, (-5.2, -5.2, 5.0), (5.2, 5.2, 7.75), name="bund")
    for i in range(-3, 4):
        a, b = i * ABSTAND - BREIT / 2, i * ABSTAND + BREIT / 2
        h.box(c, BUND, (a, -5.65, 4.9), (b, 5.65, 7.9), name="bundrippe_y")
        h.box(c, BUND, (-5.65, a, 4.84), (5.65, b, 7.84), name="bundrippe_x")

    # Mütze über dem Kopf
    h.box(c, ROT, (-4.8, -4.8, 7.6), (4.8, 4.8, 9.5), name="muetze")
    kreuz("kuppe", ROT, 4.5, 9.3, 10.45)

    # Zipfel
    punkte = [Vector(p) for p in WEG]
    for i, r in enumerate(HALB):
        a, b = punkte[i], punkte[i + 1]
        p = h.pivot(c, a, dreh(b - a), name="zipfel_punkt")
        kreuz(f"zipfel{i}", ROT, r, -r * 0.3, (b - a).length + r * 0.22, p)

    # Bommel
    x, y, z = 7.45, 2.75, 7.1
    a, b, k = 2.0, 1.3, 1.68
    for sx, sy, sz in ((a, b, b), (b, a, b), (b, b, a), (k, k, k)):
        h.box(c, BOMMEL, (x - sx, y - sy, z - sz), (x + sx, y + sy, z + sz), name="bommel")

    # Stoffetikett in Tannengrün mit Goldkante
    h.box(c, TANNE, (-3.87, -5.85, 5.4), (-2.13, -5.5, 7.4), name="etikett")
