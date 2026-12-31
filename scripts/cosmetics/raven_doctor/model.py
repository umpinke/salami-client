"""
Rabendoktor – flacher Lederhut mit runder, gewölbter Krempe, fast schwarze Vollmaske, davor ein roter Lederschnabel,
der in fünf Gliedern zu einem dunklen Haken herunterbiegt, darunter ein gerader Unterkiefer. Runde Leuchtgläser, drei Giftfläschchen im Hutband,
hinten zwei Rabenfedern und ein gestickter Rabenfuß. Figur schaut nach −y, +x = linke Seite des Spielers.
"""
import math

HUT, RAND, HAUBE = "#21172a", "#2b1c2e", "#1c1323"
LEDER, HORN = "#9c4232", "#241829"
KUPFER, PINK, TUERKIS, ORANGE = "#9c5234", "#ff4fb0", "#54f0e2", "#ff8a3c"


def gedreht(aussen, laengs):
    """Winkel für ``aussen`` (x, y, z), nachdem sich das Teil um ``laengs`` Grad um die eigene Längsachse gedreht hat."""
    (cx, sx), (cy, sy), (cz, sz), (c, s) = ((math.cos(math.radians(g)), math.sin(math.radians(g))) for g in (*aussen, laengs))
    m = [[cz * cy, cz * sy * sx - sz * cx, cz * sy * cx + sz * sx], [sz * cy, sz * sy * sx + cz * cx, sz * sy * cx - cz * sx], [-sy, cy * sx, cy * cx]]
    m = [[r[0] * c + r[1] * s, r[1] * c - r[0] * s, r[2]] for r in m]
    return tuple(math.degrees(w) for w in (math.atan2(m[2][1], m[2][2]), math.asin(-m[2][0]), math.atan2(m[1][0], m[0][0])))


def haube(h, c):
    # umschließt die Haarlage (±4,5, z −0,5 … 8,5)
    h.box(c, HAUBE, (-4.66, -4.66, -0.56), (4.66, 4.66, 7.6), name="haube")
    # Riemen um den Hinterkopf, Kragen des Schnabels
    for z0, z1 in ((4.7, 5.7), (0.4, 1.4)):
        h.box(c, RAND, (-4.9, -4.2, z0), (4.9, 4.94, z1), name="band")
    h.box(c, RAND, (-2.55, -5.15, -0.3), (2.55, -4.5, 4.1), name="band")
    for s in (-1, 1):
        for z0, z1 in ((4.5, 5.9), (0.2, 1.6)):
            a, b = sorted((s * 4.8, s * 5.1))
            h.box(c, KUPFER, (a, -2.6, z0), (b, -1.3, z1), name="schnalle")


# je Glied des Oberschnabels: Neigung, Länge, halbe Breite, Höhe. Die Höhe nimmt nur wenig ab, so bleibt auch die
# Unterkante glatt; schmaler wird der Schnabel, weil der gerade Unterkiefer unter dem Bogen verschwindet
GLIEDER = ((5, 2.9, 1.95, 2.65), (16, 2.6, 1.5, 2.45), (32, 2.2, 1.1, 2.1), (52, 1.8, 0.76, 1.5), (76, 1.5, 0.42, 0.85))


def schnabel(h, c):
    # Die Drehpunkte liegen auf dem First: so bleibt die Oberkante ein durchgehender Bogen
    y, z = -4.7, 4.35
    for i, (winkel, lang, w, hoch) in enumerate(GLIEDER):
        p = h.pivot(c, (0, y, z), (winkel, 0, 0), name=f"p_schnabel{i + 1}")
        if i < 3:
            h.box(c, LEDER, (-w * 0.62, -lang, -0.5), (w * 0.62, 0.1, 0), p, "schnabel")
            h.box(c, LEDER, (-w, -lang, -hoch), (w, 0.1, -0.45), p, "schnabel")
        else:
            h.box(c, HORN, (-w, -lang, -hoch), (w, 0.12, 0.07), p, "horn")
        a = math.radians(winkel)
        y, z = y - lang * math.cos(a), z - lang * math.sin(a)
    # Unterkiefer: gerade, vorn leicht angehoben, liegt im Schatten
    u = h.pivot(c, (0, -4.7, 0), (-5, 0, 0), name="p_kiefer")
    h.box(c, LEDER, (-1.42, -3.6, 0), (1.42, 0.1, 2.2), u, "kiefer")
    h.box(c, LEDER, (-1.02, -5.7, 0.06), (1.02, -3.3, 2.0), u, "kiefer")
    # Nasenlöcher, und am Haken hängt ein Tropfen Gift
    h.box(c, RAND, (-2.0, -6.9, 2.75), (2.0, -5.9, 3.2), name="band")
    h.box(c, TUERKIS, (-0.25, y + 0.12, z - 0.8), (0.25, y + 0.62, z + 0.2), name="gift_tuerkis")


