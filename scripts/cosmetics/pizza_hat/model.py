"""Pizza-Hut: runde Pizza mit breitem Rand, in der Mitte vom Kopf hochgedrückt; Käse läuft über den Rand, Salamischeiben
liegen schräg am Hang. Der Rand ist ein Sechzehneck aus gedrehten Balken.
"""
import importlib.util, os
_s = importlib.util.spec_from_file_location("wurst", os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "salami_cap", "wurst.py"))
w = importlib.util.module_from_spec(_s)
_s.loader.exec_module(w)
import math

RAND, KAESE, SOSSE, BLATT = "#c98a45", "#f0bd4c", "#b5382a", "#4f8a3a"
R = 10.0  # Außenkante
BREIT, UNTEN, OBEN = 1.75, -1.7, -0.45
KAESE_Z, HUEGEL_Z = -0.85, 0.25
MITTE = 9.15  # alle Höhen gelten ab hier; der Hut ist etwas nach vorn geneigt, damit man den Belag sieht
# halbe Maße (Vielfache von 0.75, dem Bildpunkt); je drei Würfel ergeben einen Kreis (texture.py rechnet daraus das durchlaufende Muster)
BODEN = {"kaese_a": (7.5, 3.75), "kaese_b": (6.0, 6.0), "kaese_c": (3.75, 7.5)}
HUEGEL = {"huegel_a": (6.75, 3.0), "huegel_b": (5.25, 5.25), "huegel_c": (3.0, 6.75)}

# Salami am Hang: Winkel (0 = vorn, + = links vom Spieler), Abstand, Kippung
HANG = [(-24, 6.75, 15), (48, 6.75, 15), (122, 6.8, 15), (194, 6.75, 15), (268, 6.8, 15)]
OBEN_AUF = [(-2.3, -0.6), (2.1, 1.7)]
# Käsezungen über dem Rand: Winkel, Breite, Länge
ZUNGEN = [(12, 1.7, 2.0), (57, 1.3, 1.5), (102, 1.8, 2.2), (147, 1.4, 1.7), (192, 1.7, 2.6), (237, 1.3, 1.6), (282, 1.8, 2.4), (327, 1.3, 1.4)]


def build(h):
    c = h.hat("pizza_hat", {"en_us": "Pizza Hat", "de_de": "Pizza-Hut"}, anchor="head")
    lage = h.pivot(c, (0, 0, MITTE), (7, 3, 0), name="lage")

    # Rand: vier Balken je Drehung, abwechselnd 0.05 höher
    lang = R * math.tan(math.radians(11.25)) + 0.02
    for i, winkel in enumerate((0, 22.5, 45, 67.5)):
        p = h.pivot(c, (0, 0, 0), (0, 0, winkel), lage, name="rand") if winkel else lage
        e = 0.05 * (i % 2)
        for s in (-1, 1):
            a, b = sorted((s * R, s * (R - BREIT)))
            h.box(c, RAND, (-lang, a, UNTEN + e), (lang, b, OBEN + e), p, name="rand")
            h.box(c, RAND, (a, -lang, UNTEN + e), (b, lang, OBEN + e), p, name="rand")

    # Teig mit Soße, darauf Käse, in der Mitte der Hügel über dem Kopf
    for i, (a, b) in enumerate(((9.0, 3.8), (6.9, 6.9), (3.8, 9.0))):
        h.box(c, SOSSE, (-a, -b, UNTEN + 0.1), (a, b, KAESE_Z - 0.2), lage, name="sosse")
    for name, (a, b) in BODEN.items():
        h.box(c, KAESE, (-a, -b, KAESE_Z - 0.45), (a, b, KAESE_Z), lage, name=name)
    for name, (a, b) in HUEGEL.items():
        h.box(c, KAESE, (-a, -b, KAESE_Z - 0.25), (a, b, HUEGEL_Z), lage, name=name)

    # Käsezungen: zwei Drehpunkte tragen je vier (alle 90 Grad)
    for start in (12, 57):
        p = h.pivot(c, (0, 0, 0), (0, 0, start), lage, name="zunge")
        for winkel, breite, laenge in ZUNGEN:
            if (winkel - start) % 90:
                continue
            q = math.radians(winkel - start)
            dx, dy = round(math.sin(q)), -round(math.cos(q))
            for r0, r1, z0, z1, m in ((R - 2.4, R + 0.3, OBEN - 0.2, OBEN + 0.2, 1), (R - 0.25, R + 0.36, OBEN - laenge, OBEN + 0.12, 0.96)):
                x = sorted((dx * r0, dx * r1)) if dx else (-breite / 2 * m, breite / 2 * m)
                y = sorted((dy * r0, dy * r1)) if dy else (-breite / 2 * m, breite / 2 * m)
                h.box(c, KAESE, (x[0], y[0], z0), (x[1], y[1], z1), p, name="zunge")

    # Salami
    for winkel, r, kipp in HANG:
        q = math.radians(winkel)
        m = Drehung(winkel, kipp)
        p = h.pivot(c, (math.sin(q) * r, -math.cos(q) * r, HUEGEL_Z - 0.23), m, lage, name="scheibe")
        w.scheibe(h, c, "salami", 10, 4.0, (0, 0, 0), 0.5, "z", p)
    for x, y in OBEN_AUF:
        w.scheibe(h, c, "salami", 10, 3.8, (x, y, HUEGEL_Z + 0.12), 0.5, "z", lage)

    # Basilikum
    for x, y, g in ((1.5, -2.6, 0), (-0.9, 3.2, 1)):
        a, b = ((0.95, 0.5), (0.5, 0.95))[g]
        h.box(c, BLATT, (x - a, y - b, HUEGEL_Z - 0.1), (x + a, y + b, HUEGEL_Z + 0.2), lage, name="blatt")


def Drehung(winkel, kipp):
    """Erst nach außen kippen, dann um die Hochachse an den Platz drehen."""
    from mathutils import Matrix
    m = Matrix.Rotation(math.radians(winkel), 3, "Z") @ Matrix.Rotation(math.radians(kipp), 3, "X")
    return [math.degrees(v) for v in m.to_euler("XYZ")]
