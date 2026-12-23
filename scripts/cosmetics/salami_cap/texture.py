"""Kuppel als Salami-Schnittfläche: Fettstückchen sind Punkte im Raum, daher laufen sie über alle Stufen durch."""
import importlib.util
import math
import os
import random


def _lade(name):
    s = importlib.util.spec_from_file_location("cap_" + name, os.path.join(os.path.dirname(os.path.abspath(__file__)), name + ".py"))
    m = importlib.util.module_from_spec(s)
    s.loader.exec_module(m)
    return m


w, _m = _lade("wurst"), _lade("model")
TEXEL = 0.45


def stuecke():
    """Fettstückchen gleichmäßig über die Kuppel verteilt: (x, y, z, halbe Länge, halbe Breite, Winkel)."""
    zufall, gefunden = random.Random(5), []
    for _ in range(6000):
        x, y = zufall.uniform(-4.5, 4.5), zufall.uniform(-4.5, 4.5)
        if min(abs(x), abs(y)) > 3.3 or max(abs(x), abs(y)) < 0.9:
            continue
        lang, breit = zufall.choice(((0.7, 0.3), (0.45, 0.45), (0.7, 0.45), (0.25, 0.25), (0.45, 0.25)))
        if all(math.dist((x, y), p[:2]) > 0.8 + lang + p[2] for p in gefunden):
            gefunden.append((x, y, lang, breit, zufall.choice((0, 90))))
    return gefunden


FETT = stuecke()


def ton(x, y, z, seite):
    winkel, r = math.degrees(math.atan2(x, -y)) % 60, math.hypot(x, y)
    naht = r * math.radians(min(winkel, 60 - winkel)) < TEXEL / 2
    if z <= 2.55:
        return "q" if naht else "P" if z > 2.05 or seite == "top" else "p"  # Wand der Kappe
    for fx, fy, lang, breit, dreh in FETT:
        a, b = (x - fx, y - fy) if dreh else (y - fy, x - fx)
        if abs(a) < lang and abs(b) < breit:
            return "f"
    return "m"


def flaeche(name, seite, frei=None):
    (x0, y0, z0), (x1, y1, z1) = _m.KAPPE[name]
    quer = (x1 - x0) if seite in ("front", "back", "top") else (y1 - y0)
    hoch = (y1 - y0) if seite == "top" else (z1 - z0)
    n, m = round(quer / TEXEL) | 1, max(1, round(hoch / TEXEL))
    m = m | 1 if seite == "top" else m
    rows = []
    for r in range(m):
        zeile = ""
        for s in range(n):
            u, v = (s + 0.5) / n, (r + 0.5) / m
            x, y, z = {
                "front": (x0 + u * quer, y0, z1 - v * hoch), "back": (x1 - u * quer, y1, z1 - v * hoch),
                "left": (x1, y0 + u * quer, z1 - v * hoch), "right": (x0, y1 - u * quer, z1 - v * hoch),
                "top": (x0 + u * quer, y1 - v * hoch, z1),
            }[seite]
            if frei and seite == "top" and any(abs(x) < a - 0.3 and abs(y) < b - 0.3 for a, b in frei):
                zeile += "."  # liegt unter der nächsten Stufe
            elif seite != "top" and z < -0.75:
                zeile += "r"  # hinter dem Saum
            else:
                zeile += ton(x, y, z, seite)
        rows.append(zeile)
    return w.bild(rows)


TEXTURES = {f"{n}_{s}": flaeche(n, s) for n, s in (
    ("krone_a", "left"), ("krone_b", "front"))}
TEXTURES |= {
    "krone_oben": flaeche("krone_b", "top", [(4.5, 3.6), (3.6, 4.5)]),
    "kuppe_oben": flaeche("kuppe_b", "top", [(3.4, 2.4), (2.4, 3.4)]),
    "deckel_oben": flaeche("deckel_b", "top"),
    "stufe": w.bild(["mmfmmmmmmffmmmmfmmmm", "mmfmmfmmmmmmmmmmmmfm"]),
    "stoff": w.bild(["P"] + ["p"] * 8),
    "pelle": w.PELLE_GLATT,
    "aufnaeher": w.bild(w.BILDER["gross1"]),
    "saum": w.bild(["R", "r", "r"]),
    "schirm": w.bild(["r"] * 9 + ["R"]),
    "kante": w.bild(["R"]),
    "kordel": w.bild(["sSssSssSssSssSssSssSssSss", "SsSSsSSsSSsSSsSSsSSsSSsSS"]),
}

USE = {
    "krone_a": {"front": "stoff", "back": "stoff", "left": "krone_a_left", "right": "krone_a_left"},
    "krone_b": {"left": "stoff", "right": "stoff", "front": "krone_b_front", "back": "krone_b_front", "top": "krone_oben"},
    "kuppe_a": {"left": "stufe", "right": "stufe"},
    "kuppe_b": {"front": "stufe", "back": "stufe", "top": "kuppe_oben"},
    "deckel_b": {"top": "deckel_oben"},
    "aufnaeher": w.nutze("aufnaeher"),
    "saum": {"front": "saum", "back": "saum", "left": "saum", "right": "saum"},
    "schirm": {"top": "schirm", "front": "kante"},
    "schirm_ecke": {"top": "kante", "front": "kante"},
    "kordel": {"front": "kordel"},
}
COLORS = {"aufnaeher": "#b8564c", "kuppe_*": w.FLEISCH, "deckel_*": w.FLEISCH}
