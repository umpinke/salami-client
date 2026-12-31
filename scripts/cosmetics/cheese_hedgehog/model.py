"""Käseigel: runder Igel, dessen Stacheln Partyspieße sind – Käse, Salami, Oliven, Tomaten. Drei hat schon jemand leer gegessen."""
import math

FELL, GESICHT, HAUT, DUNKEL = "#7a4a30", "#f7d9b5", "#dd9f74", "#2c1720"
KAESE, SALAMI, OLIVE, TOMATE = "#ffb84a", "#b5263a", "#7fb83a", "#e23b36"
PICKER, HOLZ = "#ff4f8b", "#ffe6b4"
STAB = 4.8  # Länge aller Stäbe, 16 Bildpunkte zu 0,3
M = (0.0, 0.3, 2.85)  # Mitte der Kugel: von hier gehen alle Spieße aus


def einheit(v):
    n = math.sqrt(sum(k * k for k in v))
    return tuple(k / n for k in v)


def kreuz(a, b):
    return a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]


def winkel(z, x):
    """Drehung, deren z-Achse nach ``z`` zeigt und deren x-Achse möglichst nach ``x`` → Grad um x, y, z."""
    z = einheit(z)
    d = sum(p * q for p, q in zip(x, z))
    x = einheit(tuple(p - d * q for p, q in zip(x, z)))
    y = kreuz(z, x)
    return tuple(math.degrees(w) for w in (math.atan2(y[2], z[2]), math.atan2(-x[2], math.hypot(x[0], x[1])), math.atan2(x[1], x[0])))


