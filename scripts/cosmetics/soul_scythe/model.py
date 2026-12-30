"""Seelensense: hängt schräg auf dem Rücken, Klinge unten links neben dem Bein nach oben gebogen, Seelenfeuer am Gelenk."""
import math

STIEL, EISEN, KLINGE, FEUER = "#2a1a20", "#1a1218", "#25303a", "#5ff0f0"
Y = 3.25
#          Winkel (0 = hoch, + = links), Länge, Breite am Anfang und Ende
BOGEN = ((62, 3.6, 4.0), (42, 3.5, 3.7), (22, 3.4, 3.1), (2, 3.2, 2.35), (-18, 2.8, 1.5), (-36, 2.1, 0.75))


def build(h):
    c = h.hat("soul_scythe", {"en_us": "Soul Scythe", "de_de": "Seelensense"}, anchor="belt", slot="back", glow=True, reward="shop_soul_scythe")
    stiel = h.pivot(c, (0, Y, -5.6), (0, -36, 0), name="stiel")
    h.box(c, STIEL, (-0.42, -0.42, -9.6), (0.42, 0.42, 10.2), stiel, name="stiel")
    for z in (-6.2, -1.0, 4.6):
        h.box(c, EISEN, (-0.62, -0.62, z), (0.62, 0.62, z + 0.7), stiel, name="ring")
    h.box(c, EISEN, (-0.7, -0.7, 9.4), (0.7, 0.7, 10.6), stiel, name="knauf")
    h.box(c, FEUER, (-0.3, -0.3, 10.6), (0.3, 0.3, 11.7), stiel, name="glut")
    # Gelenk mit Seelenlaterne
    h.box(c, EISEN, (-1.15, -0.85, -10.6), (1.15, 0.85, -8.7), stiel, name="gelenk")
    h.box(c, FEUER, (-0.65, -1.0, -10.15), (0.65, 1.0, -9.15), stiel, name="glut")
    h.box(c, EISEN, (-0.3, -0.3, -12.2), (0.3, 0.3, -10.6), stiel, name="dorn")
    a = math.radians(-36)
    x, z = -9.6 * math.sin(a), -5.6 - 9.6 * math.cos(a)
    for i, (winkel, lang, breit) in enumerate(BOGEN):
        p = h.pivot(c, (x, Y, z), (0, winkel, 0), name="klinge")
        d = 0.24 - i * 0.02
        h.box(c, KLINGE, (-breit * 0.62, -d, -0.35), (breit * 0.38, d, lang + 0.1), p, name=f"klinge{i}")
        x += math.sin(math.radians(winkel)) * lang
        z += math.cos(math.radians(winkel)) * lang
    # Seelenflammen, die von der Klinge aufsteigen
    for fx, fy, fz, r in ((3.9, 4.1, -8.2, 0.3), (12.9, 3.0, -4.4, 0.26), (9.0, 3.9, -7.4, 0.2), (13.6, 3.5, -8.2, 0.2), (8.6, 3.1, 1.4, 0.24)):
        h.box(c, FEUER, (fx - r, fy - r, fz - r), (fx + r, fy + r, fz + r * 1.6), name="glut")
