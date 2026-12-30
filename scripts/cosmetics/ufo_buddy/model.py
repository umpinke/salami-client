"""Ufo-Kumpel: kleine Untertasse mit grünem Piloten, die gerade eine Mini-Kuh hochbeamt."""
import math

HUELLE, UNTEN, GLAS, ALIEN = "#3b2147", "#24122e", "#8ff5e0", "#7be04a"
STRAHL, LAMPE, KUH, FELL = "#a4ffd0", "#ff5fa8", "#6b4430", "#f4ece2"


def build(h):
    c = h.hat("ufo_buddy", {"en_us": "UFO Buddy", "de_de": "Ufo-Kumpel"}, anchor="shoulder", scale=0.82, glow=True, bob=0.9, sway=14, buddy=True, reward="shop_ufo_buddy")
    ax, ay, az = h.SHOULDER_ANCHOR

    def at(p):
        return p[0] + ax, p[1] + ay, p[2] + az

    schraeg = h.pivot(c, at((0, 0, 0)), (0, 0, 45), name="schraeg")

    def teller(name, farbe, r, z0, z1):
        """Achteck: ein Kreuz gerade, eins um 45° gedreht und eine Spur flacher."""
        t = r * math.tan(math.radians(22.5))
        for a, b in ((r, t), (t, r)):
            h.box(c, farbe, at((-a, -b, z0)), at((a, b, z1)), name=name)
            h.box(c, farbe, (-a, -b, z0 + 0.03), (a, b, z1 - 0.03), schraeg, name=name)

    teller("rand", HUELLE, 3.1, 4.3, 4.95)
    teller("deck", HUELLE, 2.2, 4.95, 5.5)
    teller("bauch", UNTEN, 2.1, 3.8, 4.3)
    h.box(c, STRAHL, at((-0.8, -0.8, 3.62)), at((0.8, 0.8, 3.85)), name="linse")
    # Lichter rundum
    for i in range(4):
        for eltern, versatz in ((None, at((0, 0, 0))), (schraeg, (0, 0, 0))):
            x, y = ((0, -3.1), (3.1, 0), (0, 3.1), (-3.1, 0))[i]
            h.box(c, LAMPE if eltern is None else STRAHL, (versatz[0] + x - 0.3, versatz[1] + y - 0.3, versatz[2] + 4.42), (versatz[0] + x + 0.3, versatz[1] + y + 0.3, versatz[2] + 4.86), eltern, name="lampe" if eltern is None else "lampe_gruen")
    # Pilot unter der Glaskuppel
    h.box(c, ALIEN, at((-0.5, -0.4, 5.4)), at((0.5, 0.4, 6.0)), name="alien_rumpf")
    h.box(c, ALIEN, at((-0.85, -0.75, 5.95)), at((0.85, 0.65, 7.1)), name="alien_kopf")
    h.box(c, GLAS, at((-1.35, -1.35, 5.5)), at((1.35, 1.35, 7.5)), name="glas")
    h.box(c, HUELLE, at((-0.4, -0.4, 7.5)), at((0.4, 0.4, 7.72)), name="knopf")
    h.box(c, LAMPE, at((-0.14, -0.14, 7.72)), at((0.14, 0.14, 8.5)), name="antenne")
    h.box(c, LAMPE, at((-0.3, -0.3, 8.5)), at((0.3, 0.3, 9.1)), name="antenne")
    # Strahl: zwei Stufen aus Streifen mit Lücken
    h.box(c, STRAHL, at((-1.4, -1.4, 1.9)), at((1.4, 1.4, 3.62)), name="strahl")
    h.box(c, STRAHL, at((-2.0, -2.0, 0.0)), at((2.0, 2.0, 1.9)), name="strahl")
    # Kuh, hängt schief im Strahl
    k = h.pivot(c, at((0, 0.1, 1.65)), (-10, 18, 42), name="kuh")
    h.box(c, KUH, (-0.75, -1.1, -0.5), (0.75, 1.1, 0.7), k, name="kuh_rumpf")
    h.box(c, KUH, (-0.65, -2.0, 0.1), (0.65, -1.05, 1.2), k, name="kuh_kopf")
    for x in (-0.48, 0.48):
        for y in (-0.8, 0.8):
            h.box(c, FELL, (x - 0.22, y - 0.22, -1.2), (x + 0.22, y + 0.22, -0.45), k, name="kuh_bein")
        h.box(c, FELL, (x * 1.4 - 0.12, -1.5, 1.15), (x * 1.4 + 0.12, -1.25, 1.5), k, name="kuh_horn")
