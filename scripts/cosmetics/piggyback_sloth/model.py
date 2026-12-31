"""Huckepack-Faultier: umarmt den Träger von hinten, Krallen vorn verhakt, Kopf schlafend auf der rechten Schulter."""
import math

FELL, KRALLE, HORN, MASKE, SAUM = "#b58a63", "#6a4058", "#e8c9b0", "#4a2a48", "#b8487c"
GESICHT, MOOS, BLUETE, HAUS, LEIB = "#f3dcbc", "#5aa83f", "#ff6f9f", "#ff9d4a", "#ffc9a4"


def build(h):
    c = h.hat("piggyback_sloth", {"en_us": "Piggyback Sloth", "de_de": "Huckepack-Faultier"}, anchor="belt", slot="back", reward="shop_piggyback_sloth")

    def box(name, farbe, a, b, an=None):
        h.box(c, farbe, a, b, an, name=name)

    # ---- Rumpf: runder Buckel aus Fellschindeln, lehnt sich zur rechten Schulter; der Nacken läuft als weitere Schindeln in den Kopf
    r = h.pivot(c, (0.2, 4.2, -5.6), (0, -6, 0), name="rumpf")
    box("unten", FELL, (-2.7, -1.9, -7.1), (2.7, 1.05, -4.4), r)
    box("unten", FELL, (-3.8, -2.1, -5.9), (3.8, 1.55, -1.2), r)
    box("fell", FELL, (0.2, -2.13, -3.2), (4.9, 1.9, 2.3), r)
    box("fell", FELL, (-4.4, -2.16, -2.8), (0.25, 1.95, 2.7), r)
    box("fell", FELL, (-0.3, -1.6, 0.0), (4.2, 2.4, 4.1), r)
    box("fell", FELL, (-4.7, -1.57, 0.6), (-0.25, 2.5, 4.9), r)
    box("fell", FELL, (-5.8, -1.3, 2.9), (-1.5, 2.1, 6.0), r)
    box("fell", FELL, (-7.7, -1.25, 4.5), (-3.3, 1.65, 7.2), r)
    box("fell", FELL, (-9.9, -1.7, 5.3), (-5.6, 1.35, 8.3), r)   # Nacken: schließt an den Hinterkopf an

    # ---- Arme: wachsen aus den Schultern, liegen neben dem Hals und schräg über die Brust; die Krallen haken ineinander
    for s in (-1, 1):
        innen, aussen, hoch = (4.55, 6.05, 1.3) if s < 0 else (4.6, 6.3, 1.5)
        a, b = sorted((s * innen, s * aussen))
        vorn = -3.5 if s < 0 else -2.98
        box("schulter", FELL, (a, vorn - 0.42, 0.05), (b, 3.6, hoch))
        if s < 0:   # rechter Oberarm: verschwindet unter dem Nacken
            box("unten", FELL, (-6.6, -1.2, 1.2), (-4.5, 1.5, 6.2), r)
        else:
            p = h.pivot(c, (5.35, 4.1, 0.9), (0, 15, 0), name="oberarm")
            box("oberarm", FELL, (-0.95, -1.4, -5.6), (1.0, 1.15, 0.0), p)
            box("oberarm", FELL, (-0.7, -1.1, -1.5), (0.75, 0.75, 0.75), p)
        dx, dz = -3.95, -4.15
        lang = math.hypot(dx, dz)
        p = h.pivot(c, (s * (innen + aussen) / 2, vorn, hoch - 0.85), (0, math.degrees(math.atan2(-s * dx, -dz)), 0), name="unterarm")
        box("arm", FELL, (-0.88, -0.72, -3.4), (0.88, 0.7, 0.3), p)
        box("arm", FELL, (-1.12, -0.8, -lang - 0.35), (1.12, 0.62, -2.3), p)
        dreh, ende0 = 60, 2.2
        q = h.pivot(c, (0, 0, -lang), (0, dreh * s, 0), p, name="haken")
        w = math.radians(dreh * s)
        dick = 0.34 if s < 0 else 0.3
        for k in (-1, 0, 1):
            x, ende = k * 0.93, ende0 - 0.3 * abs(k)
            box("kralle", KRALLE, (x - dick, -0.42 - dick / 3, -lang - ende), (x + dick, 0.14, -lang + 0.2), p)
            # Hakenspitze: Ende der Kralle in den gedrehten Raum umgerechnet
            u, v = x * math.cos(w) + ende * math.sin(w), x * math.sin(w) - ende * math.cos(w)
            vor = (-0.38, -0.33, -0.46)[k] - dick / 3   # gestaffelt: benachbarte Haken liegen nie in einer Ebene
            if s < 0:
                box("spitze", HORN, (u - dick + 0.05, vor, v - 1.9), (u + dick - 0.05, 0.1, v + 0.2), q)
            else:   # greift hinter der anderen Hand durch und kommt vorn wieder heraus
                box("spitze", HORN, (u - dick + 0.05, vor - 1.15, v - 2.35), (u + dick - 0.05, 0.1, v - 1.0), q)

    # ---- Beine: gespreizt, dicke Schenkel; schwingen gegenläufig (ein Bein steht verkehrt herum am Drehpunkt), eines hängt tiefer
    for s in (-1, 1):
        p = h.pivot(c, (s * 2.75 + 0.7, 4.3, -9.3 - (0.8 if s < 0 else 0)), (0, -12, 0 if s > 0 else 180), name="bein")
        p["swing"] = [13, 0, 4]

        def bein(name, farbe, a, b):
            if s < 0:
                a, b = (-b[0], -b[1], a[2]), (-a[0], -a[1], b[2])
            box(name, farbe, a, b, p)

        seite = "l" if s > 0 else "r"
        bein("schenkel_" + seite, FELL, (-1.7, -1.5, -3.6), (1.7, 1.35, 1.3))
        bein("schenkel_" + seite, FELL, (-1.0, -1.1, -6.7), (1.0, 1.0, -2.6))
        for k in (-1, 0, 1):
            bein("zehe_" + seite, HORN, (k * 0.7 - 0.26, -0.9, -8.1), (k * 0.7 + 0.26, -0.35, -5.9))

    # ---- Kopf auf der rechten Schulter: Gesichtsscheibe vorn, dahinter rund gestufter Hinterkopf
    k = h.pivot(c, (-8.45, 1.35, 3.05), (0, 9, 8), name="kopf")
    box("kopf", FELL, (-2.7, -2.0, -2.35), (2.7, 0.2, 2.3), k)
    box("schopf", FELL, (-2.45, -0.4, -2.6), (2.45, 2.15, 1.95), k)
    box("schopf", FELL, (-1.75, -1.45, 1.2), (1.75, 1.5, 2.9), k)
    box("schopf", FELL, (-1.8, 0.9, -1.9), (1.8, 2.65, 1.28), k)
    box("schopf", FELL, (-3.25, -1.5, -2.8), (3.1, 1.3, 1.35), k)
    box("schopf", FELL, (-2.2, -1.72, -3.3), (2.1, 0.8, -1.0), k)
    box("schnauze", GESICHT, (-1.35, -2.4, -2.33), (1.35, -1.95, -0.65), k)
    m = h.pivot(c, (0, -1.98, 2.15), (-5, 0, 0), k, name="maske")
    box("maske", MASKE, (-2.4, -0.3, -0.8), (2.4, 0.0, 0.9), m)
    box("band", SAUM, (-2.8, -1.9, 1.5), (2.8, 2.2, 1.85), k)
    box("band", SAUM, (-0.5, 2.0, 1.3), (0.5, 2.55, 2.05), k)
    q = h.pivot(c, (-2.65, -2.3, 2.35), (0, -14, -35), k, name="bluete")
    box("bluete", BLUETE, (-1.15, -0.1, -1.15), (1.15, 0.1, 1.15), q)

    # ---- Moos und Schnecke
    box("moos", MOOS, (-4.9, 2.2, 1.6), (-2.2, 2.85, 3.8), r)
    box("moos", MOOS, (3.0, 1.6, -1.7), (5.05, 2.2, -0.3), r)
    n = h.pivot(c, (0.9, 2.1, -1.0), (0, -20, 0), r, name="schnecke")
    box("leib", LEIB, (-2.3, 0, -2.1), (2.3, 1.0, -1.2), n)
    box("leib", LEIB, (-2.75, 0.04, -1.9), (-1.6, 1.04, 0.3), n)
    for x in (-2.95, -1.85):
        box("leib", LEIB, (x, 0.4, 0.2), (x + 0.3, 0.7, 1.2), n)
        box("auge", "#ffffff", (x - 0.25, 0.15, 1.1), (x + 0.55, 0.95, 1.9), n)
    for a, b in ((1.7, 1.0), (1.0, 1.7), (1.4, 1.4)):
        box("haus", HAUS, (0.3 - a, 0.05, 0.3 - b), (0.3 + a, 1.4 + 0.02 * (a > b), 0.3 + b), n)
    box("spirale", HAUS, (-1.5, 1.3, -1.5), (2.1, 1.5, 2.1), n)
