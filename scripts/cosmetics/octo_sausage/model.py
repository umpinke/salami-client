"""Würstchen-Krake: die Wurst aus der Brotdose in Kopfgröße. Acht beim Braten hochgerollte Beine klammern sich an den Kopf,
eins winkt, eins schwenkt eine Gabel, und quer durch die Wurst stecken gekochte Spaghetti als Zöpfe."""
import math

WURST, DUNKEL, KUSS = "#d9452f", "#8c1f24", "#ff8f8a"
NUDEL, GABEL, BACKE, GLANZ = "#ffbc74", "#ffb08a", "#ff7f98", "#ff7a52"

# Richtung rundum (0 = vorn, 90 = links), Versatz zur Seite, Ansatz (Abstand, Höhe), Winkel des ersten Glieds (180 = senkrecht
# nach unten), Knick zum zweiten, drei oder vier Längen, Breite. Jedes zweite Glied steht im rechten Winkel zum vorvorigen:
# so reichen zwei Drehpunkte für vier Glieder.
BEINE = {
    "vl": (30, 0.4, 5.9, 8.3, 156, 62, (1.7, 1.5, 1.2, 0.9), 1.8),
    "vr": (-31, -0.4, 5.9, 8.3, 157, 66, (1.7, 1.7, 1.6), 1.8),
    "sl": (68, 0, 5.0, 8.6, 112, 50, (2.7, 2.1, 2.4, 2.0), 2.5),
    "sr": (-68, 0, 5.0, 8.6, 122, 45, (2.8, 2.2, 2.2, 1.7), 2.5),
    "hl": (113, 0, 5.0, 8.3, 130, 55, (2.7, 2.1, 2.5), 2.5),
    "hr": (-113, 0, 5.0, 8.3, 152, 58, (3.5, 2.0, 2.3), 2.5),
    "rl": (155, 0, 4.9, 8.3, 134, 60, (2.4, 2.0, 2.4), 2.5),
    "rr": (-155, 0, 4.9, 8.3, 154, 50, (3.4, 2.1, 1.8), 2.5),
}
DICKE = (0.95, 0.9, 0.82, 0.72)  # halbe Dicke je Glied
W = math.sqrt(0.5)
# Bildpunkte der Schulter und ihrer Ecken. Beide Bilder haben oben zwei leere Reihen:
# Platten, die höchstens zwei Bildpunkte dick sind, zeigen an ihren Schmalseiten nur das Leere und passen ohne Splitter ineinander.
HANG, ECK = 0.495, 0.6


