"""Umhängetasche: Gurt über die linke Schulter zur rechten Hüfte, die Tasche sitzt quer auf der Brust."""
import math

STOFF, GURT, KANTE = "#25272e", "#34373f", "#3b3f49"
METALL, AKZENT = "#9aa1ad", "#ff6a2b"
OBEN, UNTEN = (3.0, 0.3), (-4.0, -9.0)  # x, z der Gurtmitte an Schulter und Hüfte
W = 0.9  # halbe Gurtbreite


def build(h):
    c = h.hat("sling_bag", {"en_us": "Sling bag", "de_de": "Umhängetasche"}, anchor="belt")
    dx, dz = OBEN[0] - UNTEN[0], OBEN[1] - UNTEN[1]
    winkel, halb = math.degrees(math.atan2(dx, dz)), math.hypot(dx, dz) / 2
    mitte = ((OBEN[0] + UNTEN[0]) / 2, (OBEN[1] + UNTEN[1]) / 2)
    vorn = h.pivot(c, (mitte[0], 0, mitte[1]), (0, winkel, 0), name="vorn")
    hinten = h.pivot(c, (mitte[0], 0, mitte[1]), (0, winkel, 0), name="hinten")

    # Gurt vorn, hinten, über die Schulter und unter dem Arm durch
    h.box(c, GURT, (-W, -2.6, -halb + 1.1), (W, -2.3, halb), vorn, name="gurt")
    h.box(c, GURT, (-W, 2.3, -halb + 1.1), (W, 2.6, halb), hinten, name="gurt")
    h.box(c, GURT, (2.0, -2.55, 0.05), (3.9, 2.55, 0.3), name="gurt_quer")
    h.box(c, KANTE, (-4.36, -2.7, -9.35), (-2.75, 2.7, -7.65), name="gurt_schlaufe")

    # Tasche: Grundkörper mit abgesetzten Ecken, Fronttasche davor
    h.box(c, STOFF, (-1.75, -4.1, -3.1), (1.75, -2.45, 2.6), vorn, name="tasche")
    h.box(c, STOFF, (-2.1, -4.0, -2.7), (2.1, -2.5, 2.2), vorn, name="tasche_breit")
    h.box(c, KANTE, (-1.45, -4.6, -2.6), (1.45, -4.0, 0.7), vorn, name="fach")
    # Reißverschluss mit Zipper
    h.box(c, AKZENT, (-1.35, -4.42, 0.95), (-0.95, -4.05, 1.65), vorn, name="zipper")
    h.box(c, AKZENT, (-1.3, -4.34, -0.35), (-1.0, -4.12, 1.0), vorn, name="zipper")
    # Schnalle oben am Gurt, Leiterschnalle hinten
    h.box(c, METALL, (-1.15, -2.85, 3.2), (1.15, -2.4, 4.3), vorn, name="schnalle")
    h.box(c, METALL, (-1.13, 2.4, 1.6), (1.13, 2.8, 2.5), hinten, name="schnalle_hinten")
