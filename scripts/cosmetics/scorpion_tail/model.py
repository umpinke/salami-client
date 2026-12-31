"""Skorpionstachel: sieben Panzerplatten mit Dornen steigen vom Steißbein im Bogen über den Kopf, oben Giftblase, Stachel und Tropfen.

Alle Orte sind ausgerechnet und hängen unter EINEM schwingenden Drehpunkt. In jedem Glied läuft y vom Körper weg zur
Spitze, −z zeigt zur Außenseite des Bogens. Jeder Drehpunkt trägt nur eine Farbgruppe: so zählt er als ein Teil.
"""
import math

PANZER, KERN = "#2a1b3b", "#6a3a8c"
GLUT, GIFT, TROPFEN = "#ff4fa3", "#3fe8d2", "#4dffe2"

WURZEL = (0.0, 3.0, -10.6)
#        Winkel (0 = nach hinten, 90 = hoch), Länge, Breite
GLIEDER = ((-6, 5.0, 5.0), (14, 4.8, 4.7), (40, 4.8, 4.4), (66, 4.7, 4.0), (84, 4.4, 3.6), (94, 3.9, 3.2), (105, 3.4, 2.8))
#          Winkel, Länge, Breite, Farbe der Stufe: jedes Stück schmaler und heller, die Stufen sind dunkle Schattenfugen
STACHELN = (
    (116, 1.5, 2.8, "#119a94"), (138, 1.6, 2.5, "#119a94"), (164, 1.6, 2.15, "#17b0a6"),
    (192, 1.6, 1.75, "#22c4b4"), (220, 1.6, 1.35, "#3fe8d2"), (244, 1.6, 0.95, "#8cffe9"), (260, 1.3, 0.62, "#d6fff5"),
)


def gedreht(winkel, um=45):
    """Euler-Winkel für: erst um die Längsachse drehen, dann in den Bogen neigen (spart eine Ebene)."""
    sa, ca, st, ct = (f(math.radians(v)) for v in (winkel, um) for f in (math.sin, math.cos))
    return tuple(math.degrees(v) for v in (math.atan2(sa, ca * ct), math.asin(ca * st), math.atan2(sa * st, ct)))


