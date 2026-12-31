"""Klingen der Besiegten: acht verschiedene erbeutete Schwerter schweben als Strahlenkranz um einen kleinen Kern.
Je Seite zwei Paare, die getrennt schwingen; Griffe zur Mitte, Spitzen nach außen, eine Klinge ist zerbrochen.
"""
METALL, HEFT = "#4a3348", "#573b52"
SCHNEIDE = ("#ff8a3c", "#ff3d7f", "#a24dff", "#3fe6d8")
STEIN = ("stein_o", "stein_p", "stein_v", "stein_t")
MITTE = (1.2, 5.1, -4.0)
SWEEP = 15
WINKEL = (39, 70, 102, 134)  # 0 = hoch, 90 = außen
AB = ((0, 1.4), (0.5, 0.5), (0.5, -0.6), (0, -1.9))  # jedes Paar etwas aus der Mitte gerückt: Luft zwischen den Griffen
T = 0.22  # halbe Dicke der Klingen

# Bild und Klinge: (Name, Griffanfang, Griffende, halbe Griffbreite, Bildpunkte breit, hoch, Versatz quer, Bauart)
# Bauart 2 = beide Seiten gleich, 1 = gespiegeltes Bild hinten, 0 = zwei Lagen (der Umriss stimmt so von beiden Seiten)
SCHWERTER = {
    (0, 1): ("flamme", 4.4, 7.4, 0.5, 12, 30, 0, 1),
    (0, -1): ("breit", 4.4, 7.4, 0.5, 11, 28, 0, 2),
    (1, 1): ("saebel", 4.4, 7.2, 0.5, 10, 24, -0.75, 0),
    (1, -1): ("bruch", 4.4, 7.2, 0.5, 7, 26, 0, 0),
    (2, 1): ("rune", 4.2, 6.8, 0.5, 7, 23, 0, 2),
    (2, -1): ("zahn", 4.2, 6.8, 0.5, 8, 22, -0.25, 0),
    (3, 1): ("ritter", 4.0, 6.2, 0.5, 8, 20, 0, 2),
    (3, -1): ("rapier", 4.0, 6.2, 0.5, 3, 21, 0, 2),
}
# Kern zwischen den bemalten Seiten, in Bildpunkten (links, rechts, oben, unten; Zeile 0 = Spitze): macht die Klinge massiv
KERN = {
    "flamme": [(4, 8, 7, 29)],
    "breit": [(1, 10, 8, 27), (3, 8, 4, 8)],
    "saebel": [(4.5, 7, 7, 23)],
    "bruch": [(1, 6, 3, 8), (0, 7, 18, 25)],
    "rune": [(0, 7, 4, 22)],
    "zahn": [(3.5, 8, 6, 21)],
    "ritter": [(0, 8, 5, 19)],
    "rapier": [(0, 3, 2, 20)],
}
# Parierstange je Schwert: (x0, x1, halbe Dicke, z0, z1) ab dem Griffende
STANGE = {
    "flamme": [(-1.8, 1.8, 0.5, -0.1, 0.9), (-2.5, -1.6, 0.42, 0.3, 2.1), (1.6, 2.5, 0.42, 0.3, 2.1)],
    "breit": [(-2.6, 2.6, 0.55, -0.1, 0.9), (-3.4, -2.4, 0.7, -0.5, 1.3), (2.4, 3.4, 0.7, -0.5, 1.3)],
    "saebel": [(-1.4, 1.6, 0.5, -0.1, 0.8), (1.3, 1.85, 0.4, -1.7, 0.2), (0.3, 1.6, 0.36, -2.2, -1.65)],
    "bruch": [(-2.0, 1.2, 0.55, -0.1, 0.8), (-2.5, -1.7, 0.44, -1.0, 0.3)],
    "rune": [(-1.2, 1.2, 0.62, -0.2, 1.1), (-2.0, -1.0, 0.45, -0.8, 0.4), (1.0, 2.0, 0.45, -0.8, 0.4)],
    "zahn": [(-1.9, 1.4, 0.5, -0.1, 0.8), (1.2, 2.0, 0.42, -0.9, 0.5)],
    "ritter": [(-2.3, 2.3, 0.45, -0.1, 0.7)],
    "rapier": [(-2.0, 2.0, 1.1, -0.1, 0.45), (-1.3, 1.3, 0.8, 0.4, 1.0)],
}


