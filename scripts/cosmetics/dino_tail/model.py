"""Dino-Schwanz zum Umschnallen: Gürtel mit Schnalle, hinten ein Schwanz aus fünf Abschnitten mit Rückenzacken."""

import math

LEATHER, GOLD = "#7a4a2b", "#e0b040"
SKIN, BELLY, SPIKE = "#4f9e45", "#d9d58a", "#e8803a"

ROOT = (0.0, 2.0, -11.0)  # Wurzel am Gürtel hinten: Drehpunkt des Wedelns
# Abschnitt: Neigung (− = nach unten), Länge, Breite, Höhe, Überlappung nach vorn, Zacken (Abstand, Kantenlänge, Breite)
SECTIONS = (
    (-26, 3.5, 4.2, 3.8, 1.4, ((1.3, 2.1, 1.25), (3.45, 2.1, 1.15))),
    (-46, 3.6, 3.6, 3.3, 1.0, ((1.75, 1.95, 1.05), (3.4, 1.8, 0.95))),
    (-24, 3.3, 3.0, 2.7, 0.9, ((1.25, 1.65, 0.85), (2.65, 1.45, 0.75))),
    (12, 3.0, 2.3, 2.1, 0.8, ((1.2, 1.3, 0.65), (2.35, 1.1, 0.55))),
    (46, 3.0, 1.6, 1.5, 0.7, ((1.25, 0.95, 0.45), (2.25, 0.8, 0.35))),
)


def build(h):
    c = h.hat("dino_tail", {"en_us": "Dino tail", "de_de": "Dino-Schwanz"}, anchor="belt")

    # ---- Gürtel mit Schnalle (schwingt nicht)
    h.box(c, LEATHER, (-4.34, -2.36, -11.8), (4.34, 2.36, -10.2), name="guertel")
    for x in (-1.05, 0.65):
        h.box(c, GOLD, (x, -2.74, -12.0), (x + 0.4, -2.3, -10.0), name="schnalle")
    for z in (-11.95, -10.45):
        h.box(c, GOLD, (-0.7, -2.69, z), (0.7, -2.31, z + 0.4), name="schnalle")
    h.box(c, GOLD, (-0.9, -2.8, -11.17), (0.85, -2.32, -10.83), name="schnalle_dorn")

    # Lederplatte hinten, auf der der Schwanz sitzt
    h.box(c, LEATHER, (-2.75, 1.9, -12.9), (2.75, 2.66, -8.7), name="guertel_platte")
    for x in (-2.62, 2.22):
        h.box(c, GOLD, (x, 2.5, -9.25), (x + 0.4, 2.84, -8.85), name="niete")

    # ---- Schwanz: ein Drehpunkt, alle Abschnitte hängen direkt daran (sonst würde es zu tief)
    tail = h.pivot(c, ROOT, name="schwanz")
    tail["swing"] = [3, 14, 0]
    y = z = 0.0
    for number, (angle, length, width, height, back, spikes) in enumerate(SECTIONS, 1):
        part = h.pivot(c, (0, y, z), (angle, 0, 0), tail, name=f"abschnitt_{number}")
        w, t = width / 2, height / 2
        h.box(c, SKIN, (-w, -back, -t), (w, length, t), part, name=f"schwanz_{number}")
        h.box(c, BELLY, (-w * 0.68, -back + 0.1, -t - 0.16), (w * 0.68, length - 0.12, -t + 0.3), part, name=f"bauch_{number}")
        # Zacken: auf die Ecke gestellte Würfel, alle eines Abschnitts an einem um 45 Grad gekippten Drehpunkt
        row = h.pivot(c, (0, 0, t), (45, 0, 0), part, name=f"zacken_punkt_{number}")
        for at, edge, thick in spikes:
            s = at * math.sqrt(0.5)
            h.box(c, SPIKE, (-thick / 2, s - edge / 2, -s - edge / 2), (thick / 2, s + edge / 2, -s + edge / 2), row, name="zacken")
        a = math.radians(angle)
        if number == len(SECTIONS):
            h.box(c, SKIN, (-0.45, length - 0.3, -0.42), (0.45, length + 1.0, 0.42), part, name="schwanz_spitze")
        y, z = y + length * math.cos(a), z + length * math.sin(a)
