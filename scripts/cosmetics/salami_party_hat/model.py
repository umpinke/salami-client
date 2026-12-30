"""Salami-Partyhut: spitzer Hut aus Salamiringen und cremefarbenen Ringen, vorn eine Salamischeibe, oben sprüht eine Wunderkerze."""
import math

ROT, CREME, GRUEN, GLUT = "#b8323a", "#f6e3cf", "#4f9d4a", "#ffb35c"
STUFEN = ((3.7, 2.0, ROT), (3.2, 1.8, CREME), (2.65, 1.8, ROT), (2.1, 1.8, CREME), (1.5, 1.7, ROT), (0.9, 1.5, CREME))


def build(h):
    c = h.hat("salami_party_hat", {"en_us": "Salami party hat", "de_de": "Salami-Partyhut"}, anchor="head", reward="silvester_party_hat")
    m = h.pivot(c, (0, 0, 7.7), (-5, 7, 0), name="hut")
    d = h.pivot(c, (0, 0, 0), (0, 0, 45), m, name="schraeg")
    z = 0.0
    for i, (r, hoch, farbe) in enumerate(STUFEN):
        t = r * math.tan(math.radians(22.5))
        art = "wurst" if farbe == ROT else "creme"
        for eltern, e in ((m, 0), (d, 0.03)):
            h.box(c, farbe, (-r, -t, z), (r, t, z + hoch - e), eltern, name=art + "_seite")
            h.box(c, farbe, (-t, -r, z), (t, r, z + hoch - e), eltern, name=art + "_vorn")
        z += hoch
    # Basilikum-Kranz als Krempe
    for eltern in (m, d):
        h.box(c, GRUEN, (-4.3, -1.6, -0.35), (4.3, 1.6, 0.45), eltern, name="kranz")
        h.box(c, GRUEN, (-1.6, -4.3, -0.35), (1.6, 4.3, 0.45), eltern, name="kranz")
    # große Scheibe vorn, schräg angelehnt
    s = h.pivot(c, (0, -3.75, 3.2), (-15, 0, 0), m, name="scheibe")
    for a, b in ((2.0, 1.0), (1.55, 1.55), (1.0, 2.0)):
        h.box(c, "#7d1a22", (-a, -0.28, -b), (a, 0.28, b), s, name="rand")
    h.box(c, ROT, (-2.0, -0.36, -2.0), (2.0, -0.3, 2.0), s, name="scheibe")
    # Wunderkerze: Stiel und drei gekreuzte Funkensterne
    h.box(c, "#5a4a44", (-0.16, -0.16, z), (0.16, 0.16, z + 1.6), m, name="stiel")
    for k, (rx, rz) in enumerate(((0, 0), (0, 45), (90, 0))):
        f = h.pivot(c, (0, 0, z + 2.7), (rx, 0, rz), m, name="funken")
        h.box(c, GLUT, (-2.4, -0.03, -2.4), (2.4, 0.03, 2.4), f, name="funken")
    h.box(c, "#fff6dd", (-0.45, -0.45, z + 2.25), (0.45, 0.45, z + 3.15), m, name="kern")
