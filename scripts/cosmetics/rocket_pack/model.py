"""Raketenköcher: drei Silvesterraketen auf dem Rücken – Salami, Basilikum, Käse – mit glimmenden Lunten."""
import math

LEDER, STAB, GLUT = "#5b2a22", "#c89a62", "#ff9a3c"
#        x, Neigung, Höhe, Farbe, Spitze, Muster
RAKETEN = ((0, 0, 1.9, "#b8323a", "#7d1a22", "salami"), (2.6, 17, 0.3, "#4f9d4a", "#f6e3cf", "basilikum"), (-2.6, -17, 0.3, "#f0a23c", "#c8303a", "kaese"))


def build(h):
    c = h.hat("rocket_pack", {"en_us": "Rocket quiver", "de_de": "Raketenköcher"}, anchor="belt", slot="back", reward="silvester_rocket_pack")
    # Köcher und Gurte
    h.box(c, LEDER, (-3.1, 2.3, -10.4), (3.1, 5.4, -5.2), name="koecher")
    h.box(c, LEDER, (-3.4, 2.2, -5.9), (3.4, 5.7, -4.9), name="saum")
    h.box(c, "#f6e3cf", (-1.3, 5.35, -9.2), (1.3, 5.65, -6.6), name="schild")
    for s in (-1, 1):
        a, b = sorted((s * 1.9, s * 3.1))
        h.box(c, LEDER, (a, -2.6, -9.8), (b, -2.28, 0.1), name="gurt")
        h.box(c, LEDER, (a, -2.6, 0), (b, 2.6, 0.32), name="gurt_oben")
        h.box(c, LEDER, (a, 2.28, -5.2), (b, 2.6, 0.1), name="gurt")
    for i, (x, neigung, hoch, farbe, spitze, muster) in enumerate(RAKETEN):
        y = 4.0 if i == 0 else 3.8
        p = h.pivot(c, (x * 0.75, y, -6), (0, neigung, 0), name="rakete")
        d = h.pivot(c, (0, 0, 0), (0, 0, 45), p, name="schraeg")
        r = 1.35
        t = r * math.tan(math.radians(22.5))
        unten = 1.4 + hoch
        for eltern, e in ((p, 0), (d, 0.03)):
            for a, b, wo in ((r, t, "seite"), (t, r, "vorn")):
                h.box(c, farbe, (-a, -b, unten), (a, b, unten + 5.6 - e), eltern, name=f"huelse_{muster}_{wo}")
        for k, (br, ho) in enumerate(((1.6, 0.8), (1.15, 0.9), (0.7, 0.9), (0.3, 0.7))):
            z = unten + 5.6 + sum((0.8, 0.9, 0.9, 0.7)[:k])
            h.box(c, spitze, (-br, -br, z), (br, br, z + ho), p, name="spitze")
        h.box(c, STAB, (-0.25, -0.25, -3.4), (0.25, 0.25, unten), p, name="stab")
        h.box(c, GLUT, (0.75, 0.5, unten - 1.1), (1.05, 0.8, unten), p, name="lunte")
