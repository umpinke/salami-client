"""Dackel-Schal: ein endlos langer Dackel um den Hals. Vorn links Brust, Pfoten und Kopf mit halber Salami im Maul,
vorn rechts der Po, dessen Schwanz über die Schulter ragt; im Nacken klemmt zwischen zwei Fellwülsten ein gebunkertes
Salamistück. Ohren, Salami und Schwanz schwingen."""
import math

FELL, SATTEL, PFOTE, OHR = "#8a3f1e", "#5a2416", "#e39d5c", "#a24e24"
WURST, ROT, NASE, SCHNUR = "#8f1a34", "#b3243a", "#1f0e10", "#f0cfae"


# ---- kleine Drehmatrizen (Spalten = eigene Achsen in Weltrichtung)
def mal(a, b):
    return [[sum(a[i][k] * b[k][j] for k in range(3)) for j in range(3)] for i in range(3)]


def dreh(x=0, y=0, z=0):
    (cx, sx), (cy, sy), (cz, sz) = ((math.cos(math.radians(g)), math.sin(math.radians(g))) for g in (x, y, z))
    return mal([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]], mal([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]], [[1, 0, 0], [0, cx, -sx], [0, sx, cx]]))


def winkel(m):
    if abs(m[2][0]) > 0.99999:  # senkrecht nach oben oder unten: Drehung um z frei, auf 0 setzen
        return (math.degrees(math.atan2(-m[1][2], m[1][1])), math.copysign(90, -m[2][0]), 0.0)
    return tuple(math.degrees(w) for w in (math.atan2(m[2][1], m[2][2]), math.asin(max(-1, min(1, -m[2][0]))), math.atan2(m[1][0], m[0][0])))


def ort(m, p, o):
    return tuple(o[i] + sum(m[i][k] * p[k] for k in range(3)) for i in range(3))


def rahmen(t, n):
    """Eigenes x entlang t, eigenes z möglichst nah an n."""
    lt = math.sqrt(sum(v * v for v in t))
    t = [v / lt for v in t]
    d = sum(a * b for a, b in zip(t, n))
    n = [b - d * a for a, b in zip(t, n)]
    ln = math.sqrt(sum(v * v for v in n))
    n = [v / ln for v in n]
    q = [n[1] * t[2] - n[2] * t[1], n[2] * t[0] - n[0] * t[2], n[0] * t[1] - n[1] * t[0]]
    return [[t[i], q[i], n[i]] for i in range(3)]


KOPF = (2.05, -6.1, -5.15)
KOPF_M = dreh(-11, 5, -14)


def BRUST(s):
    """Wohin der Rücken zeigt, wo der Hund von der Schulter auf die Brust gleitet."""
    return (s * 0.32, -0.85, 0.75)


