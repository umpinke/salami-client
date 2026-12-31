"""Topfhelm: umgedrehter Emaille-Kochtopf als Ritterhelm, Kochlöffel als Nasenschutz, Helmbusch aus Spaghetti mit Fleischbällchen."""
import math

EMAILLE, RAND, NUDEL, SOSSE, FLEISCH, HOLZ, BASILIKUM = "#a8232b", "#1e1416", "#f4d58a", "#d63a24", "#7a4a2e", "#c08a50", "#4f9a3e"
#          Name, Abstand gerade, Abstand schräg (Kopfecke mit Haarlage: 6,43), unten, oben
STUFEN = (("rand", 5.8, 6.8, 4.95, 5.75), ("wand", 5.5, 6.5, 5.7, 10.2), ("schulter", 5.05, 5.85, 10.1, 10.7))
#          Mittellinie des Schweifs (y, z) vom Topf über den Scheitel nach hinten
BOGEN = ((-2.0, 10.1), (-0.9, 12.45), (1.9, 13.35), (5.0, 12.2), (6.9, 9.7))
BUENDEL = ((0, 0.8, 1.25), (1.75, 0, 1.2), (-1.75, 0, 1.2))      # drei Nudelbündel nebeneinander: seitlich, nach außen, halbe Kante
W = math.sqrt(0.5)


def topf(h, c):
    schraeg = h.pivot(c, (0, 0, 0), (0, 0, 45), name="schraeg")
    for name, r, d, z0, z1 in STUFEN:
        a = d * math.sqrt(2) - r      # halbe Länge der geraden Seite
        b = r * math.sqrt(2) - d      # halbe Länge der schrägen Seite
        for i, (teil, x, y, wo, art) in enumerate((("y", a, r, None, "g"), ("x", r, a, None, "g"), ("y", b, d, schraeg, "s"), ("x", d, b, schraeg, "s"))):
            h.box(c, EMAILLE if name != "rand" else RAND, (-x, -y, z0 + i * 0.03), (x, y, z1 - i * 0.03), wo, name=f"{name}_{art}{teil}")
    h.box(c, RAND, (-3.4, -4.1, 10.5), (3.4, 2.4, 10.95), name="loch")
    return schraeg


def griffe(h, c):
    for s in (1, -1):
        p = h.pivot(c, (s * 5.4, 0, 7.3), (0, s * 72, 0), name="griff")
        for y in (-1.75, 1.75):
            h.box(c, RAND, (-0.45, y - 0.45, 0), (0.45, y + 0.45, 1.75), p, name="griff")
        # Bügel längs der x-Achse, damit das Licht der Länge nach auf ihm liegt
        q = h.pivot(c, (0, 0, 1.55), (-44, 0, s * 90), p, name="griff")
        for x in (-1.75, 1.75):
            h.box(c, RAND, (x - 0.4, -0.4, -0.25), (x + 0.4, 0.4, 1.9), q, name="griff")
        h.box(c, RAND, (-2.35, -0.52, 1.45), (2.35, 0.52, 2.45), q, name="griff")


def loeffel(h, c):
    y = -5.4
    for s in (1, -1):
        h.box(c, HOLZ, (min(s * 1.0, s * 1.4), y - 0.48, 7.1), (max(s * 1.0, s * 1.4), y, 9.0), name="laffe")
    for z0, z1 in ((9.4, 9.85), (6.25, 6.75)):
        h.box(c, HOLZ, (-0.78, y - 0.5, z0), (0.78, y, z1), name="laffe")
    h.box(c, HOLZ, (-1.05, y - 0.3, 6.7), (1.05, y - 0.05, 9.42), name="mulde")
    h.box(c, HOLZ, (-0.4, y - 0.78, 3.4), (0.4, y - 0.3, 6.6), name="laffe")


def rolle(h, c, unten, oben, aussen, name):
    """Drehpunkt in ``unten``, z zeigt nach ``oben``, um 45° um die eigene Achse gerollt: So liegt eine Kante außen (``aussen``)
    und beide sichtbaren Seiten (front, right) zeigen schräg ins Licht statt flach zur Seite."""
    def kreuz(a, b):
        return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]

    def eins(a):
        n = math.sqrt(sum(k * k for k in a))
        return [k / n for k in a]

    z = eins([o - u for u, o in zip(unten, oben)])
    x = eins(kreuz(z, aussen))
    y = kreuz(z, x)
    x, y = [(p + q) * W for p, q in zip(x, y)], [(q - p) * W for p, q in zip(x, y)]
    dreh = (math.atan2(y[2], z[2]), math.asin(max(-1, min(1, -x[2]))), math.atan2(x[1], x[0]))
    return h.pivot(c, unten, [math.degrees(k) for k in dreh], name=name)


def buendel(h, c, farbe, p, x, aussen, s, z0, z1, name):
    u, v = (x - aussen) * W, (-aussen - x) * W
    return h.box(c, farbe, (u - s, v - s, z0), (u + s, v + s, z1), p, name=name)


