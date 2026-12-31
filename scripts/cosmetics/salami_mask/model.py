"""Salami-Maske: angebissene Salamischeibe als Kampfmaske – Netzpelle, zwei Lagen Fleisch, glühende Augenschlitze, Lederriemen."""
import math

FLEISCH, KERN, PELLE, DUNKEL, LEDER, GLUT, FETT = "#7a1824", "#8e1f2a", "#e9dfcf", "#3a0a12", "#4a2a20", "#ff8a3c", "#f2d9c4"
MITTE = 4.05                        # Höhe der Scheibenmitte
PUNKT = 0.35                        # Kantenlänge eines Bildpunkts auf dem Fleisch
LAGEN = {"aussen": 26, "innen": 20}  # Durchmesser in Bildpunkten
RUNDUNG = 4.6                       # so weit von der Scheibenmitte reicht die dunkle Rückplatte im Biss – sie führt die Kreislinie weiter
Y_PELLE, Y_AUSSEN, Y_INNEN = -5.42, -5.76, -6.2
RUECK = 0.0                         # so weit wäre die innere Lage im Biss zurückgenommen (0 = glatt durchgebissen)
#  Der Biss in Bildpunkten der Scheibe, ab Spalte und Zeile 14: drei gleich große Zahnbögen, dazwischen zwei stumpfe Nasen (spitz sähe es nach Reißzähnen aus)
BISS = [
    "..........##",
    ".........###",
    ".........###",
    "....###..###",
    "...#########",
    "...#########",
    "...#########",
    "....########",
    "....########",
    ".###########",
    "############",
    "############",
]


def biss(x, z, mehr=0.0):
    s, t = math.floor(x / PUNKT + 13 + 1e-6) - 14, math.floor(13 - z / PUNKT + 1e-6) - 14
    return s >= 0 and t >= 0 and BISS[min(t, 11)][min(s, 11)] == "#"


def form(lage):
    """→ Zeilen (oben zuerst) mit wahr/falsch: Welche Bildpunkte gehören zur Lage?"""
    n = LAGEN[lage]
    ort = lambda i: (i + 0.5 - n / 2) * PUNKT
    mehr = RUECK if lage == "innen" else 0
    return [[math.hypot(ort(s), ort(z)) < n / 2 * PUNKT + 0.02 and not biss(ort(s), -ort(z), mehr) for s in range(n)] for z in range(n)]


def kisten(feld):
    """Wenige Rechtecke, die zusammen den ganzen Rand der Form abdecken (Spalte, Zeile, Spalte bis, Zeile bis)."""
    n = len(feld)
    voll = lambda s, z: 0 <= s < n and 0 <= z < n and feld[z][s]
    offen = {(s, z) for z in range(n) for s in range(n) if feld[z][s] and not all(voll(s + a, z + b) for a, b in ((1, 0), (-1, 0), (0, 1), (0, -1)))}
    alle = set()
    for oben in range(n):
        frei = [True] * n
        for unten in range(oben, n):
            frei = [f and feld[unten][s] for s, f in enumerate(frei)]
            s = 0
            while s < n:
                if frei[s]:
                    e = s
                    while e < n and frei[e]:
                        e += 1
                    alle.add((s, oben, e, unten + 1))
                    s = e
                else:
                    s += 1
    raus = []
    while offen:
        zahl = lambda k: sum(k[0] <= s < k[2] and k[1] <= z < k[3] for s, z in offen)
        beste = max(sorted(alle), key=zahl)
        raus.append(beste)
        offen = {(s, z) for s, z in offen if not (beste[0] <= s < beste[2] and beste[1] <= z < beste[3])}
    return raus


def scheibe(h, c, lage, farbe, vorn, hinten):
    """Vorn eine Platte mit ausgeschnittenem Bild, dahinter Kisten für die Dicke."""
    n = LAGEN[lage]
    r = n * PUNKT / 2
    h.box(c, farbe, (-r, vorn, MITTE - r), (r, vorn + 0.06, MITTE + r), name=f"bild_{lage}")
    mehr, feld = 0.1 + (RUECK if lage == "innen" else 0), form(lage)
    for a, b, d, e in kisten(feld):
        # Kisten, die mit der linken oder unteren Seite am Biss liegen, zeigen dort frisches Fleisch
        links = [biss(d * PUNKT - r + 0.15, r - (q + 0.5) * PUNKT, mehr) for q in range(b, e) if d == n or not feld[q][d]]
        unten = [biss((q + 0.5) * PUNKT - r, r - e * PUNKT - 0.15, mehr) for q in range(a, d) if e == n or not feld[e][q]]
        am = "l" * (sum(links) * 2 > len(links)) + "u" * (sum(unten) * 2 > len(unten))
        # liegt nur ein kleines Stück am Biss, tritt die Kiste dort zurück, sonst flimmern zwei Farben aufeinander
        zur, hoch = 0.04 * ("l" not in am and any(links)), 0.04 * ("u" not in am and any(unten))
        h.box(c, farbe, (a * PUNKT - r, vorn + 0.03, MITTE + r - e * PUNKT + hoch), (d * PUNKT - r - zur, hinten, MITTE + r - b * PUNKT), name=f"dicke_{lage}" + (f"_{am}" if am else ""))