def build(h):
    c = h.hat("fallen_blades", {"en_us": "Blades of the Fallen", "de_de": "Klingen der Besiegten"}, anchor="wings", glow=True, reward="shop_fallen_blades")
    for s, tag in ((1, "l"), (-1, "r")):
        for teil in (0, 1):
            w = h.pivot(c, (MITTE[0] * s, MITTE[1], MITTE[2]), (0, 0, SWEEP * s), name=f"paar_{teil}{tag}")
            # oben und unten gegenläufig: vor allem vor und zurück, in der Fächerebene nur wenig
            w["swing"] = [0, (-5 if teil else 7) * s, (-2.5 if teil else 3) * s]
            for k in (teil * 2, teil * 2 + 1):
                name, g0, g1, gb, bb, bh, quer, art = SCHWERTER[k, s]
                y = 0.2 if k % 2 else -0.2
                p = h.pivot(c, (AB[k][0] * s, y, AB[k][1]), (0, WINKEL[k] * s, 0), w, name="schwert")
                b, lang, z0 = bb / 4, bh / 2, g1 + 0.35
                h.box(c, SCHNEIDE[k], (quer - b, -T, z0), (quer + b, T, z0 + lang), p, name="kl_" + name)
                if art == 0:
                    h.box(c, SCHNEIDE[k], (quer - b, T, z0), (quer + b, T + 0.05, z0 + lang), p, name="kl_" + name)
                # Heft: Fassung, Griff und Parierstange tragen dasselbe Bild (oben Metall, ab Zeile 4 Wicklung)
                q = h.pivot(c, (0, 0, 0), (0, 0, 0), p, name="heft")
                h.box(c, HEFT, (-gb, -0.4, g0), (gb, 0.4, g1 + 1.5), q, name="heft")
                for x0, x1, d, a, e in STANGE[name]:
                    h.box(c, HEFT, (x0, -d, g1 + a), (x1, d, g1 + e), q, name="heft")
                # Knauf als Stein in der Farbe der Klinge, dazu der glühende Kern der Klinge
                m = h.pivot(c, (0, 0, 0), (0, 0, 0), p, name="stein")
                h.box(c, SCHNEIDE[k], (-0.75, -0.6, g0 - 1.2), (0.75, 0.6, g0 + 0.3), m, name=STEIN[k])
                for x0, x1, o, u in KERN[name]:
                    h.box(c, SCHNEIDE[k], (quer - b + x0 / 2 + 0.02, 0.03 - T, z0 + lang - u / 2), (quer - b + x1 / 2 - 0.02, T - 0.03, z0 + lang - o / 2), m, name=STEIN[k])
    # der Kern, der alles hält: ein Kristall in einem Rahmen über Eck, Dornen zeigen nach oben und unten
    k = h.pivot(c, (0, 5.0, -4.0), (0, 45, 0), name="kern")
    h.box(c, SCHNEIDE[1], (-1.05, -0.7, -1.05), (1.05, 0.7, 1.05), k, name="stein_p")
    for a in (-1, 1):
        x0, x1 = sorted((1.5 * a, 2.1 * a))
        h.box(c, METALL, (x0, -0.42, -2.1), (x1, 0.42, 2.1), k, name="ring")
        h.box(c, METALL, (-1.5, -0.36, x0), (1.5, 0.36, x1), k, name="ring")
    h.box(c, METALL, (-0.4, -0.3, -8.9), (0.4, 0.3, -0.6), h.pivot(c, (0, 5.0, 0), (0, 0, 0), name="dorn"), name="ring")
    for z in (3.6, -5.1):
        u = z / 2 ** 0.5
        h.box(c, SCHNEIDE[1], (-u - 0.5, -0.42, u - 0.5), (-u + 0.5, 0.42, u + 0.5), k, name="stein_p")
