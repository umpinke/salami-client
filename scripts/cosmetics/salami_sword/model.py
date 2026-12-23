"""Salami-Schwert: ganze Salami an zwei Schnüren am Gürtel. Griff vorn oben mit Schnur umwickelt, Stichblatt ist eine
Salamischeibe, hinten unten angeschnitten mit zwei losen Scheiben."""
import importlib.util, os
_s = importlib.util.spec_from_file_location("wurst", os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "salami_cap", "wurst.py"))
w = importlib.util.module_from_spec(_s)
_s.loader.exec_module(w)
import math

from mathutils import Vector

HANG = (4.6, 0.0, -10.6)  # Aufhängepunkt am Gürtel
MITTE = (6.05, 0.0, -14.75)  # Achse der Salami: neben dem Bein, unter der Hand
WINKEL = -20  # Griff nach oben
R = 1.35


def achteck(h, c, farbe, name, r, y0, y1, parent):
    """Runder Stab entlang y aus drei Würfeln."""
    for i, (a, b) in enumerate(((1.0, 0.45), (0.76, 0.76), (0.45, 1.0))):
        h.box(c, farbe, (-a * r, y0 - 0.02 * i, -b * r), (a * r, y1 + 0.02 * i, b * r), parent, name=name)


def build(h):
    c = h.hat("salami_sword", {"en_us": "Salami Sword", "de_de": "Salami-Schwert"}, anchor="belt")

    # ---- Gürtel mit Scheibe als Schnalle
    h.box(c, w.FARBEN["R"], (-4.34, -2.36, -11.8), (4.34, 2.36, -10.0), name="riemen")
    w.scheibe(h, c, "schnalle", 6, 2.5, (0, -2.5, -10.9), 0.6, "y")
    for y in (-1.95, 1.95):
        h.box(c, w.SCHNUR, (4.2, y - 0.35, -11.3), (4.75, y + 0.35, -10.3), name="knoten")

    # ---- Schwert: der Drehpunkt schwingt und liegt schon in Richtung der Salami
    s = h.pivot(c, HANG, (WINKEL, 0, 0), name="schwert")
    s["swing"] = [6, 0, 3]
    a = math.radians(-WINKEL)

    def innen(x, y, z):
        """Punkt an der Figur → im gedrehten Schwert."""
        x, y, z = x - HANG[0], y - HANG[1], z - HANG[2]
        return x, y * math.cos(a) - z * math.sin(a), y * math.sin(a) + z * math.cos(a)

    mx, my, mz = innen(*MITTE)
    p = h.pivot(c, (mx, my, mz), (0, 0, 0), s, name="achse")

    achteck(h, c, w.FARBEN["p"], "wurst", R, -4.6, 6.4, p)
    for y in (-2.6, 0.7, 4.0):  # Wurstnetz: Ringe und zwei Längsschnüre
        achteck(h, c, w.SCHNUR, "ring", R + 0.13, y - 0.16, y + 0.16, p)
    h.box(c, w.SCHNUR, (R - 0.1, -4.5, -0.14), (R + 0.09, 5.6, 0.14), p, name="laengs")
    h.box(c, w.SCHNUR, (-0.14, -4.5, R - 0.1), (0.14, 5.6, R + 0.09), p, name="laengs")

    # Stichblatt, Griff, abgebundenes Ende
    w.scheibe(h, c, "blatt", 10, 4.1, (0, -4.95, 0), 0.75, "y", p)
    h.box(c, w.SCHNUR, (-0.62, -9.6, -0.85), (0.62, -5.2, 0.85), p, name="griff")
    h.box(c, w.SCHNUR, (-0.85, -9.55, -0.62), (0.85, -5.2, 0.62), p, name="griff")
    achteck(h, c, w.PELLE, "knauf", 1.08, -10.7, -9.5, p)
    h.box(c, w.PELLE, (-0.32, -11.5, -0.32), (0.32, -10.6, 0.32), p, name="zipfel")

    # Angeschnittenes Ende: die letzten Scheiben kippen nach außen weg
    w.scheibe(h, c, "schnitt", 10, 2 * R + 0.1, (0, 6.5, 0), 0.4, "y", p)
    x, y, z = mx, my, mz
    for weit, seitlich, dreh, tief in ((7.55, 0.3, -26, -0.05), (8.65, 0.95, -52, -0.25)):
        q = h.pivot(c, (x + seitlich, y + weit, z + tief), (-dreh * 0.35, 0, dreh), s, name="scheibe")
        w.scheibe(h, c, "schnitt", 10, 2 * R + 0.1, (0, 0, 0), 0.5, "y", q)

    # Schnüre vom Gürtel zur Salami
    for yy in (-1.95, 1.95):
        oben = Vector(innen(4.55, yy, -10.7))
        weg = Vector(innen(MITTE[0] - 0.25, yy, MITTE[2] - math.tan(a) * yy + R * 0.95)) - oben
        dreh = Vector((0, 0, -1)).rotation_difference(weg).to_euler("XYZ")
        q = h.pivot(c, oben, [math.degrees(v) for v in dreh], s, name="halter")
        h.box(c, w.SCHNUR, (-0.17, -0.17, -weg.length), (0.17, 0.17, 0.0), q, name="halter")
