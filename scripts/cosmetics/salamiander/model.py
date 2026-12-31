"""Salamiander: ein Feuersalamander aus Salami. Er liegt faul auf der Schulter, sein Schwanz ist schon in Scheiben
geschnitten (am Stumpf wächst ein neuer nach), und eine davon hält er dem Betrachter hin.

Spart Teile: hat ein Drehpunkt zwei Texturen, hängt die zweite an einem eigenen Drehpunkt ohne Drehung darin."""
import math

PELLE, SCHNITT, SCHNUR = "#7a1622", "#c8364a", "#dba294"
RAND, DUNKEL, ORANGE, NEU = "#a32833", "#2a0a12", "#ff7a3c", "#c23c40"


def build(h):
    c = h.hat("salamiander", {"en_us": "Salamiander", "de_de": "Salamiander"}, anchor="shoulder", scale=0.9, bob=0.4, sway=5, buddy=True, reward="salami_salamiander")
    ax, ay, az = h.SHOULDER_ANCHOR
    ax += 0.45  # etwas nach außen: der Kopf des Spielers braucht Platz

    def at(p):
        return p[0] + ax, p[1] + ay, p[2] + az

    def box(name, farbe, a, b):
        h.box(c, farbe, at(a), at(b), name=name)

    def kern(p, name, r, dick, stufen):
        """Rand einer runden Scheibe: drei Würfel, genau so gestuft wie der ausgeschnittene Kreis im Bild"""
        d, (b, i) = dick / 2 - 0.03, [r * s for s in stufen]
        for x, z in ((b, r), (i, i), (r, b)):
            h.box(c, RAND, (-x, -d, -z), (x, d, z), p, name=name)

    def scheibe(name, ort, dreh, r, dreht=0, dick=0.44, stufen=(3 / 7, 5 / 7)):
        p = h.pivot(c, at(ort), dreh, name=name)
        kern(p, "kern", r, dick, stufen)
        q = h.pivot(c, (0, 0, 0), (0, dreht, 0), p, name=name)
        h.box(c, SCHNITT, (-r, -dick / 2, -r), (r, dick / 2, r), q, name=name)
        return p

    # ---- Rumpf: Brust und Hüfte mit Rückenwulst, straff geschnürt; die Hüfte schwingt weit nach außen
    brust = h.pivot(c, at((0, -1.0, 0)), (0, 0, -8), name="brust")
    h.box(c, PELLE, (-1.45, -1.2, 0.35), (1.45, 1.7, 1.95), brust, name="brust")
    h.box(c, PELLE, (-0.95, -1.0, 1.9), (0.95, 1.5, 2.35), h.pivot(c, (0, 0, 0), (0, 0, 0), brust, name="wulst"), name="wulst")
    huefte = h.pivot(c, at((0.5, 0.45, 0)), (0, 0, -32), name="huefte")
    h.box(c, PELLE, (-1.35, -0.4, 0.3), (1.35, 2.6, 1.88), huefte, name="rumpf")
    h.box(c, PELLE, (-0.85, 0.0, 1.8), (0.85, 1.95, 2.24), h.pivot(c, (0, 0, 0), (0, 0, 0), huefte, name="wulst"), name="wulst")
    band = h.pivot(c, (0, 0, 0), (0, 0, 0), huefte, name="schnur")
    for y in (0.35, 1.45):
        h.box(c, SCHNUR, (-1.43, y, 0.75), (1.43, y + 0.24, 1.99), band, name="schnur")
        h.box(c, SCHNUR, (-0.93, y, 1.9), (0.93, y + 0.24, 2.32), band, name="schnur")

    # ---- Kopf: breit und flach, die Augen sitzen halb versenkt oben drauf
    k = h.pivot(c, at((0, -1.8, 1.7)), (0, 4, 7), name="kopf")
    h.box(c, PELLE, (-2.625, -2.6, -1.3), (2.625, 0.15, 1.2), k, name="kopf")
    g = h.pivot(c, (0, 0, 0), (0, 0, 0), k, name="gesicht")
    h.box(c, PELLE, (-2.125, -3.0, -1.3), (2.125, -2.55, 0.95), g, name="gesicht")
    a = h.pivot(c, (0, 0, 0), (0, 0, 0), k, name="auge")
    for s in (-1, 1):
        x = sorted((s * 1.05, s * 2.55))
        h.box(c, DUNKEL, (x[0], -3.12, 0.3), (x[1], -1.7, 1.74), a, name="auge")

    # ---- Patschefüße: rund durch zwei Würfel, die Zehen gefächert. Alle Zehen einer Richtung teilen sich einen Drehpunkt.
    zehen = {0: c}

    def zeh(ort, grad, lang=0.55, b=0.21, hoch=0.42):
        """Zeh ab ``ort`` nach vorn, um ``grad`` nach außen gedreht"""
        if grad and grad not in zehen:
            zehen[grad] = h.pivot(c, at((0, 0, 0)), (0, 0, grad), name="zehen")
        w = math.radians(grad)
        x, y = ort[0] * math.cos(w) + ort[1] * math.sin(w), ort[1] * math.cos(w) - ort[0] * math.sin(w)
        a, b_ = (x - b, y - lang, 0.03), (x + b, y + 0.2, hoch)
        if grad:
            h.box(c, ORANGE, a, b_, zehen[grad], name="zeh")
        else:
            box("zeh", ORANGE, a, b_)

    def fuss(x, y, grade, hinten=0.6, hoch=0.62, rund=True):
        box("fuss", PELLE, (x - 0.72, y - 0.4, 0.0), (x + 0.72, y + hinten - 0.2, hoch))
        if rund:
            box("fuss", PELLE, (x - 0.5, y - 0.62, 0.0), (x + 0.5, y + hinten, hoch - 0.05))
        for g, quer in zip(grade, (-0.5, 0, 0.5)):
            w = math.radians(g)
            zeh((x + quer + math.sin(w) * 0.45, y - 0.12 - math.cos(w) * 0.42), g)

    fuss(-1.5, -4.25, (-20, 0, 20), 1.6, rund=False)
    fuss(-1.35, 1.9, (-20, 0, 20), rund=False)
    fuss(3.75, 0.95, (0, 20, 20))
    p = h.pivot(c, at((3.4, 1.2, 0.4)), (0, -50, 0), name="schenkel")
    h.box(c, PELLE, (-0.45, -0.6, 0), (0.45, 0.6, 1.75), p, name="glied_innen")

    # ---- Vorderpfote: Oberarm zur Seite, Unterarm nach oben und vorn, auf der Handfläche die angebotene Scheibe.
    # Sie steht so weit außen, dass Auge und Mundwinkel auch von schräg vorn frei bleiben, und lehnt sich ins Licht.
    p = h.pivot(c, at((1.2, -1.2, 0.85)), (0, 0, 64), name="oberarm")
    h.box(c, PELLE, (-0.42, -3.85, -0.42), (0.42, -1.1, 0.42), p, name="glied")
    p = h.pivot(c, at((4.62, -2.95, 0.66)), (13, 10, 12), name="unterarm")
    h.box(c, PELLE, (-0.4, -0.4, -0.14), (0.4, 0.4, 0.95), p, name="glied_innen")
    h.box(c, PELLE, (-0.62, -0.7, 0.86), (0.62, 0.35, 1.45), p, name="glied_innen")
    r = 1.4
    p = scheibe("gabe", (5.3, -3.7, 3.0), (-16, 8, 14), r, dick=0.5, stufen=(5 / 11, 9 / 11))
    f = h.pivot(c, (0, 0, 0), (0, 0, 0), p, name="finger")
    for x, oben in ((-0.6, -0.86), (0.02, -0.76)):
        h.box(c, ORANGE, (x - 0.21, -0.5, -r - 0.12), (x + 0.21, 0.3, oben), f, name="finger")
    h.box(c, ORANGE, (-r - 0.14, -0.5, -0.72), (-r + 0.36, 0.3, -0.3), f, name="finger")

    # ---- Schwanz: runder Stumpf, steil nach hinten oben. Die Scheiben folgen seiner Linie und richten sich dabei auf.
    st = h.pivot(c, at((1.45, 1.95, 1.15)), (34, 0, -14), name="stumpf")
    r = 0.98
    h.box(c, PELLE, (-r * 0.68, -0.4, -r), (r * 0.68, 1.6, r), st, name="stumpf")
    h.box(c, PELLE, (-r, -0.4, -r * 0.68), (r, 1.56, r * 0.68), st, name="stumpf")
    # Seitlich am Stumpf wächst schon das neue Schwänzchen: dick am Ansatz, die orange Spitze ringelt sich hoch
    n = h.pivot(c, (0.8, 1.15, -0.1), (0, 0, -62), st, name="neu")
    h.box(c, NEU, (-0.27, -0.1, -0.27), (0.27, 1.2, 0.27), n, name="neu")
    s = h.pivot(c, (0, 1.05, -0.02), (52, 0, 0), n, name="spitze")
    h.box(c, NEU, (-0.21, -0.15, -0.2), (0.21, 0.65, 0.2), s, name="neu")
    h.box(c, ORANGE, (-0.16, 0.6, -0.15), (0.16, 0.95, 0.15), h.pivot(c, (0, 1.05, -0.02), (52, 0, 0), n, name="spitze"), name="spitze")
    faecher = ((1.92, 3.5, 2.6, 1.3, 27), (2.25, 3.78, 4.1, 1.27, 19), (3.05, 4.22, 5.5, 1.2, 10), (4.35, 4.9, 6.55, 1.1, 0), (5.85, 5.78, 6.9, 1.0, -10))
    for i, (x, y, z, r, neigung) in enumerate(faecher):
        scheibe("scheibe%d" % (i + 1), (x, y, z), (neigung, i * 5, -10 + i * 3), r, (0, 90, 180, 270, 0)[i], dick=0.64)
