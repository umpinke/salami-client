"""Daneben!: Zielscheibe auf dem Rücken, sieben Pfeile stecken überall – nur nicht in der Mitte. Die streckt die Zunge heraus."""
import math

HOLZ, SCHAFT, LEDER, STROH, KERN = "#3a2220", "#8a5436", "#6b3d2a", "#d8323c", "#7c1c30"
Z = -6.9          # Mitte der Scheibe
R, INNEN = 6.5, 5.3
#        Ort (Winkel ab oben Richtung links, Abstand), Richtung (Winkel, Neigung nach außen), Länge, Federn, zittert, Drehung um sich
PFEILE = (
    (146, 4.7, 128, 46, 6.6, "violett", (5, 0, 4), 80),
    (196, 6.0, 184, 57, 6.0, "pink", (4, 0, 4), 30),
)
FARBE = {"tuerkis": "#4fe6d8", "orange": "#ff6a34", "violett": "#a566e8", "pink": "#ff4f9a", "creme": "#ffe6c8", "gelb": "#ffa448", "rot": "#e8404a"}


def achsen(winkel, neigung, roll):
    """x-, y- und z-Achse eines Pfeils: z zeigt nach hinten und um ``neigung`` nach außen, ``roll`` dreht ihn um sich selbst."""
    a, n, r = (math.radians(w) for w in (winkel, neigung, roll))
    z = (math.sin(n) * math.sin(a), math.cos(n), math.sin(n) * math.cos(a))
    u = (math.cos(n) * math.sin(a), -math.sin(n), math.cos(n) * math.cos(a))
    v = (z[1] * u[2] - z[2] * u[1], z[2] * u[0] - z[0] * u[2], z[0] * u[1] - z[1] * u[0])
    return tuple(p * math.cos(r) + q * math.sin(r) for p, q in zip(u, v)), tuple(q * math.cos(r) - p * math.sin(r) for p, q in zip(u, v)), z


def richtung(winkel, neigung, roll=45):
    x, y, z = achsen(winkel, neigung, roll)
    return tuple(math.degrees(w) for w in (math.atan2(y[2], z[2]), -math.asin(x[2]), math.atan2(x[1], x[0])))


def federn(h, c, p, oben, farbe, q=(0, 0)):
    x, y = q[:2]
    h.box(c, FARBE[farbe], (x - 1.4, y - 0.03, oben - 3.3), (x + 1.4, y + 0.03, oben), p, name=f"feder_{farbe}_a")
    h.box(c, FARBE[farbe], (x - 0.03, y - 1.4, oben - 3.3), (x + 0.03, y + 1.4, oben), p, name=f"feder_{farbe}_b")


def lokal(von, achse, punkt):
    """``punkt`` in den Koordinaten eines Pfeils, der in ``von`` steckt."""
    return tuple(sum(k * (p - v) for k, p, v in zip(a, punkt, von)) for a in achse)


def pfeil(h, c, ort, dreh, lang, farbe, swing=None):
    p = h.pivot(c, ort, dreh, name=f"pfeil_{farbe}")
    if swing:
        p["swing"] = list(swing)
    h.box(c, SCHAFT, (-0.25, -0.25, -0.5), (0.25, 0.25, lang), p, name="schaft")
    federn(h, c, p, lang - 0.3, farbe)
    return p


def ort(winkel, abstand, y):
    a = math.radians(winkel)
    return (math.sin(a) * abstand, y, Z + math.cos(a) * abstand)