def build(h):
    c = h.hat("cheese_hedgehog", {"en_us": "Cheese Hedgehog", "de_de": "Käseigel"}, anchor="shoulder", scale=0.8, bob=0.4, sway=5, buddy=True, reward="salami_cheese_hedgehog")
    ax, ay, az = h.SHOULDER_ANCHOR
    ax += 0.75  # beide Füße auf der Schulter (endet bei x 8), die Happen trotzdem nicht im Haar

    def at(p):
        return p[0] + ax, p[1] + ay, p[2] + az

    def box(name, farbe, a, b):
        h.box(c, farbe, at(a), at(b), name=name)

    def beide(name, farbe, a, b):
        box(name, farbe, a, b)
        box(name, farbe, (-b[0], a[1], a[2]), (-a[0], b[1], b[2]))

    # ---- Körper: dunkler Kern, darauf hintereinander immer kleinere Stachelscheiben → von hinten eine Kugel aus Stacheln
    mz = 2.85
    box("rund", FELL, (-1.95, -1.36, mz - 1.8), (1.95, 1.42, mz + 1.8))
    box("rund_x", FELL, (-2.42, -1.32, mz - 1.15), (2.42, 1.46, mz + 1.15))
    box("rund", FELL, (-1.15, -1.34, 0.42), (1.15, 1.38, mz + 2.3))
    box("rund", FELL, (-1.6, 1.4, mz - 1.0), (1.6, 2.3, mz + 1.0))
    box("rund", FELL, (-1.0, 1.4, mz - 1.6), (1.0, 2.25, mz + 1.6))
    box("rund_h", FELL, (-1.06, 2.1, mz - 1.06), (1.06, 2.8, mz + 1.06))
    box("scheibe", FELL, (-3.05, 0.2, 0.2), (3.05, 0.3, 5.9))
    box("scheibe", FELL, (-2.45, 1.5, mz - 2.45), (2.45, 1.6, mz + 2.45))
    box("bauch", GESICHT, (-1.35, -2.02, 0.45), (1.35, -1.6, 2.5))
    beide("hand", HAUT, (0.14, -2.45, 0.0), (1.12, -0.9, 0.6))

    # ---- Gesicht: helle Maske im Stachelkranz, Schnauze läuft spitz zu
    box("kranz", FELL, (-3.319, -1.5, 1.131), (3.319, -1.4, 6.294))
    box("gesicht", FELL, (-1.85, -2.2, 2.3), (1.85, -1.3, 4.95))
    box("schnauze", GESICHT, (-0.78, -2.95, 2.2), (0.78, -2.15, 3.2))
    box("schnauze", GESICHT, (-0.48, -3.75, 2.3), (0.48, -2.9, 2.98))
    box("nase", DUNKEL, (-0.36, -3.66, 2.12), (0.36, -2.9, 2.32))  # Mundspalt
    box("nase", DUNKEL, (-0.41, -4.25, 2.68), (0.41, -3.65, 3.32))
    beide("ohr", GESICHT, (1.4, -1.95, 4.5), (2.05, -1.35, 5.2))

    # ---- Arme: rechts schützend vor dem Bauch, links der Zahnstocher
    def arm(von, nach, name):
        z = tuple(q - p for p, q in zip(von, nach))
        p = h.pivot(c, at(von), winkel(z, (0, 0, 1)), name=name)
        h.box(c, FELL, (-0.38, -0.38, -0.2), (0.38, 0.38, math.dist(von, nach) - 0.25), p, name="arm")

    arm((-2.0, -1.3, 2.2), (-0.35, -2.75, 1.28), "arm_r")
    box("hand", HAUT, (-0.75, -3.2, 0.76), (0.55, -2.35, 1.62))
    arm((1.8, -0.7, 2.4), (3.0, -1.8, 3.15), "arm_l")
    box("hand", HAUT, (2.65, -2.2, 2.75), (3.45, -1.4, 3.55))
    degen = h.pivot(c, at((3.05, -1.8, 3.15)), (34, 30, 0), name="degen")
    h.box(c, HOLZ, (-0.17, -0.17, -0.9), (0.17, 0.17, 3.0), degen, name="zahnstocher")
    h.box(c, HOLZ, (-0.09, -0.09, 3.0), (0.09, 0.09, 3.7), degen, name="zahnstocher")

    # ---- Spieße. Ein Drehpunkt in der Kugelmitte trägt mehrere, die im rechten Winkel zueinander stehen.
    def faecher(z, x=(1, 0, 0)):
        return h.pivot(c, at(M), winkel(z, x), name="faecher")

    def spiess(p, achse, happen, lang, quer=(0.0, 0.0), dick=0.68, ende=0.5):
        """achse 0, 1, 2 = x, y, z des Drehpunkts; ``lang`` = Mitte des Happens; ``quer`` = seitlich versetzt."""
        def k(name, farbe, r, u, o):
            a, b = [quer[0] - r, quer[1] - r], [quer[0] + r, quer[1] + r]
            a.insert(achse, u), b.insert(achse, o)
            h.box(c, farbe, a, b, p, name=name)

        halb = {"kaese": dick, "salami": 0.85, "olive": 0.66, "tomate": 0.6, None: 0}[happen]
        spitze = lang + halb + (ende if happen else 0)
        k("stab", HOLZ, 0.15, spitze - STAB, spitze)  # alle gleich lang: so sitzt der bunte Griff überall am Ende
        if happen == "kaese":
            k("kaese", KAESE, dick, lang - dick, lang + dick)
        elif happen == "salami":
            k("salami", SALAMI, 0.52, lang - 0.85, lang + 0.85)
        elif happen == "olive":
            k("olive", OLIVE, 0.57, lang - 0.42, lang + 0.42)
            k("olive", OLIVE, 0.42, lang - 0.66, lang + 0.66)
        elif happen == "tomate":
            k("tomate", TOMATE, 0.64, lang - 0.42, lang + 0.42)
            k("tomate", TOMATE, 0.48, lang - 0.6, lang + 0.6)
            k("stiel", OLIVE, 0.34, lang + 0.6, lang + 0.73)

    # Käse: oben, außen hinten und hinten zum Kopf hin
    p = faecher((0, 0.2, 0.98), (0.85, 0.53, -0.14))
    spiess(p, 2, "kaese", 6.1); spiess(p, 0, "kaese", 4.5); spiess(p, 1, "kaese", 3.7)
    # Tomaten: vorn über der Stirn, außen hinten
    p = faecher((0, -0.42, 0.9), (0.42, 0.82, 0.38))
    spiess(p, 2, "tomate", 4.1); spiess(p, 0, "tomate", 4.7)
    # Zum Kopf hin Käse, nach außen ein leerer Spieß mit Krümel
    p = faecher((-0.55, 0.15, 0.8), (0.8, -0.3, 0.68))
    spiess(p, 2, "kaese", 3.58); spiess(p, 0, None, 5.8)
    h.box(c, KAESE, (4.4, -0.3, -0.08), (4.94, 0.24, 0.46), p, name="kaese")
    # Oliven: hinten zum Kopf hin und außen oben
    p = faecher((-0.62, 0.62, 0.47), (0.57, 0, 0.82))
    spiess(p, 2, "olive", 3.52); spiess(p, 0, "olive", 5.0)
    # Salami vorn oben, außen der zweite leere Spieß
    p = faecher((0, -0.3, 0.95))
    spiess(p, 2, "salami", 5.1, (-2.0, 0)); spiess(p, 2, None, 5.7, (1.6, 0))
    # Rücken: Salami und der dritte leere Spieß; eine Salami an der Flanke
    p = faecher((0, 0.78, 0.62), (0.97, -0.06, 0.1))
    spiess(p, 2, None, 5.6, (1.1, 0)); spiess(p, 2, "salami", 5.0, (-0.6, 0))
    spiess(p, 0, "salami", 4.2, (0.0, -0.6))
