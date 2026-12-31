"""
Pizza Vesuvio: Vulkan aus schwarz gebackenem Pizzarand, Käselava auf Tomatensoße, eine Salamischeibe rodelt vorn zu Tal.
Stufen = je vier gekreuzte Balken (Achteck), die Hälfte davon am 45°-Drehpunkt. Die Ströme stürzen steil bis auf den
breiten Rand, sammeln sich dort als Pfütze und tropfen darüber.
"""
import math

KRUSTE, KANTE, LAVA = "#23110f", "#5e2b1d", "#ff5a1f"
SALAMI, RINDE, RAUCH, KAESE, BLATT = "#8f2030", "#ef5a48", "#96488a", "#ff9a3c", "#3f8a34"
#         Radius, unten, oben
STUFEN = ((5.6, 7.55, 9.0), (4.35, 8.9, 10.35), (3.45, 10.2, 11.65), (2.65, 11.5, 12.85))
#         Winkel (0 = vorn, + = zur linken Seite des Spielers nach hinten), Breite, Rand außen, Länge des Tropfens, Zeichnung, schräg am Hang
STROEME = ((0, 3.8, 3.5, 5.62, 3.0, "v", "a", 0), (81, 3.2, 3.0, 5.66, 4.0, "a", "b", 2), (138, 3.2, 3.0, 6.5, 3.5, "b", "a", -5), (218, 3.2, 3.0, 6.5, 4.0, "a", "b", 6), (279, 3.2, 3.0, 5.66, 3.5, "b", "a", -2))
KIPP = 33.0
#            Winkel, Neigung, Breite, Höhe: außen fallende Bögen, in der Mitte ein klarer höchster Strahl
FONTAENE = ((38, 39, 4.5, 4.8), (128, 30, 4.5, 5.2), (222, 37, 4.5, 4.9), (308, 29, 4.5, 5.4), (332, 14, 4.5, 6.0))


def ort(winkel, r, z):
    a = math.radians(winkel)
    return (math.sin(a) * r, -math.cos(a) * r, z)


