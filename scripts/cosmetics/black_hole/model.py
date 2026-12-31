"""Schwarzes Loch: lochschwarze Kugel, um die sich eine brennende Glutscheibe krümmt (vorn UND hinten fällt sie nach außen
ab, so zeigt sie jedem Betrachter ihre helle Oberseite), dahinter der verbogene Lichtbogen. Außen ein angebissener
Ringplanet, zu Fäden gezogene Gesteinssplitter und eine türkise Socke, die sich gerade auflöst."""
import math

LOCH, GLUT, SAUM, STEIN, SOCKE = "#07050b", "#ff7a3f", "#a03ad0", "#4d2f66", "#5ff0e6"
BEERE = "#8a3a8c"
MITTE = (0.0, 0.0, 13.2)
VORN, HINTEN, ROLL = 27, 20, -12  # Gefälle der beiden Scheibenhälften, seitliche Neigung
#           Richtung (0 = vorn, + = links), Abstand, Höhe über der Scheibe, halbe Kante, Länge des Schweifs
SPLITTER = ((38, 8.8, 0.8, 0.6, 4.5), (-128, 9.2, 1.7, 0.75, 4.8), (166, 9.0, 1.0, 0.62, 4.5))


def gefaelle(winkel):
    """Steigung der Scheibe zur Mitte hin, in Grad, für diese Richtung"""
    k = math.cos(math.radians(winkel))
    return math.degrees(math.atan(math.tan(math.radians(VORN if k > 0 else HINTEN)) * abs(k)))


def um(radius, winkel, z=0.0):
    """Punkt über der gekrümmten Scheibe"""
    a = math.radians(winkel)
    return radius * math.sin(a), -radius * math.cos(a), z - radius * math.tan(math.radians(gefaelle(winkel)))


def build(h):
    c = h.hat("black_hole", {"en_us": "Black Hole", "de_de": "Schwarzes Loch"}, anchor="head", slot="top", glow=True, bob=1, sway=40, reward="shop_black_hole")

    # ---- Kugel: fünf Pixel, aus gestuften Lagen
    k = h.pivot(c, MITTE, (0, 0, 0), name="kugel")
    for a, b, d in ((2.5, 1.45, 1.45), (1.5, 2.5, 1.5), (1.4, 1.4, 2.5), (2.1, 2.1, 1.35), (2.15, 1.3, 2.05), (1.35, 2.05, 2.1)):
        h.box(c, LOCH, (-a, -b, -d), (a, b, d), k, name="loch")

    # ---- Lichtbogen: steht ganz hinter der Kugel
    b = h.pivot(c, (0, 2.56, MITTE[2] + 0.05), (0, ROLL * 0.5, 0), name="bogen_punkt")
    h.box(c, GLUT, (-5.5, 0, -1.0), (5.5, 0.06, 5.5), b, name="bogen")

    # ---- Glutscheibe: zwei Hälften mit demselben (punktgleichen) Bild, darüber je eine Lage Lichtschweife
    s = h.pivot(c, MITTE, (0, ROLL, 0), name="ebene")
    for grad, dreh in ((VORN, 0), (HINTEN, 180)):
        p = h.pivot(c, (0, 0, 0), (grad, 0, dreh), s, name="haelfte")
        h.box(c, GLUT, (-8, -8, -0.03), (8, 0, 0.03), p, name="scheibe")
        h.box(c, SAUM, (-8, -8, 0.32), (8, 0, 0.38), p, name="saum")

    # ---- Splitter: Brocken außen, zur Mitte hin zum Faden gezogen (örtlich +y = zur Mitte)
    for w, r, z, g, lang in SPLITTER:
        p = h.pivot(c, um(r, w, z), (gefaelle(w) + 4, -12, w + 24), s, name="splitter")
        h.box(c, STEIN, (-g, -g * 1.0, -g * 0.7), (g * 0.8, g * 0.7, g * 0.85), p, name="stein")
        h.box(c, STEIN, (-g * 0.65, -g * 1.45, -g * 0.95), (g * 1.0, g * 0.3, g * 0.55), p, name="stein")
        h.box(c, STEIN, (-g * 0.7, g * 0.6, -g * 0.5), (g * 0.6, g * 1.25, g * 0.55), p, name="stein")
        h.box(c, GLUT, (-1.05, -g * 0.6, -0.03), (1.05, -g * 0.6 + lang, 0.03), p, name="faden")

    # ---- Ringplanet aus Wolkenbändern: die Bissfläche (+y) zeigt nach vorn zur Mitte
    ort = um(8.7, 84, 1.3)
    p = h.pivot(c, ort, (22, 0, 128), s, name="planet")
    for unten, oben, r, art in ((-1.65, -1.05, 1.05, "band_b"), (-1.05, -0.4, 1.5, "band_a"), (-0.4, 0.25, 1.75, "band_b"), (0.25, 0.95, 1.5, "band_a"), (0.95, 1.5, 1.05, "band_b")):
        h.box(c, BEERE, (-r, -r * 0.6, unten), (r, 0.7, oben), p, name=art)
        if r > 1.2:
            h.box(c, BEERE, (-r * 0.6, -r, unten + 0.03), (r * 0.6, 0.1, oben - 0.03), p, name=art)
    h.box(c, GLUT, (-1.6, 0.7, -1.6), (1.6, 0.76, 1.6), p, name="biss")
    h.box(c, BEERE, (-1.72, 0.7, -0.37), (-1.1, 1.5, 0.22), p, name="band_b")      # hier steht die Kruste noch
    h.box(c, BEERE, (-1.47, 0.7, -1.0), (-0.2, 1.15, -0.43), p, name="band_a")
    r = h.pivot(c, ort, (16, 26, 20), s, name="ring_punkt")
    h.box(c, "#ffb06a", (-3, -3, -0.03), (3, 3, 0.03), r, name="ring")
    for x, y, z, g in ((1.2, 1.5, 0.8, 0.4), (1.4, 2.2, -0.2, 0.32), (1.6, 2.85, -0.5, 0.24), (1.9, 3.4, -0.9, 0.17)):
        h.box(c, "#ff6a86", (x - g, y - g, z - g), (x + g, y + g, z + g), p, name="brocken")

    # ---- Socke: Bündchen, Schaft, Fuß; am Zeh zieht das Loch einen Faden heraus
    q = h.pivot(c, um(8.5, -80, 1.7), (18, -20, 8), s, name="socke")
    h.box(c, SOCKE, (-0.55, -0.5, -0.3), (0.55, 0.6, 1.5), q, name="schaft")
    h.box(c, SOCKE, (-0.65, -0.6, 1.3), (0.65, 0.7, 1.9), q, name="bund")
    h.box(c, "#1a5560", (-0.42, -0.37, 1.8), (0.42, 0.47, 1.94), q, name="innen")
    h.box(c, SOCKE, (-0.52, -0.54, -1.0), (1.7, 0.56, -0.05), q, name="fuss")
    h.box(c, SOCKE, (1.65, -0.09, -0.6), (3.4, 0.09, -0.42), q, name="garn")