def build(h):
    c = h.hat("scorpion_tail", {"en_us": "Scorpion Tail", "de_de": "Skorpionstachel"}, anchor="belt", slot="tail", glow=True, reward="shop_scorpion_tail")

    # Rückenplatte am Steißbein (schwingt nicht)
    h.box(c, PANZER, (-3.3, 2.3, -12.8), (3.3, 3.05, -8.0), name="platte")
    h.box(c, PANZER, (-1.7, 2.3, -13.7), (1.7, 2.7, -6.9), name="platte")

    schwanz = h.pivot(c, WURZEL, name="schwanz")
    schwanz["swing"] = [3.5, 5, 0]
    y = z = 0.0

    def weiter(winkel, lang):
        nonlocal y, z
        y += lang * math.cos(math.radians(winkel))
        z += lang * math.sin(math.radians(winkel))

    def teil(name, drehung):
        return h.pivot(c, (0, y, z), drehung, schwanz, name=name)

    for i, (winkel, lang, breit) in enumerate(GLIEDER, 1):
        w, oben = breit / 2, i == len(GLIEDER)
        # Glut: jedes zweite Glied trägt die Fugen an beiden Enden (spart Teile)
        if i % 2:
            fuge = teil(f"fuge{i}", (winkel, 0, 0))
            f = w * 0.84
            h.box(c, GLUT, (-f, -0.7, -f), (f, 1.8 if i > 1 else lang - 2, f), fuge, name="fuge")
            if not oben:
                f = GLIEDER[i][2] / 2 * 0.84
                h.box(c, GLUT, (-f, lang - 0.4, -f + 0.1), (f, lang + (1.8 if i < 5 else 1.4), f + 0.1), fuge, name="fuge")
        # Fuß schmal und dunkel, darüber die breite Platte; um 45 Grad gedreht noch einmal: so wird sie achteckig.
        # Die zwei untersten haben statt des Fußes nur Glut: in der engen Biegung bleibt es so bei Platte, Glut, Platte
        glied, unten = teil(f"glied{i}", (winkel, 0, 0)), i < 3
        e = w + 0.25
        d = e * (0.84 if unten else 0.9)
        von, bis = (lang - (3.4 if i == 1 else 2.9), lang + 0.1) if unten else (lang - (2.3 if i < 5 else 1.9), lang + (0.3 if i < 5 else 0.15))
        if not unten:
            h.box(c, PANZER, (-w * 0.93, (1.3, 1.2, 1.25, 1.3, 1.3)[i - 3], -w * 0.93), (w * 0.93, lang - 1.5, w * 0.93), glied, name="panzer")
        h.box(c, PANZER, (-e, von, -e), (e, bis, e), glied, name="panzer")
        kern = teil(f"kern{i}", gedreht(winkel))
        h.box(c, KERN, (-d, von + (0.3 if unten else -0.3), -d), (d, bis - 0.3, d), kern, name="kern")
        # Dornen auf den Graten: der Fuß steckt tief in der Platte, die schmale Spitze steigt daraus auf (außen am längsten)
        s = 0.86 - i * 0.04
        dornen = [(1, -1, 0.95)] if 2 < i < len(GLIEDER) else []
        if 3 < i < len(GLIEDER):
            dornen += [(q, q, 0.85) for q in (1, -1)]
        for sx, sz, gross in dornen:
            aussen = d - 0.05 + s * gross
            for r, von, bis in ((s * gross, -1.8, 0.75), (s * 0.52 * gross, -0.6, 1.8 if sx == sz or i < 4 else 1.35)):
                mitte = aussen - r
                aussen -= 0.05
                h.box(c, KERN, (sx * mitte - r, lang + von, sz * mitte - r), (sx * mitte + r, lang + bis * gross, sz * mitte + r), kern, name="kern")
        weiter(winkel, lang)

    # Giftblase: ein Quader mit dem Totenkopf, einer in Laufrichtung, links und rechts je ein auf der Kante stehender:
    # von der Seite sieht man so eine helle Facette mit Glanz oben und eine dunklere darunter
    winkel = 114
    g, k, m = 2.3, 1.75, 2.1
    h.box(c, GIFT, (0.05 - k, m - g, 0.05 - k), (k - 0.05, m + g, k - 0.05), teil("blase1", (winkel, 0, 0)), name="blase_y")
    h.box(c, GIFT, (-k - 0.05, m - k - 0.05, -g), (k + 0.05, m + k + 0.05, g), teil("blase2", (winkel, 0, 0)), name="blase_z")
    a, b = 0.85, 1.32
    for q in (1, -1):  # so gedreht, dass bei beiden die Unterseite schräg nach außen zeigt: ein Bild reicht
        h.box(c, GIFT, (q * a - b, m - k + 0.1, -a - b), (q * a + b, m + k - 0.1, b - a), teil("blase3", gedreht(winkel, -45 * q)), name="blase_x")
    weiter(winkel, m + g - 0.4)
    for i, (winkel, lang, breit, stufe) in enumerate(STACHELN, 1):
        w = breit * 0.4  # auf der Kante stehend: Grat außen, je Seite eine helle und eine dunkle Facette
        stueck = teil(f"stachel{i}", gedreht(winkel))
        # an den stärksten Knicken weniger Überlappung, sonst stechen die Ecken durch das Stück davor
        h.box(c, stufe, (-w, -0.42 if i in (3, 4) else -0.55, -w), (w, lang, w), stueck, name=f"stachel{i}")
        if i == len(STACHELN):
            h.box(c, stufe, (-0.12, lang - 0.1, -0.12), (0.12, lang + 0.75, 0.12), stueck, name=f"stachel{i}")
        weiter(winkel, lang)
    # frei fallender Tropfen unter der Spitze: zwei Würfel auf der Ecke stehend, der kleine sitzt in der oberen Ecke des großen
    tropfen = h.pivot(c, (0, y - 0.05, z - 2.2), (45, -35.264, 0), schwanz, name="tropfen")
    h.box(c, TROPFEN, (-0.48, -0.48, -0.48), (0.48, 0.48, 0.48), tropfen, name="tropfen")
    h.box(c, TROPFEN, (0.2, 0.2, 0.2), (0.7, 0.7, 0.7), tropfen, name="tropfen")
