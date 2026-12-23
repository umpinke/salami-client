"""Snapback: hohe Kappe aus sechs Paneelen, flacher Schirm mit kräftiger Unterseite, Knopf, hinten Bogen mit Verschluss.

KAPPE, SCHIRM: Name → (untere Ecke, obere Ecke) relativ zum Drehpunkt; texture.py rechnet daraus die Paneele.
"""
SCHWARZ, WEISS, AKZENT = "#24252a", "#ebe5d8", "#ff6a1f"
Z = 6.5


def _k(rx, ry, low, high):
    return ((-rx, -ry, low - Z), (rx, ry, high - Z))


KAPPE = {
    "krone_a": _k(5.05, 4.76, 5.00, 9.15),
    "krone_b": _k(4.76, 5.05, 5.00, 9.20),
    "kuppe_a": _k(4.45, 3.85, 9.05, 10.05),
    "kuppe_b": _k(3.85, 4.45, 9.05, 10.10),
    "deckel_a": _k(3.35, 2.60, 9.90, 10.65),
    "deckel_b": _k(2.60, 3.35, 9.90, 10.70),
}


def build(h):
    c = h.hat("snapback", {"en_us": "Snapback", "de_de": "Snapback"}, anchor="head")
    m = h.pivot(c, (0, 0, Z), (-5, 0, 0), name="kappe")
    for name, (low, high) in KAPPE.items():
        h.box(c, WEISS if name.endswith("b") else SCHWARZ, low, high, m, name=name)
    h.box(c, AKZENT, (-0.55, -0.55, 4.1), (0.55, 0.55, 4.5), m, name="knopf")

    # Schirm: drei Streifen hintereinander (vorn runder), oben Stoff, unten Akzent
    s = h.pivot(c, (0, -4.7, 5.1 - Z), (3, 0, 0), m, name="schirm")
    for w, y0, y1 in ((4.75, -4.5, 0.0), (4.3, -5.1, -4.5), (3.4, -5.5, -5.1)):
        h.box(c, SCHWARZ, (-w, y0, 0.0), (w, y1, 0.32), s, name="schirm")
        h.box(c, AKZENT, (-w, y0, -0.2), (w, y1, 0.0), s, name="schirm_unten")

    # Verschluss im Bogen hinten
    h.box(c, WEISS, (-2.3, 4.85, 5.08 - Z), (2.3, 5.2, 5.78 - Z), m, name="verschluss")
