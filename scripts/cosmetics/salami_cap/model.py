"""Salami-Cap: Kappe in Pellenrot, die Kuppel ist die Schnittfläche einer Salami, vorn eine Scheibe als Aufnäher, dazu
gebogener dunkler Schirm und helle Kordel.

KAPPE: Name → (untere, obere Ecke) relativ zum Drehpunkt; texture.py rechnet daraus das durchlaufende Muster.
"""
import importlib.util, os
_s = importlib.util.spec_from_file_location("wurst", os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "salami_cap", "wurst.py"))
w = importlib.util.module_from_spec(_s)
_s.loader.exec_module(w)

Z = 6.5
KAPPENROT = w.FARBEN["p"]


def _k(rx, ry, low, high):
    return ((-rx, -ry, low - Z), (rx, ry, high - Z))


KAPPE = {
    "krone_a": _k(5.05, 4.55, 5.00, 8.95),
    "krone_b": _k(4.55, 5.05, 5.00, 9.00),
    "kuppe_a": _k(4.50, 3.60, 8.90, 9.85),
    "kuppe_b": _k(3.60, 4.50, 8.90, 9.90),
    "deckel_a": _k(3.40, 2.40, 9.80, 10.45),
    "deckel_b": _k(2.40, 3.40, 9.80, 10.50),
}


def build(h):
    c = h.hat("salami_cap", {"en_us": "Salami Cap", "de_de": "Salami-Cap"}, anchor="head")
    m = h.pivot(c, (0, 0, Z), (-4, 0, 0), name="kappe")
    for name, (low, high) in KAPPE.items():
        h.box(c, KAPPENROT if name.startswith("krone") else w.FLEISCH, low, high, m, name=name)
    h.box(c, w.PELLE, (-0.6, -0.6, 3.9), (0.6, 0.6, 4.35), m, name="knopf")
    w.scheibe(h, c, "aufnaeher", 10, 3.2, (0, -5.1, 1.1), 0.5, "y", m)

    # Saum aus Pelle rundum, darauf vorn die Kordel
    h.box(c, w.PELLE, (-5.17, -4.45, -1.62), (5.17, 4.45, -0.55), m, name="saum")
    h.box(c, w.PELLE, (-4.45, -5.17, -1.60), (4.45, 5.17, -0.53), m, name="saum")
    h.box(c, w.SCHNUR, (-4.3, -5.5, -0.93), (4.3, -5.1, -0.44), m, name="kordel")
    for s in (-1, 1):
        h.box(c, w.SCHNUR, (s * 4.45 - 0.35, -5.55, -1.05), (s * 4.45 + 0.35, -5.0, -0.36), m, name="kordel_ende")

    # Schirm: sanft gebogen, drei Streifen nebeneinander, vorn mit heller Kante aus Fleischrot
    for s, kipp in ((0, 0), (-1, 9), (1, 9)):
        p = h.pivot(c, (s * 2.55, -4.8, -1.15), (6, s * kipp, 0), m, name="schirm")
        a, b = sorted((-0.05 * s, s * 2.35)) if s else (-2.55, 2.55)
        lang, duenn = (4.7, 0.19) if s else (5.4, 0.22)
        h.box(c, w.PELLE, (a, -lang, -duenn), (b, 0.0, duenn), p, name="schirm")
        if s:
            a, b = sorted((-0.05 * s, s * 1.5))
            h.box(c, w.PELLE, (a, -lang - 0.45, -duenn), (b, -lang, duenn), p, name="schirm_ecke")
