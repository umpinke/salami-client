"""Pizza-Kreissäge: Pizzaschneider in Waffengröße, schräg auf dem Rücken.

Der Zahnkranz besteht aus acht Drehpunkten in der Mitte, je 22,5 Grad gedreht; ein Streifen durch die Mitte trägt zwei gegenüberliegende Zähne.
Die Schneide ist die gerade Kante des Würfels und zeigt zur Mitte, der Zahnrücken fällt als Treppe ab (durchsichtige Bildpunkte).
"""
import math

STAHL, STAHL_H, GLUT, WURST, KAESE = "#2a1b1c", "#573a36", "#ff8a35", "#9c2430", "#ffc95a"
LEDER, BLATT = "#4a1f22", "#4f9a44"
MX, MZ = 0.7, -8.6          # Mitte des Blatts: Zahnspitzen bleiben unter dem Kopf
KIPP = -37                  # Griff zeigt über die rechte Schulter
Y = 3.8                     # Mittelebene des Blatts
R = 6.5                     # Stahlscheibe
ZAEHNE = 8                  # Drehpunkte im Zahnkranz, jeder trägt zwei Zähne
OBEN, UNTEN = (-3.0, 0.3), (3.6, -8.8)


def build(h):
    c = h.hat("pizza_buzzsaw", {"en_us": "Pizza Buzzsaw", "de_de": "Pizza-Kreissäge"}, anchor="belt", slot="back", glow=True, reward="salami_pizza_buzzsaw")

    # ---- Blatt: ruckelt leicht um die Nabe
    s = h.pivot(c, (MX, Y, MZ), (0, 0, 0), name="saege")
    s["swing"] = [0, 9, 0]
    for i, (x, z) in enumerate(((6.1, 2.3), (4.5, 4.5), (2.3, 6.1))):
        h.box(c, STAHL, (-x, -0.24 + i * 0.03, -z), (x, 0.2 - i * 0.03, z), s, name="kern")
    for i in range(ZAEHNE):
        p = h.pivot(c, (0, 0, 0), (0, i * 180 / ZAEHNE, 0), s, name=f"kranz{i}")
        d = 0.4 - i % 2 * 0.12 - i * 0.012          # abwechselnd geschränkt
        h.box(c, GLUT, (-1.35, -0.12, -8.8), (1.35, d, 8.8), p, name="zahn")
    h.box(c, STAHL_H, (-R, 0.24, -R), (R, 0.46, R), s, name="scheibe")

    # ---- Gabel und Griff
    g = h.pivot(c, (MX, Y, MZ), (0, KIPP, 0), name="griff")
    h.box(c, STAHL_H, (-1.0, -0.95, -0.9), (1.0, -0.5, 9.0), g, name="zinke_voll")
    h.box(c, STAHL_H, (-1.0, 0.56, -0.9), (1.0, 1.0, 6.6), g, name="zinke_voll")
    h.box(c, STAHL_H, (-1.5, 0.53, 6.5), (1.5, 1.02, 8.9), g, name="zinke_voll")
    h.box(c, STAHL_H, (-1.5, 1.0, 0.0), (1.5, 1.07, 9.0), g, name="zinke")
    h.box(c, STAHL_H, (-1.75, -1.05, 8.8), (1.75, 1.2, 9.9), g, name="eisen")
    for x in (-1.2, 1.2):
        h.box(c, GLUT, (x - 0.27, -1.12, 9.08), (x + 0.27, 1.34, 9.6), g, name="glut")
    h.box(c, STAHL_H, (-0.8, -0.8, 9.8), (0.8, 0.8, 10.4), g, name="eisen_kurz")
    h.box(c, WURST, (-1.0, -1.0, 10.9), (1.0, 1.0, 17.4), g, name="wicklung")
    for z in (10.2, 17.3):
        h.box(c, STAHL_H, (-1.25, -1.25, z), (1.25, 1.25, z + 0.75), g, name="eisen")
    h.box(c, STAHL_H, (-0.9, -0.9, 18.0), (0.9, 0.9, 19.1), g, name="eisen_kurz")
    h.box(c, GLUT, (-0.5, -0.5, 19.1), (0.5, 0.5, 19.7), g, name="glut")

    # ---- Nabe: Salamischeibe
    for w0, w1, y in ((1.45, 1.95, 1.5), (1.95, 1.45, 1.47)):
        h.box(c, WURST, (-w0, 0.5, -w1), (w0, y, w1), g, name="nabe_kern")
    h.box(c, WURST, (-2.3, 1.4, -2.3), (2.3, 1.62, 2.3), g, name="salami")

    # ---- Käse und Basilikum: nur die beiden Fäden laufen zwischen zwei Zähnen über den Rand
    h.box(c, KAESE, (-2.6, 0.5, -6.5), (2.4, 0.95, -3.0), s, name="lache")
    for x, z, lang, sw in ((MX - 1.6, MZ - 6.0, 4.4, 9), (MX + 1.65, MZ - 5.9, 2.9, 12)):
        k = h.pivot(c, (x, Y + 0.6, z), (0, 0, 0), name="kaese")
        k["swing"] = [5, sw, 0]
        for i, (w, t, o, u) in enumerate(((0.45, 0.33, 0.5, -1.0), (0.36, 0.3, -1.0, -2.0), (0.28, 0.27, -2.0, -lang), (0.38, 0.35, -lang, -lang - 0.6))):
            h.box(c, KAESE, (-w, -t, u), (w, t, o), k, name="faden")
        h.box(c, KAESE, (-0.49, -0.41, -lang - 2.0), (0.49, 0.41, -lang - 0.6), k, name="tropfen")
        h.box(c, KAESE, (-0.32, -0.28, -lang - 2.35), (0.32, 0.28, -lang - 2.0), k, name="spitze")
    b = h.pivot(c, (MX + 5.0, Y + 0.72, MZ - 1.0), (-5, -30, 0), name="basilikum")
    b["swing"] = [8, 10, 0]
    h.box(c, BLATT, (-1.65, -0.05, -4.9), (1.65, 0.1, 0.1), b, name="blatt")

    # ---- Funken: fliegen einer Zahnspitze hinterher
    for w, r, k in ((64, 9.3, 0.25), (71, 9.9, 0.2), (80, 10.7, 0.15)):
        x, z = MX + r * math.sin(math.radians(w)), MZ + r * math.cos(math.radians(w))
        h.box(c, GLUT, (x - k, Y + 0.1 - k, z - k), (x + k, Y + 0.1 + k, z + k), name="funke")

    # ---- Gurt quer über die Brust
    dx, dz = OBEN[0] - UNTEN[0], OBEN[1] - UNTEN[1]
    winkel, halb = math.degrees(math.atan2(dx, dz)), math.hypot(dx, dz) / 2
    p = h.pivot(c, ((OBEN[0] + UNTEN[0]) / 2, 0, (OBEN[1] + UNTEN[1]) / 2), (0, winkel, 0), name="gurt_punkt")
    W = 0.75
    h.box(c, LEDER, (-W, -2.62, -halb), (W, -2.32, halb), p, name="gurt")
    h.box(c, LEDER, (-W, 2.3, -halb), (W, 2.6, halb), p, name="gurt")
    h.box(c, WURST, (-1.25, -2.86, -0.9), (1.25, -2.58, 1.6), p, name="schnalle")
    h.box(c, STAHL_H, (-3.7, -2.55, 0.04), (-2.2, 2.55, 0.28), name="gurt_eisen")
    h.box(c, STAHL_H, (3.0, -2.7, -9.6), (4.04, 2.7, -8.1), name="gurt_eisen")
