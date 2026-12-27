"""Pixel-Muster für bbbau-Flächen: jede Funktion liefert painter(cols, rows) → Zeilen mit Farben."""
import random


def solid(c):
    return lambda cols, rows: [[c] * cols for _ in range(rows)]


def speckle(base, dots, density=0.12, seed=1, size=8):
    """Grundfarbe mit verstreuten Punkten aus dots – eine size×size-Kachel, damit Flächen sie teilen können."""
    rnd = random.Random(seed)
    tile = [[rnd.choice(dots) if rnd.random() < density else base for _ in range(size)] for _ in range(size)]
    return lambda cols, rows: [[tile[r % size][c % size] for c in range(cols)] for r in range(rows)]


def stripes(colors, width=1, axis="x", seed=0):
    """Streifen quer (axis x: Spalten wechseln) oder längs."""
    def paint(cols, rows):
        return [[colors[((c if axis == "x" else r) // width + seed) % len(colors)] for c in range(cols)] for r in range(rows)]
    return paint


def rope(light, dark):
    """Gedrehte Schnur: schräge Streifen."""
    def paint(cols, rows):
        return [[dark if (c + r) % 3 == 0 else light for c in range(cols)] for r in range(rows)]
    return paint


def slice_disc(rim, meat, fat, pepper=None, seed=3, bg=None):
    """Salamischeibe von vorn: Pelle als Rand, Fleisch mit Fettaugen."""
    def paint(cols, rows):
        rnd = random.Random(seed)
        cx, cy = (cols - 1) / 2, (rows - 1) / 2
        r = min(cols, rows) / 2
        out = []
        for y in range(rows):
            line = []
            for x in range(cols):
                d = ((x - cx) ** 2 + (y - cy) ** 2) ** 0.5
                if d > r - 0.15:
                    line.append(bg)
                elif d > r - 1.15:
                    line.append(rim)
                else:
                    v = rnd.random()
                    line.append(fat if v < 0.2 else (pepper if pepper and v < 0.26 else meat))
            out.append(line)
        return out
    return paint


def plane(fn, x0, y0, k):
    """Teil eines großen Bildes fn(px, py) (px, py in Bildpunkten ab der linken oberen Ecke x0, y0 in Pixeln)."""
    def paint(cols, rows):
        return [[fn(round(x0 * k) + c, round(y0 * k) + r) for c in range(cols)] for r in range(rows)]
    return paint


def frame(inner, edge, width=1):
    def paint(cols, rows):
        return [[edge if min(c, r, cols - 1 - c, rows - 1 - r) < width else inner for c in range(cols)] for r in range(rows)]
    return paint
