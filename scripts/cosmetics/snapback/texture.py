"""Snapback: vordere Paneele Offwhite, der Rest Schwarz. Paneele, Nähte, Luftlöcher und der Bogen hinten werden aus der Lage
jedes Bildpunkts am Kopf berechnet, damit sie über alle Würfel durchlaufen."""
import importlib.util
import math
import os

_s = importlib.util.spec_from_file_location("snapback_model", os.path.join(os.path.dirname(os.path.abspath(__file__)), "model.py"))
_m = importlib.util.module_from_spec(_s)
_s.loader.exec_module(_m)

FARBEN = {
    "w": "#ebe5d8", "W": "#f5f0e6", "n": "#cfc7b6", "o": "#a89f8d",  # Offwhite, Licht, Naht, Luftloch
    "s": "#26272c", "S": "#303138", "k": "#17181b", "g": "#3d3f47",  # Schwarz, Licht, Naht, Glanz
    "a": "#ff6a1f", "A": "#ff8a45", "d": "#d9520f",
}
UNTEN, OBEN = -1.5, 4.2
NAHT = (0, 62, 118, 180)


def ton(x, y, z, flach):
    """Farbe an der Stelle (Blender-Achsen, vorn = -y)."""
    if y > 4.4 and z < 0.62 - (0.5 if abs(x) > 1.6 else 0) and abs(x) < 2.1:
        return "."  # Bogen
    winkel, r = abs(math.degrees(math.atan2(x, -y))), math.hypot(x, y)
    vorn = winkel < 62
    for n in NAHT:
        d = math.radians(abs(winkel - n))
        if d < 1 and r * math.sin(d) < 0.2:
            return "n" if vorn else "k"
    if not flach and abs(z - 1.75) < 0.21 and min(abs(winkel - w) for w in (90, 149)) * math.radians(1) * r < 0.21:
        return "g"  # Luftloch (vorn keine: zwei Punkte sähen aus wie Augen)
    if not flach and z < UNTEN + 0.5:
        return "n" if vorn else "k"  # Saum
    return "w" if vorn else "s"


def flaeche(low, high, seite, texel=0.4):
    (x0, y0, z0), (x1, y1, z1) = low, high
    quer = (x1 - x0) if seite in ("front", "back", "top") else (y1 - y0)
    hoch = (y1 - y0) if seite == "top" else (z1 - z0)
    n, m = round(quer / texel) | 1, max(1, round(hoch / texel))
    if seite == "top":
        m |= 1
    rows = []
    for r in range(m):
        zeile = ""
        for s in range(n):
            u, v = (s + 0.5) / n, (r + 0.5) / m
            x, y, z = {
                "front": (x0 + u * (x1 - x0), y0, z1 - v * hoch),
                "back": (x1 - u * (x1 - x0), y1, z1 - v * hoch),
                "left": (x1, y0 + u * (y1 - y0), z1 - v * hoch),
                "right": (x0, y1 - u * (y1 - y0), z1 - v * hoch),
                "top": (x0 + u * (x1 - x0), y1 - v * hoch, z1),
            }[seite]
            zeile += ton(x, y, z, seite == "top")
        rows.append(zeile)
    return rows


def bild(rows):
    return {"palette": {k: v for k, v in FARBEN.items() if any(k in r for r in rows)}, "rows": rows, "fit": True}


def frei(rows, box, rx, ry):
    """Deckfläche: was unter der nächsten Stufe liegt, bleibt leer."""
    n, m, (w, d, _) = len(rows[0]), len(rows), box[1]
    return ["".join("." if abs((s + .5) / n * 2 - 1) * w < rx and abs((r + .5) / m * 2 - 1) * d < ry else z
                    for s, z in enumerate(row)) for r, row in enumerate(rows)]


def oben(name, rx, ry):
    return bild(frei(flaeche(*_m.KAPPE[name], "top"), _m.KAPPE[name], rx, ry))


TEXTURES = {f"{n}_{s}": bild(flaeche(*_m.KAPPE[n], s)) for n, s in (
    ("krone_a", "left"), ("krone_a", "right"), ("krone_b", "front"), ("krone_b", "back"),
    ("kuppe_a", "left"), ("kuppe_a", "right"), ("kuppe_b", "front"), ("kuppe_b", "back"))}
TEXTURES |= {
    "weiss": bild(["w"]),
    "a_oben": oben("kuppe_a", 3.8, 9),
    "krone_oben": oben("krone_b", 3.6, 3.6),
    "kuppe_oben": oben("kuppe_b", 2.4, 2.4),
    "deckel_oben": oben("deckel_b", 0, 0),
    "schirm": bild(["s"] * 3 + ["k", "s", "s", "k", "s", "s", "k", "s", "S"]),
    "schwarz": bild(["s"]),
    "verschluss": bild(["wwwwwwwwwwwww", "wowowowowowow", "nnnnnnnnnnnnn"]),
}


def stufe(a, vorn, hinten, deckel):
    """USE für das Kreuz aus zwei Würfeln: _a trägt die Seiten, _b vorn und hinten; dazwischen nur schmale Ecken."""
    seiten = {"left": a + "_left", "right": a + "_right"}
    return {"front": "weiss", "back": hinten, **seiten, "top": "a_oben"}, {"bottom": "schwarz", "front": vorn, "back": hinten, "left": "kuppe_a_left", "right": "kuppe_a_right", "top": deckel}


USE = {"schirm": {"top": "schirm"}, "verschluss": {"back": "verschluss"}}
for _n, _werte in (("krone", ("krone_a", "krone_b_front", "krone_b_back", "krone_oben")),
                   ("kuppe", ("kuppe_a", "kuppe_b_front", "kuppe_b_back", "kuppe_oben")),
                   ("deckel", ("kuppe_a", "kuppe_b_front", "kuppe_b_back", "deckel_oben"))):
    USE[_n + "_a"], USE[_n + "_b"] = stufe(*_werte)