def build(h):
    c = h.hat("octo_sausage", {"en_us": "Octo-Sausage", "de_de": "Würstchen-Krake"}, anchor="head", slot="head", sway=4, reward="salami_octo_sausage")

    def box(name, farbe, a, b, p=None):
        h.box(c, farbe, a, b, p, name=name)

    # ---- Kuppe: unten eingezogen, dann der pralle Bauch mit gefasten Ecken, darüber eine schräge Schulter rundum
    # (der Rand reicht unsichtbar bis unter die Schulter: so trägt er mit den Fasen dasselbe Bild, bei ihm sieht man nur die dunklen Reihen)
    box("rand", DUNKEL, (-4.7, -4.7, 7.2), (4.7, 4.7, 12.2))
    box("bauch_x", WURST, (-5.55, -4.0, 8.75), (5.55, 4.0, 12.4))
    box("bauch_y", WURST, (-4.0, -5.55, 8.75), (4.0, 5.55, 12.4))
    box("kappe", "#ff9a78", (-3.1, -3.1, 12.2), (3.1, 3.1, 14.86))  # schließt bündig an die Schulter an
    diag = h.pivot(c, (0, 0, 0), (0, 0, 45), name="diag")
    box("fase", WURST, (-6.72, -1.15, 8.95), (6.72, 1.15, 12.36), diag)
    box("fase", WURST, (-1.15, -6.72, 8.95), (1.15, 6.72, 12.36), diag)
    # Schulter: von (5,55 | 12,4) schräg nach innen oben; ein Drehpunkt trägt zwei gegenüberliegende Seiten. Die Bilder schneiden
    # die Platten zu Trapezen (Seiten) und Dreiecken (Ecken) zu, die sich an den Graten treffen: eine saubere Facettenkuppel.
    aussen, v0, b, dick, lang = (12.4 + 5.55) * W, (12.4 - 5.55) * W, 8 * HANG, 1.98 * HANG, 9 * HANG
    sx = h.pivot(c, (0, 0, 0), (45, 0, 0), name="hangx")
    sy = h.pivot(c, (0, 0, 0), (45, 0, 90), name="hangy")
    for name, p in (("hangx", sx), ("hangy", sy)):
        box(name, GLANZ, (-b, v0, aussen - dick), (b, v0 + lang, aussen), p)
        box(name, GLANZ, (-b, aussen - dick, v0), (b, aussen, v0 + lang), p)
    aussen, v0, b, dick, lang = (12.36 + 6.72) * W, (12.36 - 6.72) * W, 1.5 * ECK, 1.98 * ECK, 8 * ECK
    for quer in (45, -45):
        p = h.pivot(c, (0, 0, 0), (45, 0, quer), name="eck")
        box("eck", GLANZ, (-b, v0, aussen - dick), (b, v0 + lang, aussen), p)
        box("eck", GLANZ, (-b, aussen - dick, v0), (b, aussen, v0 + lang), p)

    box("mund", KUSS, (-1.05, -6.6, 8.4), (1.05, -5.4, 9.9))

    # ---- Beine
    enden = {}
    for name, (rund, quer, ab, hoch, winkel, knick, langs, breit) in BEINE.items():
        x, z = ab, hoch
        punkte = []
        for i, lang in enumerate(langs):
            a = math.radians(winkel - (0, knick, 90, 90 + knick)[i])
            punkte.append((x, z))
            x += math.sin(a) * lang
            z += math.cos(a) * lang
        punkte.append((x, z))
        r = math.radians(rund)

        def ort(q):
            return q[0] * math.sin(r) + quer * math.cos(r), -q[0] * math.cos(r) + quer * math.sin(r), q[1]

        for start, neigung in ((0, winkel - 180), (1, winkel - knick - 90)):
            p = h.pivot(c, ort(punkte[start]), (neigung, 0, rund), name=f"bein_{name}")
            n = math.radians(neigung)
            for i in range(start, len(langs), 2):
                dx, dz = punkte[i][0] - punkte[start][0], punkte[i][1] - punkte[start][1]
                y0, z0 = -(dx * math.cos(n) - dz * math.sin(n)), dx * math.sin(n) + dz * math.cos(n)
                f = breit / 2.5
                d, b, l = DICKE[i] * f, breit / 2 - i * 0.13 * f, langs[i]
                vor, nach = d * 0.41, DICKE[i + 1] * f * 0.41 if i + 1 < len(langs) else 0.0
                teil = ("vorn" if name[0] == "v" else "glied") + "ab"[start]
                if i == 0:
                    box(teil, WURST, (-b, y0 - d, z0 - l - nach), (b, y0 + d, z0 + vor), p)
                elif i == 3:
                    box(teil, WURST, (-b, y0 - d, z0 - vor), (b, y0 + d, z0 + l), p)
                else:
                    box(teil, WURST, (-b, y0 - l - nach, z0 - d), (b, y0 + vor, z0 + d), p)
        enden[name] = ort(punkte[-1])

    # ---- Gabel mit drei Zinken: der Stiel (zugleich mittlere Zinke) steckt in der Spitze des hochgerollten rechten Beins
    halt = enden["sr"]
    g = h.pivot(c, (halt[0], halt[1], halt[2] - 0.6), (4, -16, 24), name="gabel")
    box("gabel", GABEL, (-0.27, -0.27, -0.8), (0.27, 0.27, 5.7), g)
    box("gabel", GABEL, (-1.5, -0.32, 1.9), (1.5, 0.32, 2.6), g)
    for x in (-1.47, 0.95):
        box("gabel", GABEL, (x, -0.29, 2.55), (x + 0.52, 0.29, 5.4), g)

    # ---- Spaghetti: drei Stück quer durch, in einer Schräge; außen biegen sie sich nach unten und laufen im Haargummi zusammen
    n = 0.26
    # Ort y, Höhe, Abstand außen, y im Gummi, Ende links und rechts
    STRAENGE = ((-1.25, 11.62, 8.12, -0.65, 4.1, 2.5), (-0.25, 10.57, 7.72, -0.1, 2.3, 3.3), (0.75, 9.53, 7.32, 0.45, 3.4, 2.0))
    for y, z, *_ in STRAENGE:
        box("nudel", NUDEL, (-6.5, y - n, z - n), (6.5, y + n, z + n))
    for s in (1, -1):
        for y, z, weit, eng, links, rechts in STRAENGE:
            # 45-Grad-Stück im Drehpunkt der Schulter: von (6,35 | z) schräg nach außen unten
            q0, q1, lang = (z - 6.35) * W, (z + 6.35) * W, (weit - 6.35) / W
            y0, y1 = (y + eng) / 2 - 0.33, (y + eng) / 2 + 0.33
            if s == 1:
                box("nudelb", NUDEL, (y0, q0 - lang, q1 - n), (y1, q0 + 0.1, q1 + n), sy)
            else:
                box("nudelb", NUDEL, (y0, q1 - n, q0 - lang), (y1, q1 + n, q0 + 0.1), sy)
            unten = links if s == 1 else rechts
            box("nudelh", NUDEL, (s * weit - n, eng - n, unten), (s * weit + n, eng + n, z - (weit - 6.35) + 0.1))
        box("gummi", BACKE, (s * 7.72 - 0.85, -0.95, 5.05), (s * 7.72 + 0.85, 0.95, 5.95))
    # links tanzt ein Ende aus der Reihe
    q0, q1 = (4.3 - 8.12) * W, (4.3 + 8.12) * W
    box("nudelb", NUDEL, (-0.65 - 0.3, q0 - 1.9, q1 - n), (-0.65 + 0.3, q0 + 0.2, q1 + n), sy)
