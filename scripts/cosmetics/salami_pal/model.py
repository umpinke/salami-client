"""Salami-Kumpel: kurze dicke Salami, oben schräg angeschnitten, mit großen Augen, Ärmchen (eins winkt) und Beinchen."""
import importlib.util, os
_s = importlib.util.spec_from_file_location("wurst", os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "salami_cap", "wurst.py"))
w = importlib.util.module_from_spec(_s)
_s.loader.exec_module(w)

HAUT, AUGE, GLANZ, BACKE = "#a83d36", "#241311", "#ffffff", "#ee9a86"


def build(h):
    c = h.hat("salami_pal", {"en_us": "Salami buddy", "de_de": "Salami-Kumpel"}, anchor="shoulder", bob=0.7, sway=7, buddy=True)
    ax, ay, az = h.SHOULDER_ANCHOR

    def box(name, color, low, high, parent=None):
        if parent is None:
            low, high = [tuple(p + a for p, a in zip(e, (ax, ay, az))) for e in (low, high)]
        h.box(c, color, low, high, parent, name=name)

    # Beinchen mit Füßen
    for s in (-1, 1):
        box("bein", w.PELLE, (s * 0.95 - 0.36, -0.36, 0.5), (s * 0.95 + 0.36, 0.36, 1.3))
        box("fuss", w.PELLE, (s * 0.95 - 0.55, -0.95, 0.0), (s * 0.95 + 0.55, 0.5, 0.6))

    # Körper: rund aus drei Würfeln, unten schmaler
    for a, b, i in ((2.3, 1.35, 0), (1.95, 1.95, 1), (1.35, 2.3, 2)):
        box("rumpf", HAUT, (-a, -b, 1.4 + 0.03 * i), (a, b, 5.9 + 0.03 * i))
    for a, b, i in ((1.86, 1.1, 0), (1.1, 1.86, 1)):
        box("rumpf_unten", HAUT, (-a, -b, 1.02 + 0.03 * i), (a, b, 1.6))

    # Schnittfläche: kippt nach vorn, damit man sie auch von vorn sieht
    kopf = h.pivot(c, (ax, ay, az + 6.0), (12, 0, 0), name="kopf")
    w.scheibe(h, c, "schnitt", 10, 4.75, (0, 0, 0.2), 1.3, "z", kopf)

    # Gesicht
    for s in (-1, 1):
        x = s * 0.82
        box("auge", AUGE, (x - 0.42, -2.42, 3.37), (x + 0.42, -2.2, 4.67))
        box("glanz", GLANZ, (x - 0.32, -2.49, 4.07), (x + 0.1, -2.35, 4.49))
        box("glanz", GLANZ, (x + 0.1, -2.49, 3.52), (x + 0.3, -2.35, 3.72))
        x = s * 1.62
        box("backe", BACKE, (x - 0.3, -2.06, 2.92), (x + 0.3, -1.88, 3.30))
    box("mund", AUGE, (-0.3, -2.4, 2.77), (0.3, -2.2, 2.97))
    for s in (-1, 1):
        box("mund", AUGE, (s * 0.4 - 0.12, -2.4, 2.92), (s * 0.4 + 0.12, -2.2, 3.14))

    # Fliege in Basilikumgrün
    box("knoten", "#3f7032", (-0.24, -2.68, 1.42), (0.24, -2.2, 1.9))
    for s in (-1, 1):
        for x0, x1, hoch, vorn in ((0.2, 0.62, 0.14, 2.5), (0.6, 1.08, 0.38, 2.55)):
            a, b = sorted((s * x0, s * x1))
            box("fliege", "#5f9a48", (a, -vorn, 1.66 - hoch), (b, -2.12, 1.66 + hoch))

    # Ärmchen: links winkt es, rechts liegt es am Bauch
    for ort, dreh in (((2.15, -0.3, 2.9), (10, -140, 0)), ((-1.98, -1.25, 3.0), (-42, 0, 0))):
        q = h.pivot(c, [p + a for p, a in zip(ort, (ax, ay, az))], dreh, name="arm")
        box("arm", w.PELLE, (-0.3, -0.3, -1.25), (0.3, 0.3, 0.1), q)
        box("hand", w.PELLE, (-0.42, -0.42, -1.85), (0.42, 0.42, -1.1), q)
