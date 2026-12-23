"""Käse mit hellen Blasen und gebackenen Flecken (Punkte im Raum, laufen über alle Würfel durch), gebackener Teigrand."""
import importlib.util
import math
import os
import random


def _lade(name, *weg):
    s = importlib.util.spec_from_file_location("pizza_" + name, os.path.join(os.path.dirname(os.path.abspath(__file__)), *weg, name + ".py"))
    m = importlib.util.module_from_spec(s)
    s.loader.exec_module(m)
    return m


w, _m = _lade("wurst", "..", "salami_cap"), _lade("model")
FARBEN = {
    "c": "#f0bd4c", "C": "#f8d272", "b": "#dd9a38", "B": "#c67a2c",  # Käse, Blase, gebacken, dunkel
    "t": "#cf9450", "T": "#e0ad68", "u": "#b67738", "U": "#9a5f2b",  # Teig, hell, gebacken, dunkel
    "g": "#4f8a3a", "G": "#6fab50",
}
TEXEL = 0.75


def flecken():
    zufall, gefunden = random.Random(8), []
    for _ in range(3000):
        x, y = zufall.uniform(-8, 8), zufall.uniform(-8, 8)
        r, art = zufall.choice(((1.0, "b"), (0.7, "b"), (0.95, "C"), (0.7, "C")))
        if math.hypot(x, y) < 8 and all(math.dist((x, y), p[:2]) > 1.0 + r + p[2] for p in gefunden):
            gefunden.append((x, y, r, art))
    return gefunden


FLECKEN = flecken()


def ton(x, y):
    for fx, fy, r, art in FLECKEN:
        d = math.dist((x, y), (fx, fy))
        if d < r:
            return "B" if art == "b" and d < r * 0.35 else art
    return "c"


def oben(name, liste, darueber=()):
    """Deckfläche; was ein früherer Würfel derselben Höhe oder der Hügel bedeckt, bleibt leer."""
    a, b = liste[name]
    frueher = []
    for n, masse in liste.items():
        if n == name:
            break
        frueher.append(masse)
    spalten, zeilen = round(2 * a / TEXEL), round(2 * b / TEXEL)
    rows = []
    for r in range(zeilen):
        y = b - (r + 0.5) * 2 * b / zeilen
        zeile = ""
        for s in range(spalten):
            x = -a + (s + 0.5) * 2 * a / spalten
            verdeckt = any(abs(x) + a / spalten <= p + 0.01 and abs(y) + b / zeilen <= q + 0.01 for p, q in [*frueher, *darueber])
            zeile += "." if verdeckt else ton(x, y)
        rows.append(zeile)
    return w.bild(rows, FARBEN)


_H = list(_m.HUEGEL.values())
TEXTURES = {n: oben(n, _m.BODEN, _H) for n in _m.BODEN} | {n: oben(n, _m.HUEGEL) for n in _m.HUEGEL}
TEXTURES |= {
    "hang": w.bild(["C", "c", "c", "b"], FARBEN),
    "pelle": w.PELLE_GLATT,
    "salami": w.bild(w.BILDER["gross1"]),
    "rand": w.bild(["Ttttut", "ttuttt"], FARBEN, texel=0.75),
    "zunge": w.bild(["C", "c", "c"], FARBEN),
    "blatt": w.bild(["gGg"], FARBEN),
}
_SEITEN = {"front": "hang", "back": "hang", "left": "hang", "right": "hang"}
USE = {n: {"top": n} for n in _m.BODEN} | {n: {**_SEITEN, "top": n} for n in _m.HUEGEL}
USE |= {
    "rand": {s: "rand" for s in ("front", "back", "left", "right", "top")},
    "salami": {"all": "pelle", "top": "salami"},
    "zunge": {s: "zunge" for s in ("front", "back", "left", "right")},
    "blatt": {"top": "blatt"},
}
COLORS = {"salami": "#b8564c", "rand": "#c98f4c"}
