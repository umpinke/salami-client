"""Umriss des Gitarrenkorpus (eigene Form): von model.py und texture.py gemeinsam benutzt, damit Bild und Würfel zusammenpassen."""
import math

CELL = 0.22  # Kantenlänge eines Bildpunkts
COLS, ROWS = 27, 32  # Ausschnitt x −2.97 … 2.97, z 3.6 (oben) … −3.44
X0, Z1 = -COLS * CELL / 2, 3.6


def inside(x, z):
    """Unten rund und breit, Taille, zwei Hörner (links länger), dazwischen der Ausschnitt für den Hals."""
    lower = (x / 2.85) ** 2 + ((z + 1.25) / 2.12) ** 2 <= 1
    upper = (abs(x) / 2.35) ** 2.4 + (abs(z - 1.2) / 1.75) ** 2.4 <= 1
    waist = abs(x) < 1.95 + 0.25 * (z - 0.35) ** 2 and -0.8 < z < 1.2
    left = math.hypot((x + 1.75) / 0.62, (z - 2.45) / 1.12) <= 1
    right = math.hypot((x - 1.7) / 0.6, (z - 2.15) / 0.95) <= 1
    cut = abs(x) < 1.2 and z > 1.55 + 0.35 * x * x
    return (lower or waist or (upper and z < 2.6) or left or right) and not cut


def runs(row_step=2):
    """Je zwei Bildzeilen ein Streifen (x0, x1, z0, z1, Zeilen, Spalten); gleiche Nachbarn werden zusammengefasst."""
    strips = []
    for r in range(0, ROWS, row_step):
        z = Z1 - (r + row_step / 2) * CELL
        line = [inside(X0 + (i + 0.5) * CELL, z) for i in range(COLS)]
        found, start = [], None
        for i, on in enumerate(line + [False]):
            if on and start is None:
                start = i
            if not on and start is not None:
                found.append((start, i))
                start = None
        if strips and strips[-1][0] == found:
            strips[-1][2] = r + row_step
        elif found:
            strips.append([found, r, r + row_step])
    return [(X0 + a * CELL, X0 + b * CELL, Z1 - r1 * CELL, Z1 - r0 * CELL, r0, r1, a, b) for found, r0, r1 in strips for a, b in found]
