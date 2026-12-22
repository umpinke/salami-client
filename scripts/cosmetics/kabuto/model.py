"""
Kabuto – Samurai-Helm. Figur schaut nach −y, +x = linke Seite des Spielers.
Schale (schale_*) aus Stufen, Goldrippen, Stirnschirm, Nackenschutz aus fünf schrägen Feldern
(rechts, Ecke, hinten, Ecke, links) mit je drei Lamellen, Seitenflügel, goldenes Geweih, Kinnkordel.
"""

import math

LACK = "#33364a"  # Schale: blauschwarzer Lack
ROT = "#94222c"  # Lamellen, Flügel
GOLD = "#d9a634"
KORDEL = "#d0492f"


def schale(h, hat):
    # unterste Stufe: Kern plus zwei flachere Kreuzkästen = abgerundeter Grundriss
    h.box(hat, LACK, (-4.65, -4.65, 5.7), (4.65, 4.65, 8.08), name="schale_kern")
    h.box(hat, LACK, (-5.05, -3.5, 5.75), (5.05, 3.5, 7.9), name="schale_x")
    h.box(hat, LACK, (-3.5, -5.05, 5.8), (3.5, 5.05, 7.85), name="schale_y")
    h.box(hat, LACK, (-3.9, -3.9, 7.8), (3.9, 3.9, 9.2), name="schale_kern")
    h.box(hat, LACK, (-4.35, -2.8, 7.7), (4.35, 2.8, 9.1), name="schale_x")
    h.box(hat, LACK, (-2.8, -4.35, 7.6), (2.8, 4.35, 9.05), name="schale_y")
    h.box(hat, LACK, (-3.1, -3.1, 9.0), (3.1, 3.1, 10.1), name="schale_oben")
    h.box(hat, LACK, (-2.0, -2.0, 10.0), (2.0, 2.0, 10.7), name="schale_kuppe")
    # goldener Reif am unteren Rand
    h.box(hat, GOLD, (-5.25, -3.75, 5.45), (5.25, 3.75, 6.15), name="reif")
    h.box(hat, GOLD, (-3.75, -5.25, 5.4), (3.75, 5.25, 6.1), name="reif")
    # Rippen über die Stufen
    for r, b, z0, z1 in ((5.33, 0.42, 6.0, 8.17), (4.55, 0.36, 7.9, 9.3), (3.3, 0.3, 9.1, 10.28)):
        h.box(hat, GOLD, (-r, -b, z0), (r, b, z1), name="rippe")
        h.box(hat, GOLD, (-b - 0.05, -r - 0.05, z0 + 0.05), (b + 0.05, r + 0.05, z1 - 0.05), name="rippe")
    # Tehen
    h.box(hat, GOLD, (-1.2, -1.2, 10.6), (1.2, 1.2, 11.05), name="knauf")
    h.box(hat, GOLD, (-0.75, -0.75, 11.0), (0.75, 0.75, 11.6), name="knauf")
    h.box(hat, GOLD, (-0.4, -0.4, 11.5), (0.4, 0.4, 12.1), name="knauf")


def schirm(h, hat):
    p = h.pivot(hat, (0, -4.7, 6.35), (17, 0, 0), name="p_schirm")
    h.box(hat, LACK, (-4.4, -1.5, -0.4), (4.4, 0.3, 0.0), p, "schirm")
    h.box(hat, LACK, (-3.4, -2.3, -0.34), (3.4, 0.2, 0.06), p, "schirm")
    h.box(hat, GOLD, (-3.5, -2.6, -0.46), (3.5, -2.2, 0.14), p, "schirm_kante")


def nacken(h, hat):
    hoch, stufe = 1.95, 0.42
    # je Feld: Drehung um z, Abstand der Innenfläche, Lamellen (von, bis) entlang der lokalen x-Achse
    links = [(-4.1, 3.0), (-4.5, 2.6), (-4.95, 1.9)]  # unten kürzer, sonst sticht die Ecke durch den Flügel
    felder = [
        ("links", -90, 4.75, links),
        ("rechts", 90, 4.75, [(-b, -a) for a, b in links]),
        ("hinten", 0, 4.75, [(-4.1, 4.1), (-4.5, 4.5), (-4.95, 4.95)]),
        ("ecke_l", -45, 6.3, [(-0.85, 0.85), (-1.2, 1.2), (-1.65, 1.65)]),
        ("ecke_r", 45, 6.3, [(-0.85, 0.85), (-1.2, 1.2), (-1.65, 1.65)]),
    ]
    for name, turn, weit, lamellen in felder:
        a = math.radians(turn)
        ecke = 0.07 if name.startswith("ecke") else 0.0
        p = h.pivot(hat, (-math.sin(a) * weit, math.cos(a) * weit, 5.9 - ecke), (17, 0, turn), name="p_" + name)
        for i, (x0, x1) in enumerate(lamellen):
            h.box(hat, ROT, (x0, i * stufe, -hoch * (i + 1)), (x1, i * stufe + 0.5, -hoch * i + (0.3 if i else 0)), p, f"lamelle_{i + 1}")


