"""Eulenfalter-Flügel: vier samtige Falterflügel. Von hinten ein Eulengesicht (Augen auf den oberen Flügeln, Federwangen
auf den unteren, der Falterleib ist der Schnabel), von vorn dunkle Flügel mit glühendem Saum, Pelzkragen und Fühlern.
Oben und unten je Seite ein schwingender Drehpunkt; die Umrisse schneidet die Textur aus (Raster T, siehe texture.py).
"""

T = 0.8  # Kantenlänge eines Bildpunkts
PFLAUME, WEIN, ROST, IRIS, PINK, NACHT, CREME = "#2a1233", "#6e2548", "#c8552b", "#ff9a2b", "#ff3f8e", "#0d0612", "#ffe9cf"
#        Drehpunkt, Grad nach hinten, linke obere Ecke (außen, hoch), Spalten, Zeilen – Ecke/Raster wie in texture.py
OBEN = ((1.0, 4.7, -4.0), 24, (0.0, 13.6), 22, 22)
UNTEN = ((1.0, 4.1, -6.0), 18, (0.0, 3.2), 17, 17)
AUGE = (7.2, 2.4)  # Mitte des Auges auf dem oberen Flügel


def build(h):
    c = h.hat("owl_moth_wings", {"en_us": "Owl Moth Wings", "de_de": "Eulenfalter-Flügel"}, anchor="wings", glow=True, reward="shop_owl_moth_wings")

    for s, tag in ((1, "l"), (-1, "r")):
        def fluegel(name, werte, schwung):
            (x, y, z), grad, (u, v), b, n = werte
            p = h.pivot(c, (x * s, y, z), (0, 0, grad * s), name=f"{name}_{tag}")
            p["swing"] = [0, schwung[0] * s, schwung[1] * s]
            links, rechts = sorted((u * s, (u + b * T) * s))
            h.box(c, PFLAUME, (links, -0.06, v - n * T), (rechts, 0.06, v), p, name=f"{name}_{tag}")
            return p

        oben = fluegel("oben", OBEN, (7, 2))
        fluegel("unten", UNTEN, (5, -2))

        # Auge: zwei runde Scheiben (Textur schneidet den Kreis), darunter Klötze für die Seiten, Pupille, Glanzpunkte
        ax, az = AUGE[0] * s, AUGE[1]

        def klotz(name, farbe, breit, hoch, y0, y1, dx=0.0, dz=0.0):
            h.box(c, farbe, (ax + (dx - breit / 2) * T, y0, az + (dz - hoch / 2) * T), (ax + (dx + breit / 2) * T, y1, az + (dz + hoch / 2) * T), oben, name=name)

        klotz("ring", PINK, 12, 12, 0.45, 0.55)
        for b, n, i in ((12, 4, 0), (10, 8, 1), (6, 12, 2)):
            klotz("ringrand", "#a3205f", b - 0.1, n - 0.1, 0.1, 0.44 - i * 0.03)
        klotz("iris", IRIS, 10, 10, 0.95, 1.05)
        for b, n, i in ((10, 4, 0), (8, 8, 1), (4, 10, 2)):
            klotz("irisrand", ROST, b - 0.1, n - 0.1, 0.5, 0.94 - i * 0.03)
        klotz("pupille", NACHT, 4, 2, 1.0, 1.4)
        klotz("pupille", NACHT, 2, 4, 1.0, 1.43)
        klotz("glanz", CREME, 1, 1, 1.0, 1.6, -1.5, 1.5)
        klotz("schimmer", PINK, 1, 1, 1.0, 1.5, 1.5, -1.5)

        # Braue: zwei gestaffelte Federn schräg über dem Auge, die Spitzen stehen als Ohrbüschel ab
        f = h.pivot(c, (1.4 * s, 1.2, 3.2), (0, 52 * s, 0), oben, name="braue")
        for dx, lang, y in ((-1.5, 10.0, 0.0), (0.0, 12.6, 0.22)):
            h.box(c, WEIN, (dx * s - 1.5 * T, y - 0.06, -0.4), (dx * s + 1.5 * T, y + 0.06, lang), f, name="braue")

        # Fühler: über die Schulter nach vorn und außen
        f = h.pivot(c, (2.0 * s, 4.6, -1.3), (20, 54 * s, 0), name="fuehler")
        h.box(c, ROST, (-0.2, -0.2, 0), (0.2, 0.2, 6.2), f, name="stiel")
        g = h.pivot(c, (0, 0, 6.0), (10, -34 * s, 0), f, name="fuehler")
        h.box(c, CREME, (-2.5 * T, -0.06, 0), (2.5 * T, 0.06, 12 * T), g, name="fuehler")

    # Leib: Pelz zwischen den Flügeln, nach unten der Schnabel
    h.box(c, WEIN, (-2.0, 3.0, -5.4), (2.0, 6.9, -0.6), name="pelz")
    k = h.pivot(c, (0, 6.6, -2.4), (-7, 0, 0), name="schnabel")
    for b, t, hoch, tief in ((1.75, 1.3, 0.0, -2.6), (1.4, 1.6, -2.5, -5.2), (1.0, 1.25, -5.1, -7.4), (0.5, 0.75, -7.3, -9.4)):
        h.box(c, IRIS, (-b, -t, tief), (b, t, hoch), k, name="schnabel")
    # Kragen vorn: zwei Lagen Pelz
    h.box(c, WEIN, (-4.0, -2.62, -0.05 - 5 * T), (4.0, -2.4, -0.05), name="kragen")
    h.box(c, WEIN, (-4.0, -2.95, 0.75 - 4 * T), (4.0, -2.7, -0.05), name="kragen")
