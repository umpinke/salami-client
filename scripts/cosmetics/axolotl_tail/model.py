"""Axolotl-Schwanz: dicker Ansatz am Steiß, seitlich flach auslaufend, in einer S-Kurve zur linken Seite; oben und unten ein
durchscheinender Flossensaum. Mit der Kurve sieht man die breite Flosse auch von genau hinten.

Jeder Abschnitt hängt fertig ausgerechnet am schwingenden Drehpunkt. In ihm läuft y zur Spitze, x ist die dünne Richtung.
"""
import math

HAUT, FLOSSE, GURT, SCHNALLE = "#84bfff", "#73b4ff", "#35143f", "#b8323a"
WURZEL = (0.0, 2.6, -10.9)
#          Neigung (+ = hoch), Richtung (+ = nach links), Länge, Breite, Höhe der Haut, Flosse darüber und darunter
ABSCHNITTE = (
    (-36, -8, 3.5, 5.0, 4.6, 0.0, 0.0),
    (-40, 2, 3.4, 4.1, 4.2, 2.3, 1.6),
    (-30, 16, 3.3, 3.3, 3.7, 3.8, 2.8),
    (-13, 31, 3.3, 2.5, 3.1, 4.3, 3.7),
    (6, 44, 3.3, 1.7, 2.3, 4.4, 4.2),
    (22, 54, 3.6, 1.0, 1.5, 0.0, 0.0),
)
ENDE = (10.8, 10.8)  # Schwanzflosse am letzten Abschnitt: Länge, Höhe


def build(h):
    c = h.hat("axolotl_tail", {"en_us": "Axolotl Tail", "de_de": "Axolotl-Schwanz"}, anchor="belt", slot="tail", glow=True, reward="axolotl_axolotl_tail")
    h.box(c, GURT, (-4.36, -2.38, -11.7), (4.36, 2.38, -10.3), name="gurt")
    h.box(c, SCHNALLE, (-1.5, -2.8, -12.5), (1.5, -2.42, -9.5), name="schnalle")
    h.box(c, HAUT, (-3.3, 2.0, -12.7), (3.3, 2.85, -8.9), name="platte")
    h.box(c, HAUT, (-2.5, 2.05, -13.4), (2.5, 2.8, -8.2), name="platte")

    schwanz = h.pivot(c, WURZEL, name="schwanz")
    schwanz["swing"] = [3, 12, 0]
    x = y = z = 0.0
    for i, (hoch, seit, lang, b, t, oben, unten) in enumerate(ABSCHNITTE, 1):
        p = h.pivot(c, (x, y, z), (hoch, 0, -seit), schwanz, name=f"abschnitt{i}")
        h.box(c, HAUT, (-b / 2, -0.9 if i > 1 else -0.5, -t / 2), (b / 2, lang, t / 2), p, name=f"haut{i}")
        d = 0.03 * (i % 2)  # Nachbarn leicht versetzt: wo sich die Bögen überlappen, flimmert nichts
        if oben:
            h.box(c, FLOSSE, (d - 0.06, -0.35, t / 2 - 0.1), (d + 0.06, lang + 0.35, t / 2 + oben), p, name="oben")
        if unten:
            h.box(c, FLOSSE, (d - 0.06, -0.9, -t / 2 - unten), (d + 0.06, lang + 0.9, 0.1 - t / 2), p, name="unten")
        if i == len(ABSCHNITTE):
            h.box(c, FLOSSE, (d - 0.06, -0.9, -ENDE[1] / 2), (d + 0.06, ENDE[0] - 0.9, ENDE[1] / 2), p, name="ende")
        a, s = math.radians(hoch), math.radians(seit)
        x, y, z = x + lang * math.cos(a) * math.sin(s), y + lang * math.cos(a) * math.cos(s), z + lang * math.sin(a)
