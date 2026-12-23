"""Schneekugel-Kumpel: Holzsockel mit Gesicht, Beinchen und Fäustlingen, darüber die Glaskugel (nur Kanten und Glanz) mit
Tannenbaum im Schnee.
"""
HOLZ, KANTE, GOLD = "#8a5a37", "#6b4228", "#d9ae4a"
ROT, WEISS, GLAS = "#c3202e", "#f7f3ea", "#dcecf3"
TANNE, STAMM, AUGE = "#235c42", "#5b3a24", "#231a17"

BODEN = 3.1   # Oberkante Sockel über den Füßen
R = 2.45
S = R * 16 / 20  # Kugel: halbe Breite außen und an der Stufe (zwei Bildpunkte von 20)
MASS = 0.82


def build(h):
    c = h.hat("snowglobe_buddy", {"en_us": "Snow globe buddy", "de_de": "Schneekugel-Kumpel"}, anchor="shoulder", bob=0.6, sway=6, buddy=True)
    ax, ay, az = h.SHOULDER_ANCHOR

    def box(name, color, low, high, parent=None):
        if parent is None:
            low, high = [tuple(p * MASS + a for p, a in zip(ecke, (ax, ay, az))) for ecke in (low, high)]
        h.box(c, color, low, high, parent, name=name)

    # ---- Beinchen mit Stiefeln
    for s in (-1, 1):
        x = s * 1.05
        box("bein", KANTE, (x - 0.42, -0.4, 0.55), (x + 0.42, 0.44, 1.2))
        box("stiefel", ROT, (x - 0.58, -0.95, 0.0), (x + 0.58, 0.55, 0.65))

    # ---- Sockel
    box("sockel_fuss", KANTE, (-2.45, -2.45, 0.95), (2.45, 2.45, 1.4))
    box("sockel", HOLZ, (-2.2, -2.2, 1.3), (2.2, 2.2, 2.8))
    box("sockel_ring", GOLD, (-2.55, -2.55, 2.72), (2.55, 2.55, BODEN))

    # Gesicht
    for s in (-1, 1):
        x = s * 0.95
        box("auge", AUGE, (x - 0.27, -2.34, 1.62), (x + 0.27, -2.15, 2.42))
        box("glanz", WEISS, (x - 0.19, -2.42, 2.1), (x + 0.05, -2.3, 2.32))

    # Ärmchen mit Fäustlingen
    for s in (-1, 1):
        p = h.pivot(c, (ax + s * 2.1 * MASS, ay - 0.2, az + 2.3 * MASS), (24, s * 148, 0), name="arm")
        box("arm", KANTE, (-0.24, -0.24, 0.0), (0.24, 0.24, 0.6), p)
        box("faust", ROT, (-0.38, -0.38, 0.5), (0.38, 0.38, 1.25), p)

    # ---- Kugel: drei gekreuzte Würfel, gezeichnet werden nur Rand und Glanz
    z = BODEN + S + 0.09  # die unterste Scheibe steckt im Sockel
    for name, (x, y, w) in (("glas_x", (R, S, S)), ("glas_y", (S, R, S)), ("glas_z", (S, S, R))):
        box(name, GLAS, (-x, -y, z - w), (x, y, z + w))

    k = S * 8 / 12  # Kuppe auf dem offenen Ring der oberen Scheibe
    box("kuppe", GLAS, (-k, -k, z + R), (k, k, z + R + 0.34))

    # Schnee, Baum, Flocken
    box("schnee", WEISS, (-2.25, -1.85, BODEN - 0.1), (2.25, 1.85, BODEN + 0.42))
    box("schnee", WEISS, (-1.85, -2.25, BODEN - 0.1), (1.85, 2.25, BODEN + 0.48))
    box("schnee", WEISS, (-1.35, -1.2, BODEN + 0.4), (1.2, 1.35, BODEN + 0.72))
    box("stamm", STAMM, (-0.25, -0.25, BODEN + 0.6), (0.25, 0.25, BODEN + 1.2))
    u = BODEN + 0.95
    for i, (r, unten, oben) in enumerate(((1.3, 0.0, 0.8), (0.98, 0.7, 1.45), (0.66, 1.35, 2.05), (0.34, 1.95, 2.55))):
        box(f"baum{i}", TANNE, (-r, -r, u + unten), (r, r, u + oben))
    box("stern", GOLD, (-0.24, -0.24, u + 2.5), (0.24, 0.24, u + 2.95))
    for x, y, hoch in ((-1.7, -1.1, 2.0), (1.5, -1.3, 2.6), (-0.9, -1.4, 3.2), (1.7, 0.9, 1.8), (-1.5, 1.0, 2.8), (0.8, 1.4, 3.3)):
        box("flocke", WEISS, (x - 0.13, y - 0.13, BODEN + hoch), (x + 0.13, y + 0.13, BODEN + hoch + 0.26))
