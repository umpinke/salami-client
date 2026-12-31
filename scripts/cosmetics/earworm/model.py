"""Ohrwurm: links singt der Vorderkörper mit Kopfhörern in sein Mikrofon, rechts ringelt sich das Schwanzende."""
import math

PINK, RING, GURT, NEON, DUNKEL = "#ff5fa2", "#c92f7c", "#ff86b8", "#28e5d5", "#1a0f22"
#        Neigung (0 = hoch, 90 = nach außen), Lehne nach vorn, Drehung um die Hochachse, Länge, halbe Dicke
VORN = ((97, -3, 0, 1.8, 1.3), (71, 2, 0, 1.6, 1.36), (43, 6, 0, 1.6, 1.42), (14, 5, 0, 1.9, 1.52), (-10, 2, 0, 1.6, 1.34))
HINTEN = ((97, 0, 0, 2.7, 1.05), (54, 10, 4, 2.3, 0.92), (6, 17, 8, 2.2, 0.78), (-48, 22, 12, 2.1, 0.63), (-104, 24, 14, 1.8, 0.48), (-160, 22, 14, 1.4, 0.34))
RUND = ((1, 0.5), (0.8, 0.8), (0.5, 1))
SCHLANK = ((1, 0.64), (0.64, 1))
OHR = 3.5


def drehen(rot, p):
    """Punkt p um x, dann y, dann z gedreht – so rechnen auch die Drehpunkte."""
    x, y, z = p
    a, b, c = (math.radians(w) for w in rot)
    y, z = y * math.cos(a) - z * math.sin(a), y * math.sin(a) + z * math.cos(a)
    x, z = x * math.cos(b) + z * math.sin(b), z * math.cos(b) - x * math.sin(b)
    return x * math.cos(c) - y * math.sin(c), x * math.sin(c) + y * math.cos(c), z


def plus(a, b):
    return tuple(i + k for i, k in zip(a, b))