def build(h):
    c = h.hat("missed_target", {"en_us": "Missed Me!", "de_de": "Daneben!"}, anchor="belt", slot="back", reward="shop_missed_target")
    # Stroh in Stufen, zur Mitte hin dicker
    h.box(c, STROH, (-5.75, 3.4, Z - 5.75), (5.75, 4.25, Z + 5.75), name="stroh")
    h.box(c, STROH, (-3.75, 4.2, Z - 3.75), (3.75, 4.6, Z + 3.75), name="stufe")
    h.box(c, "#ff6cae", (-1.9, 4.55, Z - 1.9), (1.9, 5.15, Z + 1.9), name="mitte")
    # Körper der Scheiben: füllt genau die ausgeschnittenen Bildpunkte, damit die Stufen massiv sind
    for punkt, stufen, y0, y1 in (
        (0.5, ((7.5, 2.5), (6.5, 4.5), (5.5, 5.5), (4.5, 6.5), (2.5, 7.5)), 4.1, 4.55),
        (3.8 / 12, ((6, 2), (5, 4), (4, 5), (2, 6)), 4.5, 5.1),
        (1, ((5.8, 2.4), (4.2, 4.2), (2.4, 5.8)), 3.45, 3.7),
    ):
        for b, t in stufen:
            h.box(c, KERN, (-b * punkt, y0, Z - t * punkt), (b * punkt, y1, Z + t * punkt), name="kern")
    # Achteckiger Rahmen
    t = R * math.tan(math.radians(22.5))
    for k in range(4):
        p = h.pivot(c, (0, 0, Z), (0, 45 * k, 0), name="rahmen")
        a, b = 3.2 + 0.05 * (k % 2) + 0.02 * (k // 2), 4.8 - 0.09 * (k % 2) - 0.03 * (k // 2)
        for s in (-1, 1):
            lo, hi = sorted((s * INNEN, s * R))
            h.box(c, HOLZ, (-t, a, lo), (t, b, hi), p, name="holz")
    # Pfeile
    for w, r, az, neigung, lang, farbe, swing, roll in PFEILE:
        pfeil(h, c, ort(w, r, 4.75 if r > 5.5 else 4.3), richtung(az, neigung, roll), lang, farbe, swing)
    # zwei stecken gleich schräg: einer im Rahmen, einer im roten Ring (ein Drehpunkt, spart Teile)
    dreh = (76, 56, 38)
    p = pfeil(h, c, ort(99, 6.0, 4.75), richtung(*dreh), 6.4, "orange")
    q = lokal(ort(99, 6.0, 4.75), achsen(*dreh), ort(38, 5.0, 4.3))
    h.box(c, SCHAFT, (q[0] - 0.25, q[1] - 0.25, q[2] - 0.5), (q[0] + 0.25, q[1] + 0.25, q[2] + 6.8), p, name="schaft")
    federn(h, c, p, q[2] + 6.5, "tuerkis", q)
    # der Meisterschuss: spaltet einen anderen Pfeil der Länge nach
    p = h.pivot(c, ort(248, 4.8, 4.3), richtung(262, 42, 90), name="spalter")
    p["swing"] = [3, 0, 4]
    h.box(c, SCHAFT, (-0.27, -0.27, -0.5), (0.27, 0.27, 2.5), p, name="schaft")
    h.box(c, FARBE["creme"], (-3.0, -0.08, 2.0), (3.0, 0.08, 8.6), p, name="gespalten")     # samt Federn des Meisterschusses
    h.box(c, SCHAFT, (-0.2, -0.23, 2.3), (0.2, 0.23, 8.9), p, name="schaft")
    h.box(c, FARBE["gelb"], (-0.03, -1.4, 5.52), (0.03, 1.4, 8.6), p, name="feder_gelb_b")
    # Riemen mit Schnallen; im rechten steckt auch einer
    for s in (-1, 1):
        a, b = sorted((s * 1.8, s * 3.3))
        h.box(c, LEDER, (a, -2.62, -10.5), (b, -2.28, 0.1), name="gurt")
        h.box(c, LEDER, (a, -2.8, -8.7), (b, -2.6, -7.2), name="gurt_schnalle")
        h.box(c, LEDER, (a, -2.66, 0.04), (b, 2.72, 0.38), name="gurt_oben")
        h.box(c, LEDER, (a, 2.28, -2.2), (b, 3.42, 0.1), name="gurt_hinten")
        a, b = sorted((s * 3.95, s * 4.27))
        h.box(c, LEDER, (a, -2.52, -10.4), (b, 3.6, -9.1), name="gurt_seite")
    h.box(c, LEDER, (-4.2, -2.56, -10.4), (4.2, -2.3, -9.1), name="gurt_bauch")
    h.box(c, LEDER, (-1.85, -2.58, -4.8), (1.85, -2.3, -3.8), name="gurt_quer")
    h.box(c, LEDER, (-1.45, -2.95, -5.75), (1.45, -2.5, -2.85), name="gurt_schild")
    h.box(c, "#ff6cae", (-1.05, -3.02, -5.35), (1.05, -2.9, -3.25), name="gesicht")
    pfeil(h, c, (-2.6, 2.6, -0.85), richtung(292, 38, 30), 6.8, "rot", (3, 0, 4))