def build(h):
    c = h.hat("dachshund_scarf", {"en_us": "Dachshund Scarf", "de_de": "Dackel-Schal"}, anchor="belt", slot="neck", reward="salami_dachshund_scarf")

    def box(name, color, low, high, parent=None):
        h.box(c, color, low, high, parent=parent, name=name)

    def stueck(name, a, b, n, w, r, vor, nach, flach=False):
        """Ein Stück Hund vom Punkt a zum Punkt b (immer vom Po zum Kopf: außen ist dann überall die eigene Rückseite),
        n = wohin sein Rücken zeigt; um ``vor`` und ``nach`` verlängert, damit die Knicke außen schließen."""
        t = [q - p for p, q in zip(a, b)]
        lang = math.sqrt(sum(v * v for v in t))
        p = h.pivot(c, a, winkel(rahmen(t, n)), name=name)
        box(name, FELL, (-vor, -w, -r), (lang + nach, w, r * (0.86 if flach else 0.72)), p)
        if not flach:
            box(name, FELL, (-vor + 0.03, -w * 0.76, r * (0.5 if name == "haengt" else 0.68)), (lang + nach - 0.03, w * 0.76, r), p)
        return p, lang

    # ---- Körper als Linienzug: ein Stück im Nacken, dann je Seite Ecke, Schulter, vordere Ecke, über die Brust, hängend
    oben = (0, 0, 1)
    nacken, lang = stueck("nacken", (-3.4, 4.78, -0.2), (3.4, 4.78, -0.2), oben, 1.42, 1.34, 0.5, 0.5, True)
    for m, dick, seite, hoch in ((lang / 2 - 1.45, 1.5, 0.5, 0.24), (lang / 2 + 1.4, 1.35, 0.6, 0.3)):  # zwei Fellwülste klemmen das Salamistück ein
        box("wulst", "#74311a", (m - dick / 2, -0.2, -1.42), (m + dick / 2, 1.42 + seite, 1.34 + hoch), nacken)
        box("wulst", "#74311a", (m - dick * 0.32, -0.15, -1.66), (m + dick * 0.32, 1.72 + seite, 1.54 + hoch), nacken)
    for s in (1, -1):
        punkte = [(s * 3.4, 4.75, -0.12), (s * 5.6, 2.55, 0.0), (s * 5.6, -1.2, 0.02), (s * 4.4, -3.0, -0.35), (s * 3.15, -4.0, -2.2)]
        plan = [("ring", oben, 1.38, 1.24, 0.5, 0.5), ("ring", oben, 1.4, 1.33, 0.5, 0.3), ("ring", (s * 0.22, -0.35, 1), 1.38, 1.28, 0.36, 0.3),
                ("haengt", BRUST(s), 1.4, 1.33, 0.3, 0.45)]
        for i, (name, n, w, r, vor, nach) in enumerate(plan):
            w, r = w + 0.012 * s, r + 0.02 * s
            a, b = punkte[i], punkte[i + 1]
            if s < 0:
                a, b, vor, nach = b, a, nach, vor
            stueck(name, a, b, n, w, r, vor, nach, i == 0)

    # ---- Halsband zwischen Brust und Kopf, an seiner Innenkante hängt an einem Ring die Salamischeibe als Hundemarke
    m = rahmen((-1.25, -1.0, -1.85), BRUST(1))
    mitte = (3.35, -3.83, -1.88)
    hals = h.pivot(c, mitte, winkel(m), name="hals")
    box("halsband", ROT, (-0.4, -1.6, -1.2), (0.4, 1.5, 1.15), hals)
    box("halsband", ROT, (-0.37, -1.24, 0.9), (0.37, 1.24, 1.6), hals)
    box("halsband", ROT, (-0.12, -1.75, 0.95), (0.75, -1.4, 1.35), hals)  # Öse
    marke = h.pivot(c, ort(m, (0.7, -1.6, 1.25), mitte), (-2, 6, -12), name="marke")
    box("marke", "#6e1230", (-0.95, -0.33, -1.72), (0.95, -0.27, 0.18), marke)
    box("marke", "#6e1230", (-0.67, -0.29, -1.44), (0.67, 0.03, -0.1), marke)

    # ---- Beine
    beine = h.pivot(c, (0, -3.6, -5.4), (-7, 0, 0), name="beine")
    for x, z in ((0.95, -0.45), (3.15, -0.3), (-3.55, 1.2), (-1.95, 1.4)):
        box("backe", FELL, (x - 0.56, -0.6, z - 2.7), (x + 0.56, 0.6, z + 0.5), beine)
        box("pfote", PFOTE, (x - 0.68, -1.05, z - 3.5), (x + 0.68, 0.68, z - 2.4), beine)
    box("backe", FELL, (1.1, -1.7, -1.4), (3.8, 0.85, 3.2), beine)  # Brust hinter dem Kopf
    box("backe", FELL, (-4.08, -1.85, -0.3), (-1.45, 0.88, 3.5), beine)  # Hüfte
    for x, z in ((-3.51, 0.97), (-1.95, 1.03)):  # zwei runde Backen
        box("backe", FELL, (x - 0.78, -2.25, z - 1.45), (x + 0.78, 0.7, z + 0.95), beine)

    # ---- Kopf
    kopf = h.pivot(c, KOPF, winkel(KOPF_M), name="kopf")
    box("schaedel", FELL, (-1.9, -1.3, -1.45), (1.9, 1.6, 1.85), kopf)
    box("scheitel", FELL, (-1.5, -1.05, 1.6), (1.5, 1.4, 2.25), kopf)
    box("schnauze", PFOTE, (-1.05, -2.5, -1.41), (1.05, -1.1, -0.12), kopf)
    box("schnauze", PFOTE, (-0.82, -4.3, -1.37), (0.82, -2.4, -0.42), kopf)
    box("nase", NASE, (-0.42, -4.55, -0.72), (0.42, -3.9, -0.12), kopf)
    box("schnauze", PFOTE, (-0.66, -3.75, -2.5), (0.66, -0.9, -2.08), kopf)
    box("schnauze", PFOTE, (-0.72, -1.95, -2.4), (0.72, -0.8, -1.3), kopf)

    # ---- Schlappohren: an der Kopfseite, die Fläche halb nach vorn gedreht
    for s, name in ((1, "ohr_l"), (-1, "ohr_r")):
        o = h.pivot(c, ort(KOPF_M, (s * 1.75, 0.0 if s > 0 else -0.05, 1.75), KOPF), winkel(mal(KOPF_M, dreh(0, -s * (8 if s > 0 else 12), -17 if s > 0 else 42))), name=name)
        o["swing"] = [6, 0, 9]
        a, b = sorted((s * -0.05, s * 0.45))
        box(name, OHR, (a, -1.0, -3.4), (b, 1.0, -0.1), o)
        a, b = sorted((s * -0.0, s * 0.4))
        box(name, OHR, (a, -0.7, -3.85), (b, 0.7, 0.25), o)

    # ---- Halbe Salami quer im Maul
    s = h.pivot(c, ort(KOPF_M, (0.2, -3.05, -1.56), KOPF), winkel(mal(KOPF_M, dreh(0, -5, 4))), name="salami")
    s["swing"] = [10, 9, 7]
    for a, b in ((0.76, 0.46), (0.46, 0.76)):
        box("salami", WURST, (-2.5 - (b - a) * 0.15, -a, -b), (1.65 + (b - a) * 0.6, a, b), s)
    box("schnur", SCHNUR, (1.7, -0.22, -0.22), (2.2, 0.22, 0.22), s)
    box("schnur", SCHNUR, (2.05, -0.1, -1.6), (2.25, 0.1, 0.0), s)

    # ---- Schwanz: dick am Po heraus, dann in einem Bogen fröhlich neben der Schulter nach oben, Spitze dünn und hell
    punkte = [(-2.75, -4.9, -3.7), (-4.4, -6.2, -3.55), (-5.9, -6.9, -2.5), (-6.8, -7.1, -0.9), (-7.05, -7.0, 0.9), (-6.6, -6.7, 2.9)]
    rute = None
    for i, dick in enumerate((0.76, 0.66, 0.54, 0.41, 0.27)):
        a, b = punkte[i], punkte[i + 1]
        if i == 4:  # Spitze von oben nach unten gebaut: ihr Bild läuft dann zum Ende hin hell aus
            a, b = b, a
        t = [q - p for p, q in zip(a, b)]
        lang = math.sqrt(sum(v * v for v in t))
        r = rahmen(t, (0, 1, 0.0))
        r = [[z[1], z[2], z[0]] for z in r]  # eigenes z entlang des Schwanzes, eigenes y nach hinten, eigenes x zur Innenseite des Bogens
        if rute is None:
            rute, fest = h.pivot(c, a, winkel(r), name="rute"), r
            rute["swing"] = [5, 0, 26]
            teil = rute
        else:
            weg = [p - q for p, q in zip(a, punkte[0])]
            rel = [[sum(fest[k][m] * r[k][n] for k in range(3)) for n in range(3)] for m in range(3)]
            teil = h.pivot(c, [sum(fest[k][m] * weg[k] for k in range(3)) for m in range(3)], winkel(rel), rute, name=f"rute_{i + 1}")
        box("spitze" if i == 4 else "schwanz", "#f3bd80" if i == 4 else SATTEL, (-dick, -dick, -0.05 if i == 4 else -0.25), (dick, dick, lang + 0.22), teil)

    # ---- Gebunkertes Salamistück, schräg in die Nackenfalte gestopft
    n = h.pivot(c, (0.0, 5.55, 0.3), (34, 12, 6), name="versteck")
    for a, b in ((1.15, 0.68), (0.68, 1.15)):
        box("vorrat", WURST, (-a, -0.9, -b * 0.95), (a, 1.3 + (b - a) * 0.1, b * 0.9), n)