def schweif(h, c):
    winkel = [math.atan2(y1 - y0, z1 - z0) for (y0, z0), (y1, z1) in zip(BOGEN, BOGEN[1:])]
    knick = [0.1] + [math.tan((b - a) / 2) for a, b in zip(winkel, winkel[1:])] + [0.1]      # so weit reicht jedes Bündel über den Knick
    for i, (a, b) in enumerate(zip(BOGEN, BOGEN[1:])):
        lang = math.dist(a, b)
        aussen = (0, -math.cos(winkel[i]), math.sin(winkel[i]))
        k0, k1 = knick[i], knick[i + 1]
        if i > 1:      # hinten läuft z zurück zum Scheitel: Zeile 0 der Bilder liegt immer oben
            a, b, k0, k1 = b, a, k1, k0
        belag = i in (1, 2)
        p = rolle(h, c, (0, *a), (0, *b), aussen, "bogen")
        kamm = rolle(h, c, (0, *a), (0, *b), aussen, "kamm") if belag else p      # am Scheitel liegt die Soße dick auf dem Kamm
        for x, o, s in BUENDEL:
            mitte = belag and x == 0
            t = o + s * 1.1
            buendel(h, c, SOSSE if mitte else NUDEL, kamm if mitte else p, x, o, s + (0.09 if mitte else 0.02 * (i % 2)), -k0 * t, lang + k1 * t, "kamm" if mitte else "belag" if belag else "nudeln")
    h.box(c, SOSSE, (-2.5, -1.7, 10.6), (2.5, 3.7, 11.8), name="kappe")      # Soße im Topf schließt die Lücke unter dem Bogen
    # Vier Strähnen fächern in den Nacken, verschieden lang
    for x0, x1, y0, y1, oben, unten, s in ((-0.85, -1.1, 6.5, 8.5, 10.6, 2.9, 1.15), (0.95, 1.5, 6.4, 8.3, 10.7, 3.7, 1.12), (-2.3, -4.6, 6.1, 7.7, 10.6, 3.9, 1.05), (2.4, 4.9, 6.1, 7.6, 10.6, 4.5, 1.05)):
        a, b = (x1, y1, unten), (x0, y0, oben)
        p = rolle(h, c, a, b, (0.12 * x1, 1, 0.2), "straehne")
        h.box(c, NUDEL, (-s, -s, 0), (s, s, math.dist(a, b)), p, name="straehne")


def schlaufen(h, c, schraeg):
    """Einzelne Nudeln, die aus dem Busch springen"""
    # eine hängt vorn über den Topf
    h.box(c, NUDEL, (3.0, -5.9, 10.62), (3.8, -2.2, 11.2), name="schlaufe")
    h.box(c, NUDEL, (2.98, -6.0, 7.9), (3.78, -5.4, 11.1), name="schlaufe")
    # und eine Schlinge rechts hinten auf der roten Emaille
    h.box(c, NUDEL, (-1.4, 2.6, 10.6), (1.4, 6.7, 11.05), schraeg, name="schlinge")
    h.box(c, NUDEL, (-1.4, 6.4, 7.45), (1.4, 6.8, 11.0), schraeg, name="schlinge")


def kloss(h, c, schraeg, x, y, z, r, zunge=-1):
    """Rund: zwei verdrehte Quader als Gürtel, zwei schmalere für oben und unten; Soßenkappe mit einer Zunge nach vorn oder hinten"""
    g = r * 0.91
    h.box(c, FLEISCH, (x - g, y - g, z - r * 0.5), (x + g, y + g, z + r * 0.42), name="kloss")
    u, v = (x + y) * W, (y - x) * W
    h.box(c, FLEISCH, (u - g, v - g, z - r * 0.46), (u + g, v + g, z + r * 0.46), schraeg, name="kloss_quer")
    k = r * 0.75
    h.box(c, FLEISCH, (x - k, y - k, z - r * 0.78), (x + k, y + k, z + r * 0.76), name="kloss")
    k = r * 0.55
    h.box(c, SOSSE, (x - k * 1.0, y - k * 1.2, z + r * 0.6), (x + k * 1.2, y + k * 1.0, z + r + 0.08), name="kappe")
    y0, y1 = sorted((y + zunge * r * 1.03, y + zunge * r * 0.5))
    h.box(c, SOSSE, (x - k * 0.1, y0, z + 0.1), (x + k * 0.95, y1, z + r * 0.84), name="kappe")


def basilikum(h, c):
    for at, dreh in (((-1.1, -4.1, 11.9), (25, 20, 12)), ((-2.2, -2.9, 12.9), (5, -35, -25))):
        p = h.pivot(c, at, dreh, name="blatt")
        h.box(c, BASILIKUM, (-1.0, -0.07, -0.2), (1.0, 0.07, 2.2), p, name="blatt")


def build(h):
    c = h.hat("pot_helm", {"en_us": "Pot Helm", "de_de": "Topfhelm"}, anchor="head", slot="head", reward="salami_pot_helm")
    schraeg = topf(h, c)
    griffe(h, c)
    loeffel(h, c)
    schweif(h, c)
    schlaufen(h, c, schraeg)
    kloss(h, c, schraeg, -2.5, -3.7, 11.9, 1.3)
    kloss(h, c, schraeg, 1.2, 1.8, 15.45, 1.2, zunge=1)
    basilikum(h, c)
