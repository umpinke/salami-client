"""Leuchtkante mit schwachem Schein nach innen auf fast schwarzer Fläche; Verlauf Pink (Ansatz) nach Cyan (Spitze)."""

DARK = "#0a0912"
STOPS = [(0.0, (255, 46, 166)), (0.5, (150, 84, 255)), (1.0, (38, 232, 255))]
STEPS = 9


def mix(a, b, t):
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))


def shade(t):
    for (t0, c0), (t1, c1) in zip(STOPS, STOPS[1:]):
        if t <= t1:
            return mix(c0, c1, (t - t0) / (t1 - t0))
    return STOPS[-1][1]


def code(color):
    return "#" + "".join(f"{round(v):02x}" for v in color)


BLACK = (10, 9, 18)
TONES = {"k": DARK}
for i in range(STEPS):
    TONES["ABCDEFGHI"[i]] = code(shade(i / (STEPS - 1)))
    TONES["abcdefghi"[i]] = code(mix(BLACK, shade(i / (STEPS - 1)), 0.24))


def outline(mask, start, end):
    """Maske (Zeilen aus # und .) → Leuchtkante außen, Schein daneben, innen schwarz; Verlauf von start bis end."""
    h, w = len(mask), len(mask[0])
    full = lambda r, c: 0 <= r < h and 0 <= c < w and mask[r][c] == "#"
    around = ((0, 1), (0, -1), (1, 0), (-1, 0))
    edge = {(r, c) for r in range(h) for c in range(w) if full(r, c) and not all(full(r + a, c + b) for a in (-1, 0, 1) for b in (-1, 0, 1))}
    rows = []
    for r in range(h):
        step = round((start + (end - start) * r / (h - 1)) * (STEPS - 1))
        row = ""
        for c in range(w):
            near = any((r + a, c + b) in edge for a, b in around)
            row += "." if not full(r, c) else "ABCDEFGHI"[step] if (r, c) in edge else "abcdefghi"[step] if near else "k"
        rows.append(row)
    return rows


def tex(rows):
    used = set("".join(rows)) - {"."} or {"k"}
    return {"palette": {k: v for k, v in TONES.items() if k in used}, "rows": rows, "fit": True}


TEXTURES, USE = {"offen": tex(["."])}, {}


def plate(pattern, name, rows):
    """Vorder- und Rückseite gespiegelt, Ränder passend ausgeschnitten, je Flügel spiegelbildlich."""
    m, outer, inner = name + "_m", name + "_v", name + "_h"
    TEXTURES[name], TEXTURES[m] = tex(rows), tex([row[::-1] for row in rows])
    TEXTURES[outer], TEXTURES[inner] = tex([row[-1] for row in rows]), tex([row[0] for row in rows])
    USE[pattern + "_l"] = {"front": name, "back": m, "left": outer, "right": inner, "bottom": "offen"}
    USE[pattern + "_r"] = {"front": m, "back": name, "left": inner, "right": outer, "bottom": "offen"}


# Klinge: 7 Spalten (hinten → Vorderkante), schräg geschnittene Spitze, Vorderkante am längsten
CUT = ["#######"] * 16 + ["." * n + "#" * (7 - n) for n in (1, 2, 3, 3, 4, 5, 5, 6)]
plate("klinge", "klinge", outline(CUT, 0.1, 1.0))
plate("dorn", "dorn", outline(["#####"] * 4 + [".####", ".####", "..###", "..###", "...##", "...##", "....#"], 0.0, 0.45))
TEXTURES["arm"] = tex(["A", "a", "a", "A"])
USE["arm_*"] = {"front": "arm", "back": "arm"}