def build(h):
    c = h.hat("pizza_vesuvio", {"en_us": "Pizza Vesuvio", "de_de": "Pizza Vesuvio"}, anchor="head", slot="head", glow=True, reward="salami_pizza_vesuvio")
    quer = h.pivot(c, (0, 0, 0), (0, 0, 45), name="quer")
    for i, (r, z0, z1) in enumerate(STUFEN):
        farbe, s = (KANTE if i == 0 else KRUSTE), r * 0.47
        mass = (r, r + 0.85 if i == 0 else r)  # der Rand reicht über Eck weiter: Dort stehen Haare und Hüte des Skins bis 6,4 heraus
        for j, (wo, dz) in enumerate(((None, 0.0), (quer, -0.22))):
            r = mass[j]
            # jeder Balken etwas anders hoch und breit: zerklüftet statt gemauert
            bruch = ((0.0, -0.06), (0.1, 0.0))[j] if i == 0 else ((0.05, -0.3), (-0.42, 0.1), (0.05, -0.22))[(i + j) % 3]
            h.box(c, farbe, (-r - bruch[1] / 2, -s, z0 + dz / 2), (r, s * 0.96, z1 + dz + bruch[0]), wo, name=f"stufe{i}_x{j}")
            h.box(c, farbe, (-s, -r, z0 + dz / 2 + 0.03), (s * 0.94, r + bruch[0] / 2, z1 + dz - 0.08 + bruch[1]), wo, name=f"stufe{i}_y{j}")
    # Zwischenstufen unter den beiden seitlichen Strömen, sonst hängt die Lava dort vor den Stufen in der Luft
    for r, z0, z1 in ((4.62, 8.95, 9.64), (3.8, 10.3, 10.98), (3.0, 11.6, 12.15)):
        h.box(c, KRUSTE, (-r, -1.15, z0), (r, 0.1, z1), name="stufe5_x")
    # Krater: gezackter Rand
    for k, (seite, wo, hoch) in enumerate(((-1, None, 0.45), (1, quer, 0.35), (-1, quer, 1.0))):
        h.box(c, KRUSTE, (-0.85, seite * 1.85 - 0.35, 12.5), (0.85, seite * 1.85 + 0.35, 12.95 + hoch), wo, name=f"stufe4_y{k}")
        if k != 1:
            h.box(c, KRUSTE, (seite * 1.85 - 0.35, -0.85, 12.5), (seite * 1.85 + 0.35, 0.85, 13.6 - hoch / 2), wo, name=f"stufe4_x{k}")
    # Ströme: ausgeschnittene Bahn knapp über den Stufenkanten, unten Pfütze und Tropfen über den Rand
    for k, (w, breit, b, r, tropf, bild, zipfel, quer_ab) in enumerate(STROEME):
        tief = -0.12 if k == 0 else -0.13
        p = h.pivot(c, ort(w, 5.0, 9.0), (-KIPP, quer_ab, w), name="strom")
        h.box(c, LAVA, (-breit / 2, tief, -0.2), (breit / 2, 0.6, 4.75), p, name=f"strom_{bild}")
        q = h.pivot(c, ort(w, r, 9.3), (-13, 0, w), name="tropfen")
        h.box(c, LAVA, (-b / 2, 0.02, -0.5), (b / 2, r - 4.6, -0.05), q, name=f"tropfen_{zipfel}")
        h.box(c, LAVA, (-b / 2, -0.46, -tropf), (b / 2, 0.02, 0), q, name=f"tropfen_{zipfel}")
        if k == 0:  # Salami-Schlitten: Scheibe mit Kern, damit die Kante rundum gefüllt ist
            s = h.pivot(c, (0, -0.72, 1.45), (-15, 14, 0), p, name="schlitten")
            h.box(c, SALAMI, (-1.55, -0.55, -1.55), (1.55, -0.05, 1.55), s, name="salami")
            h.box(c, RINDE, (-1.22, -0.52, -0.9), (1.22, 0.08, 0.9), s, name="rinde")
            h.box(c, RINDE, (-0.9, -0.5, -1.22), (0.9, 0.06, 1.22), s, name="rinde")
    # Basilikum steht am Hang wie Bäume
    for w, r, z, dreh in ((38, 4.45, 9.9, 12), (-41, 3.6, 11.1, -14), (178, 4.4, 9.9, 8)):
        p = h.pivot(c, ort(w, r, z), (-14, dreh, w), name="blatt")
        h.box(c, BLATT, (-0.95, -0.08, 0), (0.95, 0.08, 2.6), p, name="blatt")
    # Fontäne: vier Fächer neigen sich nach außen, der fünfte und höchste steht fast senkrecht. Nur die obere Seite ist bemalt: Man sieht
    # sie auch von unten, und sie bekommt immer das helle Licht von oben.
    for w, neigung, b, hoch in FONTAENE:
        p = h.pivot(c, ort(w, 0.45 if neigung > 20 else 0, 12.8), (neigung, 0, w), name="fontaene")
        h.box(c, LAVA, (-b / 2, -0.05, 0), (b / 2, 0.05, hoch), p, name="fontaene")
    # Spritzer: schräge Fladen, nur die drei Seiten zum Licht sind bemalt – so wird keiner von unten oder der Seite braun
    dreh = (45, 35, -60)
    p = h.pivot(c, (0, 0, 0), dreh, name="spritzer")
    cx, sx, cy, sy, cz, sz = (f(math.radians(g)) for g in dreh for f in (math.cos, math.sin))
    for x, y, z, r in ((-3.7, -1.6, 16.4, 0.3), (3.5, -2.3, 15.2, 0.38), (-4.3, 1.5, 14.9, 0.27), (-1.4, 3.9, 16.0, 0.33), (1.2, -3.9, 16.3, 0.27), (1.35, -6.15, 9.75, 0.34), (2.0, -6.0, 10.35, 0.26), (-1.35, -6.15, 9.75, 0.34), (-2.0, -6.0, 10.35, 0.26)):
        x, y = cz * x + sz * y, cz * y - sz * x  # zurückgedreht um z, dann um y, dann um x
        a, y2, b = cy * x - sy * z, y, sy * x + cy * z
        u, v, t = a, cx * y2 + sx * b, -sx * y2 + cx * b
        h.box(c, KAESE, (u - r, v - r, t - r * 0.4), (u + r, v + r, t + r * 0.4), p, name="spritzer")
    # Rauch quillt aus dem Krater und steigt nach hinten links, von unten angestrahlt
    p = h.pivot(c, (1.3, 1.6, 13.3), (0, 0, 32), name="rauch")
    for x, y, z, a, b, d in ((0, 0, 0, 0.75, 0.75, 0.7), (0.75, 0.4, 1.3, 1.1, 1.05, 0.85), (1.75, 0.25, 2.5, 1.55, 1.45, 1.05), (3.0, 0.85, 2.2, 1.05, 1.1, 0.75), (2.0, 0.6, 4.0, 1.0, 1.0, 0.7)):
        h.box(c, RAUCH, (x - a, y - b, z - d), (x + a, y + b, z + d), p, name="rauch")