def build(h):
    c = h.hat("earworm", {"en_us": "Earworm", "de_de": "Ohrwurm"}, anchor="head", slot="top", glow=True, reward="shop_earworm")

    def strecke(glieder, s, ort, tag, form):
        """Kette aus runden Gliedern; an den Knicken schieben sie sich ineinander. Gibt alle Gelenke zurück."""
        orte = [ort]
        for i, (neigung, lehne, dreh, lang, r) in enumerate(glieder):
            rot = (lehne, s * neigung, s * dreh)
            p = h.pivot(c, ort, rot, name=f"glied_{tag}{i}")
            name = "gurt" if (tag, i) == ("v", 3) else "spitze" if (tag, i) == ("h", 5) else "haut"
            for n, (a, b) in enumerate(form):
                e = r * 0.26 - n * 0.04
                h.box(c, GURT if name == "gurt" else RING, (-a * r, -b * r, -e), (a * r, b * r, lang + (e if (tag, i) != ("v", 4) else -0.5 - n * 0.04)), p, name=name)
            ort = plus(ort, drehen(rot, (0, 0, lang)))
            orte.append(ort)
        return orte

    # Löcher auf der Haarlage: ausgefranste Scheibe, dahinter ein dunkler Stopfen bis zur Haut
    for s, g in ((1, 3.1), (-1, 2.9)):
        for innen, aussen, g, name in ((4.56, 4.61, g, "loch_l" if s > 0 else "loch_r"), (4.02, 4.55, 1.3 if s > 0 else 1.05, "stopfen")):
            h.box(c, DUNKEL, (min(s * innen, s * aussen), -g, OHR - g), (max(s * innen, s * aussen), g, OHR + g), name=name)

    hals = strecke(VORN, 1, (4.3, 0.2, OHR), "v", RUND)
    strecke(HINTEN, -1, (-4.3, 0.2, OHR), "h", SCHLANK)

    # Kopf: Oberkopf, Hinterkopf, aufgerissener Mund
    kort, krot = plus(hals[-1], (0.2, -0.28, -0.1)), (-10, 4, 24)
    k = h.pivot(c, kort, krot, name="kopf")
    h.box(c, PINK, (-1.8, -1.9, 1.5), (1.8, 1.7, 4.0), k, name="oberkopf")
    h.box(c, PINK, (-1.45, -1.6, 3.9), (1.45, 1.4, 4.35), k, name="schaedel")
    h.box(c, PINK, (-1.65, -0.1, -0.85), (1.65, 1.66, 1.6), k, name="schaedel")
    h.box(c, DUNKEL, (-1.5, -1.0, 0.0), (1.5, 0.0, 1.55), k, name="rachen")
    u = h.pivot(c, (0, 0.2, 0.2), (33, 0, 0), k, name="kiefer")
    h.box(c, PINK, (-1.6, -2.2, -0.75), (1.6, 0.2, 0.05), u, name="kiefer")
    h.box(c, GURT, (-0.8, -1.9, 0.0), (0.8, 0.0, 0.3), u, name="zunge")

    # Kopfhörer
    h.box(c, NEON, (-2.15, -0.5, 4.3), (2.15, 0.5, 4.75), k, name="neon")
    for s in (1, -1):
        def seite(farbe, x0, x1, tiefe, z0, z1, name):
            h.box(c, farbe, (min(s * x0, s * x1), -tiefe, z0), (max(s * x0, s * x1), tiefe, z1), k, name=name)
        seite(NEON, 1.85, 2.26, 0.45, 3.4, 4.6, "neon")
        seite(DUNKEL, 1.75, 2.2, 1.15, 1.5, 3.8, "polster")
        seite(NEON, 2.15, 2.65, 1.0, 1.65, 3.65, "muschel")

    # Mikrofon, gehalten von einem Ärmchen mit Ellbogen, das seitlich aus dem Gürtelring wächst
    mort, mrot = (1.3, -3.5, -1.2), (32, 0, 0)
    m = h.pivot(c, mort, mrot, k, name="mikro")
    h.box(c, DUNKEL, (-0.65, -0.65, -0.55), (0.65, 0.65, 0.75), m, name="korb")
    h.box(c, DUNKEL, (-0.35, -0.35, -2.7), (0.35, 0.35, -0.5), m, name="griff")
    hand = plus(kort, drehen(krot, plus(mort, drehen(mrot, (0, 0, -1.6)))))
    schulter = plus(hals[3], drehen((5, 14, 0), (1.15, -0.55, 1.1)))
    ellbogen = plus(tuple((a + b) / 2 for a, b in zip(schulter, hand)), (0.75, -0.1, -0.75))
    for von, bis in ((schulter, ellbogen), (ellbogen, hand)):
        d = tuple(b - a for a, b in zip(von, bis))
        lang = math.dist(von, bis)
        t = h.pivot(c, von, (-math.degrees(math.asin(d[1] / lang)), math.degrees(math.atan2(d[0], d[2])), 0), name="arm")
        h.box(c, RING, (-0.28, -0.28, -0.2), (0.28, 0.28, lang + 0.2), t, name="arm")
        if bis is hand:
            h.box(c, RING, (-0.46, -0.46, lang - 0.4), (0.46, 0.46, lang + 0.42), t, name="arm")

    # Noten: massiv, damit man sie von jeder Seite liest; sie steigen vom Mund aus auf und werden größer
    for ort, rot, g, form in (
        ((12.9, -5.0, 10.3), (0, -8, -35), 0.66, "achtel"),
        ((15.6, -5.6, 12.0), (0, 10, 24), 0.86, "achtel"),
        ((14.0, -4.4, 15.4), (0, -6, 8), 0.95, "balken"),
    ):
        n = h.pivot(c, ort, rot, name="note")
        if form == "achtel":
            teile = ((-1.1, -1.9, 0.5, -0.8, 0.45), (-0.05, -1.2, 0.45, 2.0, 0.25), (0.45, 1.1, 1.2, 1.93, 0.21), (0.9, 0.2, 1.5, 1.35, 0.17))
        else:
            teile = ((-1.9, -1.6, -0.5, -0.6, 0.45), (0.6, -1.4, 2.0, -0.4, 0.45), (-1.05, -1.0, -0.55, 1.3, 0.25), (1.45, -0.8, 1.95, 1.3, 0.25), (-1.1, 0.8, 2.05, 1.75, 0.31))
        for x0, z0, x1, z1, t in teile:
            h.box(c, NEON, (x0 * g, -t * g, z0 * g), (x1 * g, t * g, z1 * g), n, name="note")