def glaeser(h, c):
    for s in (-1, 1):
        p = h.pivot(c, (s * 2.8, -4.95, 5.2), (0, 0, s * 13), name="p_glas")
        for i, (x, z) in enumerate(((1.95, 0.8), (1.52, 1.45), (0.8, 1.95))):
            h.box(c, KUPFER, (-x, -0.85 + i * 0.04, -z), (x, 0.7, z), p, "fassung")
        h.box(c, PINK, (-1.43, -0.89, -1.43), (1.43, -0.795, 1.43), p, "glas")


def hut(h, c):
    k = h.pivot(c, (0, 0, 7.4), (-3, 0, 0), name="p_krempe")
    h.box(c, HUT, (-3.2, -7.8, -0.25), (3.2, 6.7, 0.25), k, "krempe")
    for turn in (0, 180):
        v = -1 if turn else 1  # gespiegelt: vorn bleibt vorn
        a = h.pivot(c, (3.15 * v, 0, 0), (0, 7, turn), k, "p_krempe_a")
        for x0, x1, vorn, hinten in ((0, 2.1, -7.3, 6.3), (2.05, 3.05, -6.4, 5.5)):
            y0, y1 = sorted((vorn * v, hinten * v))
            h.box(c, HUT, (x0, y0, -0.24), (x1, y1, 0.24), a, "krempe")
        b = h.pivot(c, (3.0, 0, 0), (0, 12, 0), a, "p_krempe_b")
        y0, y1 = sorted((-4.7 * v, 3.9 * v))
        h.box(c, HUT, (0, y0, -0.23), (2.0, y1, 0.23), b, "krempe_aussen")
    # Hutband, darüber der Hut: abgerundeter Grundriss, nach oben schmaler, der Deckel sitzt schief
    for x, y, o in ((5.1, 3.6, 8.85), (4.72, 4.72, 8.8), (3.6, 5.1, 8.75)):
        h.box(c, KUPFER, (-x, -y, 7.45), (x, y, o), name="hutband")
    h.box(c, HUT, (-4.68, -3.2, 8.6), (4.68, 3.2, 10.5), name="krone_seite")
    h.box(c, HUT, (-3.2, -4.68, 8.6), (3.2, 4.68, 10.46), name="krone_vorn")
    o = h.pivot(c, (0, 0, 10.2), (-3, 4, 0), name="p_krone")
    for x, y, z in ((3.95, 2.7, 1.46), (2.7, 3.95, 1.5)):
        h.box(c, HUT, (-x, -y, 0), (x, y, z), o, "krone_oben")


def flaschen(h, c):
    for x, w, breit, farbe, name in ((-2.75, -13, 1.0, PINK, "pink"), (0, 0, 1.15, TUERKIS, "tuerkis"), (2.75, 13, 1.0, ORANGE, "orange")):
        y, z, p = -5.75, 7.95, None
        if w:
            p, x, y, z = h.pivot(c, (x, y, z), (-4, w, 0), name="p_flasche"), 0, 0, 0
        h.box(c, farbe, (x - breit, y - 0.6, z), (x + breit, y + 0.6, z + 2), p, "gift_" + name)
        h.box(c, farbe, (x - 0.45, y - 0.42, z + 1.95), (x + 0.45, y + 0.42, z + 2.6), p, "gift_" + name)
        h.box(c, KUPFER, (x - 0.6, y - 0.55, z + 2.55), (x + 0.6, y + 0.55, z + 3.15), p, "korken")
    # Riemen davor, an beiden Enden zum Hutband geführt und vernietet
    h.box(c, RAND, (-4.1, -6.6, 8.5), (4.1, -6.25, 9.05), name="band")
    for s in (-1, 1):
        a, b = sorted((s * 3.72, s * 4.13))
        h.box(c, RAND, (a, -6.57, 8.53), (b, -3.5, 9.02), name="band")
        a, b = sorted((s * 3.6, s * 4.2))
        h.box(c, KUPFER, (a, -6.75, 8.45), (b, -6.2, 9.1), name="schnalle")


def federn(h, c):
    for x, dreh, eigen, lang in ((4.2, (-52, 0, -58), 25, 7.4), (2.8, (-32, 20, -10), 38, 9.3)):
        p = h.pivot(c, (x, 4.6, 8.0), gedreht(dreh, eigen), name="p_feder")
        h.box(c, RAND, (-2.17, -0.05, 0), (2.17, 0.05, lang), p, "feder")


def build(h):
    c = h.hat("raven_doctor", {"en_us": "Raven Doctor", "de_de": "Rabendoktor"}, anchor="head", slot="head", covers=["face"], glow=True, reward="shop_raven_doctor")
    haube(h, c)
    schnabel(h, c)
    glaeser(h, c)
    hut(h, c)
    flaschen(h, c)
    federn(h, c)
