"""Skateboard schräg auf dem Rücken: Unterseite mit Bild und Rollen nach außen, gehalten von einem Gurt quer über die Brust."""
import math

DECK, WOOD, GRIP = "#d8506a", "#d9a873", "#1d1e24"
METAL, WHEEL, STRAP, BUCKLE = "#aab1bd", "#f4ead8", "#2b2e37", "#9aa1ad"
TILT = 33  # Neigung: oben zur linken Schulter
MITTE = (0.25, 0.0, -7.55)
HALB = 4.9  # halbe Länge des geraden Bretts
OBEN, UNTEN = (3.0, 0.3), (-4.0, -9.0)  # Gurt: x, z an Schulter und Hüfte
W = 0.72
SUN, SONNE = "#fff0b8", 0.65


def build(h):
    c = h.hat("skateboard", {"en_us": "Skateboard", "de_de": "Skateboard"}, anchor="belt", slot="back")

    def box(name, color, low, high, parent=None):
        h.box(c, color, low, high, parent=parent, name=name)

    board = h.pivot(c, MITTE, (0, TILT, 0), name="brett")
    # drei Schichten: Griffbelag (zum Rücken), Holz, bedruckte Unterseite
    box("griff", GRIP, (-1.92, 2.98, -HALB), (1.92, 3.08, HALB), board)
    box("holz", WOOD, (-1.95, 3.07, -HALB), (1.95, 3.32, HALB), board)
    box("bild", DECK, (-1.95, 3.31, -HALB), (1.95, 3.45, HALB), board)
    for s, tag in ((1, "oben"), (-1, "unten")):
        # Nase und Heck biegen sich zum Rücken: ein halbes Achteck, die Schrägen sind eigene Würfel
        end = h.pivot(c, (0, 3.2, s * (HALB - 0.06)), (s * 17, 0, 0), board, name="ende_" + tag)
        r = 1.94
        w = r * math.tan(math.radians(22.5))
        for half, length in ((r, w), (w, r)):
            e = 0.01 if half == w else 0
            a, b = sorted((0, s * length))
            box("holz_ende", WOOD, (-half, -0.2 + e, a), (half, 0.12, b), end)
            box("bild_" + tag, DECK, (-half, 0.11, a), (half, 0.25 - e, b), end)
        for x in (-1, 1):
            corner = h.pivot(c, (0, 0, 0), (0, x * s * 45, 0), end, name="ecke")
            a, b = sorted((s * w, s * r))
            box("bild_" + tag, DECK, (-w, -0.18, a), (w, 0.23, b), corner)
        # Achse
        z = s * 3.55
        box("platte", METAL, (-0.75, 3.44, z - 0.95), (0.75, 3.68, z + 0.95), board)
        box("lenker", STRAP, (-0.4, 3.65, z - 0.4), (0.4, 4.0, z + 0.4), board)
        box("achse", METAL, (-1.15, 3.9, z - 0.32), (1.15, 4.45, z + 0.32), board)
        box("achse_duenn", METAL, (-2.32, 4.1, z - 0.1), (2.32, 4.3, z + 0.1), board)
        turned = h.pivot(c, (0, 4.2, z), (45, 0, 0), board, name="rolle_schraeg")
        r = 0.74
        w = r * math.tan(math.radians(22.5))
        for x in (-1, 1):
            a, b = sorted((x * 1.25, x * 2.18))
            for y0, y1 in ((r, w), (w, r)):
                e = 0.012 if y0 == w else 0
                box("rolle", WHEEL, (a + e, 4.2 - y0, z - y1), (b - e, 4.2 + y0, z + y1), board)
                box("rolle", WHEEL, (a + 0.03 + e, -y0, -y1), (b - 0.03 - e, y0, y1), turned)
            a, b = sorted((x * 1.3, x * 2.23))
            box("nabe", METAL, (a, 4.2 - 0.3, z - 0.3), (b, 4.2 + 0.3, z + 0.3), board)

    # Gurt über Schulter und Brust, zwei Schlaufen ums Brett
    dx, dz = OBEN[0] - UNTEN[0], OBEN[1] - UNTEN[1]
    winkel, halb = math.degrees(math.atan2(dx, dz)), math.hypot(dx, dz) / 2
    mitte = ((OBEN[0] + UNTEN[0]) / 2, 0, (OBEN[1] + UNTEN[1]) / 2)
    vorn = h.pivot(c, mitte, (0, winkel, 0), name="vorn")
    box("gurt", STRAP, (-W, -2.62, -halb + 1.0), (W, -2.32, halb), vorn)
    box("gurt_hinten", STRAP, (-W, 2.3, -halb + 1.0), (W, 2.6, halb), vorn)
    box("schnalle", BUCKLE, (-W - 0.2, -2.82, 1.6), (W + 0.2, -2.3, 2.9), vorn)
    box("polster", STRAP, (-W - 0.16, -2.76, -2.2), (W + 0.16, -2.3, 1.1), vorn)
    box("gurt_quer", STRAP, (2.2, -2.55, 0.04), (3.7, 2.55, 0.28))
    box("gurt_huefte", STRAP, (-4.36, -2.64, -9.25), (-2.9, 2.64, -7.8))
    # Schlaufen unter den Achsen, damit das Bild frei bleibt
    for z in (-3.55, 3.55):
        box("schlaufe", STRAP, (-2.06, 2.5, z - 0.45), (2.06, 3.52, z + 0.45), board)
    # Sonne: Achteck über dem Horizont
    sun = h.pivot(c, (0, 0, SONNE), (0, 45, 0), board, name="sonne")
    r = 1.3
    w = r * math.tan(math.radians(22.5))
    for parent, e in ((board, 0), (sun, 0.006)):
        z = SONNE if parent is board else 0
        box("sonne", SUN, (-r, 3.3, z - w), (r, 3.49 - e, z + w), parent)
        box("sonne", SUN, (-w, 3.3, z - r), (w, 3.487 - e, z + r), parent)
