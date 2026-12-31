"""Schnitzelhammer: Fleischklopfer als Streitkolben an der linken Hüfte.

Der Kopf hängt hinter und unter der Hand am Oberschenkel: Stacheln nach hinten, Salamischeibe nach vorn. Der Stiel lehnt nach
außen und vorn und geht so außen am schwingenden Arm (x 4…8) vorbei. Alles hängt an Metzgergarn und schwingt um den Knoten am Gürtel.
"""
import math

STAHL, KANTE, KUPFER, SPITZE = "#2f1a22", "#4f3030", "#d06a3c", "#ffe8c0"
ROT, GARN, BLATT = "#a3262e", "#e6c6a6", "#5fa04a"


def gedreht(a, b, eigen):
    """Winkel (x, y, z) für: erst um die eigene Längsachse z drehen, dann um x und y kippen."""
    a, b, e = (math.radians(g) for g in (a, b, eigen))
    m = ((math.cos(b), math.sin(a) * math.sin(b)), (0, math.cos(a)), (-math.sin(b), math.sin(a) * math.cos(b)))
    p, q = ([z[0] * math.cos(w) + z[1] * math.sin(w) for z in m] for w in (e, e + math.pi / 2))
    return tuple(math.degrees(w) for w in (math.atan2(q[2], math.cos(a) * math.cos(b)), math.asin(-p[2]), math.atan2(p[1], p[0])))


KNOTEN = (3.15, 3.2, -10.9)      # Drehpunkt am Gürtel, hinter dem Arm
KOPF = (7.95, 3.6, -18.9)         # Mitte des Hammerkopfs
LAGE = gedreht(8, 13, 14)        # nach vorn (mehr legt die Salamischeibe in den Schatten), nach außen, um den eigenen Stiel: so zeigen sich die Stacheln im Profil
# Name, Farbe, halbe Breite, von, bis: schlanke Stufenpyramide vom dunklen Stahl zur hellen Spitze
STACHEL = (("stachel_a", STAHL, 0.8, 3.4, 3.95), ("stachel_b", "#8a3a30", 0.58, 3.95, 4.5), ("stachel_c", "#f08a4a", 0.36, 4.5, 5.05), ("stachel_d", SPITZE, 0.17, 5.05, 5.45))


def dreh(v):
    x, y, z = v
    a, b, c = (math.radians(g) for g in LAGE)
    y, z = y * math.cos(a) - z * math.sin(a), y * math.sin(a) + z * math.cos(a)
    x, z = x * math.cos(b) + z * math.sin(b), -x * math.sin(b) + z * math.cos(b)
    return (x * math.cos(c) - y * math.sin(c), x * math.sin(c) + y * math.cos(c), z)


def build(h):
    c = h.hat("schnitzel_hammer", {"en_us": "Schnitzel Smasher", "de_de": "Schnitzelhammer"}, anchor="belt", slot="hip", reward="salami_schnitzel_hammer")

    # Gürtel: dickes gedrehtes Garn
    h.box(c, GARN, (-4.4, -2.4, -11.6), (4.4, 2.4, -10.0), name="gurt")

    p = h.pivot(c, KNOTEN, name="schwung")
    p["swing"] = [7, 0, 2.5]
    ort = [a - b for a, b in zip(KOPF, KNOTEN)]
    k = h.pivot(c, ort, LAGE, p, name="hammer")

    def block(name, farbe, r, z0, z1):
        h.box(c, farbe, (-r, -r, z0), (r, r, z1), k, name=name)

    # Kopf: schmaler Kern, an beiden Enden dicke Schlagplatten
    h.box(c, STAHL, (-2.2, -1.8, -2.2), (2.2, 1.8, 2.2), k, name="kern")
    h.box(c, "#40252a", (-2.34, -2.3, -2.34), (2.34, -1.75, 2.34), k, name="reif")
    h.box(c, "#40252a", (-2.34, 1.75, -2.34), (2.34, 2.3, 2.34), k, name="reif")
    h.box(c, KANTE, (-2.65, -3.7, -2.65), (2.65, -2.3, 2.65), k, name="platte_vorn")
    h.box(c, KANTE, (-2.65, 2.3, -2.65), (2.65, 3.4, 2.65), k, name="platte_hinten")
    for i in (-1, 0, 1):
        for j in (-1, 0, 1):
            x, z = i * 1.72, j * 1.72
            for name, farbe, r, y0, y1 in STACHEL:
                h.box(c, farbe, (x - r, y0, z - r), (x + r, y1, z + r), k, name=name)
    # Rüssel des Schweinekopfs auf der Außenwange (innen ist er nur gemalt), genau über dem gemalten
    h.box(c, "#ff9484", (2.15, -1.08, -1.467), (2.65, 1.08, -0.367), k, name="ruessel")

    # Stiel, gedrechselt
    block("zapfen", KUPFER, 0.75, -2.75, -2.2)
    block("muffe", KUPFER, 1.0, 2.2, 3.0)
    block("hals", ROT, 0.62, 4.1, 5.4)
    block("wickel", GARN, 0.84, 3.15, 3.65)
    block("wickel", GARN, 0.8, 3.69, 4.2)
    block("perle", GARN, 0.88, 5.2, 5.65)
    block("griff", ROT, 0.76, 5.65, 9.3)
    block("perle", GARN, 0.92, 9.3, 9.75)
    block("knauf", ROT, 1.12, 9.75, 10.9)
    block("knauf_dach", KUPFER, 0.95, 10.9, 11.25)

    # Garn vom Gürtel zum Stiel
    def seil(a, b, r, name="seil"):
        d = [q - o for o, q in zip(a, b)]
        lang = math.sqrt(sum(v * v for v in d))
        t = h.pivot(c, a, (math.degrees(math.asin(-d[1] / lang)), math.degrees(math.atan2(d[0], d[2])), 0), p, name=name)
        h.box(c, GARN, (-r, -r, 0), (r, r, lang), t, name=name)

    def am_stiel(v):
        return [a + b for a, b in zip(ort, dreh(v))]

    # kurz senkrecht hinter der Hand herab (der schwingende Arm reicht bis z -12,5), dann ziehen zwei straffe Stränge das Gewicht
    ecke = (0.6, 1.9, -2.0)
    seil((0, 0.3, 0), ecke, 0.36)
    seil(ecke, am_stiel((-0.3, 0.75, 4.0)), 0.3)
    seil((ecke[0], ecke[1] + 0.25, ecke[2] - 0.35), am_stiel((-0.3, 0.8, 3.35)), 0.3)
    h.box(c, "#dcb492", (ecke[0] - 0.48, ecke[1] - 0.42, ecke[2] - 0.7), (ecke[0] + 0.48, ecke[1] + 0.6, ecke[2] + 0.4), p, name="schlinge")
    h.box(c, GARN, (-0.55, -0.8, -0.5), (0.5, 0.55, 0.6), p, name="knoten")
    for i, (w, lang) in enumerate(((-150, 1.4), (150, 1.2))):
        e = h.pivot(c, (-0.1, 0.65 + 0.1 * i, -0.2), (-25, w, 0), p, name="ende")
        h.box(c, GARN, (-0.2, -0.12, 0), (0.2, 0.12, lang), e, name="ende")
    # Lorbeerblatt: im Wickel eingebunden, steht nach außen, oben und hinten ab und ist um die Längsachse gekippt
    b = h.pivot(c, am_stiel((0.55, 0.3, 3.75)), gedreht(-20, 68, 42), p, name="lorbeer")
    h.box(c, BLATT, (-0.95, -0.1, 0), (0.95, 0.1, 3.6), b, name="blatt")
