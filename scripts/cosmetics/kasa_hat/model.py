"""Reisstrohhut (Kasa): achteckiger Stufenkegel, Innenring, Kinnkordeln mit Knoten, rotes Band hinten.

Jede Stufe ist ein echtes Achteck aus vier gleichen Balken (0°, 45°, 90°, 135°), alle entlang x gebaut: sichtbar sind
von einem Balken oben (Strohhalme laufen entlang x, also von der Spitze nach außen), left/right (die kurzen
Außenkanten) und beim Rand unten. front/back der Balken stecken immer im Hut.
"""
import math

STROH, RAND = "#d6b062", "#8f6a33"
RING, ROT, KORDEL = "#7a2226", "#b3282d", "#8c2529"

# Name, Farbe, Halbmesser, z unten, z oben – bis z 8.5 muss der Halbmesser ≥ 6.4 sein (Ecke der zweiten Skin-Schicht)
STUFEN = [
    ("rand", RAND, 8.0, 6.30, 6.75),
    ("stufe_a", STROH, 7.45, 6.60, 7.60),
    ("stufe_b", STROH, 6.55, 7.40, 8.60),
    ("stufe_a", STROH, 5.40, 8.40, 9.55),
    ("stufe_b", STROH, 4.25, 9.35, 10.50),
    ("stufe_a", STROH, 3.10, 10.30, 11.40),
    ("stufe_b", STROH, 1.95, 11.20, 12.20),
    ("spitze", RAND, 0.90, 12.00, 12.85),
]


def build(h):
    c = h.hat("kasa_hat", {"en_us": "Straw hat", "de_de": "Reisstrohhut"}, anchor="head")

    def box(name, color, low, high, parent=None):
        h.box(c, color, low, high, parent=parent, name=name)

    dreh = [None] + [h.pivot(c, (0, 0, 0), (0, 0, w), name=f"dreh_{w}") for w in (90, 45, 135)]
    for name, color, r, low, high in STUFEN:
        w = r * math.tan(math.radians(22.5))
        for i, parent in enumerate(dreh):
            # je Balken 0.05 höher, sonst flimmern die übereinander liegenden Deckflächen
            box(name, color, (-r, -w, low + i * 0.05), (r, w, high + i * 0.05), parent)

    # Innenring aus Stoff, knapp über der zweiten Skin-Schicht
    box("innenring", RING, (-4.7, -4.7, 5.55), (4.7, 4.7, 6.55))

    # Kinnband: vorn eine lange, hinten eine kurze Kordel je Wange, laufen vor dem Ohr zusammen
    vorn = h.pivot(c, (0, -0.4, 6.0), (-21, 0, 0), name="kordel_vorn")
    hinten = h.pivot(c, (0, 2.9, 6.0), (-47, 0, 0), name="kordel_hinten")
    for s in (-1, 1):
        a, b = sorted((s * 4.56, s * 4.96))
        box("kordel", KORDEL, (a, -0.2, -7.25), (b, 0.2, 0.45), vorn)
        a, b = sorted((s * 4.61, s * 4.91))
        box("kordel", KORDEL, (a, -0.17, -6.6), (b, 0.17, 0.45), hinten)
    box("kordel", KORDEL, (-4.9, -3.2, -0.98), (4.9, -2.82, -0.6))
    box("knoten", KORDEL, (-0.6, -3.55, -1.25), (0.6, -2.7, -0.52))
    for s in (-1, 1):
        a, b = sorted((s * 0.15, s * 0.55))
        box("kordel_ende", KORDEL, (a, -3.35, -2.9 + 0.3 * s), (b, -2.95, -1.1))

    # Rotes Band hinten: Knoten am Innenring, zwei verschieden lange Enden
    box("bandknoten", ROT, (-0.9, 4.6, 5.3), (0.9, 5.35, 6.5))
    for s, lang, ende in ((-1, 5.2, 2.6), (1, 6.0, 3.4)):
        dicke = 0.12 if s < 0 else 0.17
        oben = h.pivot(c, (s * 0.55, 5.0, 5.7), (5, -s * 8, 0), name="band_drehpunkt")
        box("band", ROT, (-0.75, -dicke, -lang), (0.75, dicke, 0.0), oben)
        unten = h.pivot(c, (0, 0, -lang + 0.05), (16, s * 5, 0), parent=oben, name="band_knick")
        box("band_ende", ROT, (-0.7, -dicke + 0.02, -ende), (0.7, dicke - 0.02, 0.0), unten)