def pelle(h, c):
    aussen, innen = 5.05, 4.24
    halb = aussen * math.tan(math.radians(11.25))
    for i in range(4):
        w = i * 22.5
        p = h.pivot(c, (0, 0, MITTE), (0, w, 0), name="pelle")
        y0, y1 = Y_PELLE + i % 2 * 0.04, -4.62 - i % 2 * 0.04
        for dazu, name, low, high in ((0, "oben", (-halb, innen), (halb, aussen)), (90, "links", (innen, -halb), (aussen, halb)),
                                      (180, "unten", (-halb, -aussen), (halb, -innen)), (270, "rechts", (-aussen, -halb), (-innen, halb))):
            # nur so lang, wie dort nichts abgebissen ist
            laengs = 0 if dazu in (0, 180) else 1
            bogen, vor = math.radians(w), {0: (0, 4.6), 90: (4.6, 0), 180: (0, -4.6), 270: (-4.6, 0)}[dazu]
            frei = []
            for k in range(41):
                t = -halb + k / 40 * 2 * halb
                x, z = (t, vor[1]) if laengs == 0 else (vor[0], t)
                if not biss(x * math.cos(bogen) + z * math.sin(bogen), z * math.cos(bogen) - x * math.sin(bogen), 0.08):
                    frei.append(t)
            if not frei or frei[-1] - frei[0] < 0.3:
                continue
            low, high = list(low), list(high)
            low[laengs], high[laengs] = frei[0], frei[-1]
            h.box(c, PELLE, (low[0], y0, low[1]), (high[0], y1, high[1]), p, name="pelle_seite" if w == 0 and laengs else f"pelle_{name}" + ("_h" if min((dazu + w) % 360, -(dazu + w) % 360) < 40 else ""))


def luecke(h, c):
    """Dunkle Rückplatte im Biss, im selben Raster wie BISS (12 × 12): Man sieht in ein Loch statt auf die Wange."""
    x0, z1 = PUNKT, MITTE - PUNKT
    h.box(c, DUNKEL, (x0, -4.72, z1 - 12 * PUNKT), (x0 + 12 * PUNKT, -4.6, z1), name="luecke")


AUGE = (1.85, 0.7, 23)             # Mitte zur Seite, Mitte nach oben, Schräge in Grad


def hinter_auge(x, z):
    """Liegt dieser Bildpunkt des Fleischs ganz unter einem Augenkasten?"""
    a, w = abs(x) - AUGE[0], math.radians(AUGE[2])
    b = z - AUGE[1]
    return abs(a * math.cos(w) + b * math.sin(w)) < 1.38 and abs(b * math.cos(w) - a * math.sin(w)) < 0.45


def augen(h, c):
    for s, tag in ((1, "l"), (-1, "r")):
        p = h.pivot(c, (s * AUGE[0], Y_INNEN - s * 0.02, MITTE + AUGE[1]), (0, -AUGE[2] * s, 0), name="auge")
        h.box(c, DUNKEL, (-1.68, -0.1, -0.8), (1.68, 0.45, 0.76), p, name=f"auge_{tag}")
        q = h.pivot(c, (0, 0, 0.78), (14, -3 * s, 0), p, name="braue")
        h.box(c, KERN, (-1.9, -0.32, -0.2), (1.9, 0.3, 0.52), q, name=f"braue_{tag}")


def riemen(h, c):
    for z0, z1, weit in ((5.8, 4.95, 4.95), (3.3, 3.7, 5.12)):
        # ein Würfel rund um den Kopf: innen steckt er im Kopf, außen läuft er eng um die Haare
        p = h.pivot(c, (0, -4.7, z0), (math.degrees(math.atan2(z1 - z0, 9.3)), 0, 0), name="riemen")
        h.box(c, LEDER, (-4.86, 0.2, -0.5), (4.86, 9.54, 0.5), p, name="riemen")
        for s in (1, -1):    # Schlaufe um die Pelle
            h.box(c, LEDER, (min(s * 3.95, s * weit), Y_PELLE - 0.14, z0 - 0.4), (max(s * 3.95, s * weit), -4.45, z0 + 0.4), name="schlaufe")
    # zwei lose Enden unter dem Verschluss
    for s, lang in ((1, 2.4), (-1, 3.0)):
        p = h.pivot(c, (s * 0.5, 4.68 + s * 0.05, 3.1), (0, s * -13, 0), name="ende")
        h.box(c, LEDER, (-0.5, -0.06, -lang), (0.5, 0.06, 0.3), p, name="ende")
    # Verschluss am Hinterkopf: eine kleine Salamischeibe
    z, y = 4.22, 5.3
    h.box(c, PELLE, (-1.65, y - 0.06, z - 1.65), (1.65, y, z + 1.65), name="knopf")
    for b, d in ((1.65, 0.75), (1.35, 1.35), (0.75, 1.65)):
        h.box(c, PELLE, (-b, 4.6, z - d), (b, y - 0.03, z + d), name="knopf_dicke")


def build(h):
    c = h.hat("salami_mask", {"en_us": "Salami Mask", "de_de": "Salami-Maske"}, anchor="head", slot="face", glow=True, reward="salami_salami_mask")
    pelle(h, c)
    scheibe(h, c, "aussen", FLEISCH, Y_AUSSEN, -4.74)
    scheibe(h, c, "innen", KERN, Y_INNEN, Y_AUSSEN + 0.1)
    luecke(h, c)
    augen(h, c)
    riemen(h, c)