def fluegel(h, hat):
    for s in (1, -1):
        p = h.pivot(hat, (5.0 * s, -3.1, 5.7), (0, -8 * s, 28 * s), name="p_fluegel")

        def kasten(color, x0, y0, z0, x1, y1, z1, name):
            h.box(hat, color, (min(x0 * s, x1 * s), y0, z0), (max(x0 * s, x1 * s), y1, z1), p, name)

        kasten(GOLD, 0.0, -0.1, -3.3, 3.0, 0.2, 0.5, "fluegel_rand")
        kasten(ROT, -0.07, -0.3, -3.0, 2.7, 0.35, 0.2, "fluegel")
        kasten(GOLD, 0.85, -0.45, -1.84, 1.78, -0.2, -0.96, "fluegel_wappen")  # genau 3 × 3 Bildpunkte der Flügeltextur


def geweih(h, hat):
    p = h.pivot(hat, (0, -5.6, 7.0), (-5, 0, 0), name="p_geweih")
    h.box(hat, GOLD, (-1.65, -0.45, -0.75), (1.65, 0.5, 1.35), p, "horn_scheibe")
    h.box(hat, GOLD, (-1.1, -0.53, -1.2), (1.1, 0.42, 1.85), p, "scheibe")
    for s in (1, -1):
        x, z = 0.9, 0.0
        # Winkel zur Senkrechten, Länge, Breite, halbe Dicke – nach außen immer dünner, damit sich nichts überdeckt
        for i, (winkel, lang, breit, dick) in enumerate(((66, 2.4, 1.5, 0.34), (44, 2.4, 1.45, 0.28), (22, 2.6, 1.25, 0.22))):
            q = h.pivot(hat, (x * s, 0, z), (0, winkel * s, 0), p, "p_horn")
            h.box(hat, GOLD, (-breit / 2, -dick, -0.25), (breit / 2, dick, lang), q, f"horn_{i + 1}")
            a = math.radians(winkel)
            x, z = x + math.sin(a) * lang, z + math.cos(a) * lang
        # senkrechte Spitze, innen abgestuft
        h.box(hat, GOLD, (x * s - 0.5, -0.16, z - 0.3), (x * s + 0.5, 0.16, z + 1.5), p, "horn_4")
        h.box(hat, GOLD, (min((x - 0.1) * s, (x + 0.44) * s), -0.1, z + 1.4), (max((x - 0.1) * s, (x + 0.44) * s), 0.1, z + 2.5), p, "horn_spitze")


def kordel(h, hat):
    for s in (1, -1):
        def kasten(x0, y0, z0, x1, y1, z1, name="kordel"):
            h.box(hat, KORDEL, (min(x0 * s, x1 * s), y0, z0), (max(x0 * s, x1 * s), y1, z1), name=name)

        # an der Wange herunter, waagerecht unter dem Kinn durch
        kasten(4.05, -3.45, -0.56, 4.66, -2.95, 5.6)
        kasten(0.12, -3.72, -1.9 if s > 0 else -1.6, 0.52, -3.4, -0.5, "quaste")
    h.box(hat, KORDEL, (-4.6, -3.4, -0.62), (4.6, -3.0, -0.06), name="kordel")
    h.box(hat, KORDEL, (-0.65, -3.82, -0.8), (0.65, -3.05, -0.12), name="knoten")


def build(h):
    hat = h.hat("kabuto", {"en_us": "Samurai helmet", "de_de": "Samurai-Helm"}, anchor="head")
    schale(h, hat)
    schirm(h, hat)
    nacken(h, hat)
    fluegel(h, hat)
    geweih(h, hat)
    kordel(h, hat)
