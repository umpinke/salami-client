"""LED-Visier: dunkles Band rund um den Kopf, vorn eine gewölbte Scheibe vor den Augen, eine Leuchtlinie läuft ringsum."""
SHELL, GLASS, CYAN, VIOLET = "#23252e", "#12141d", "#3fe6f5", "#a05cff"
MIX = "#7a9cfa"


def build(h):
    c = h.hat("led_visor", {"en_us": "LED visor", "de_de": "LED-Visier"}, anchor="head", glow=True)

    def box(name, color, low, high, parent=None):
        h.box(c, color, low, high, parent=parent, name=name)

    # Band und Leuchtlinie rund um den Kopf (Deckflächen stecken bis auf den Rand im Kopf)
    box("band", SHELL, (-4.72, -4.72, 2.95), (4.72, 4.72, 4.75))
    box("linie_hinten", VIOLET, (-4.8, -4.0, 3.7), (4.8, 4.8, 4.0))

    # Scheibe: Mitte und zwei zurückgebogene Seiten
    box("scheibe", GLASS, (-3.0, -5.75, 2.55), (3.0, -4.6, 5.0))
    box("scheibe_oben", SHELL, (-3.05, -5.6, 4.95), (3.05, -4.55, 5.25))
    box("scheibe_unten", SHELL, (-2.6, -5.6, 2.3), (2.6, -4.55, 2.6))
    box("licht_mitte", MIX, (-3.06, -5.83, 3.6), (3.06, -5.6, 4.1))
    for s in (-1, 1):
        side = "l" if s > 0 else "r"
        turn = h.pivot(c, (s * 3.0, -5.75, 0), (0, 0, s * 28), name="seite")

        def wing(name, color, x0, x1, low, high):
            a, b = sorted((s * x0, s * x1))
            box(name, color, (a, *low), (b, *high), turn)

        wing(f"seite_{side}", GLASS, -0.05, 2.28, (0.03, 2.6), (1.9, 4.95))
        wing("seite_oben", SHELL, -0.05, 2.2, (0.18, 4.9), (1.8, 5.2))
        wing(f"licht_{side}", CYAN if s < 0 else VIOLET, 0.0, 2.35, (-0.05, 3.65), (0.3, 4.05))

        # Ohrstück mit kleinem Leuchtpunkt
        a, b = sorted((s * 4.6, s * 5.3))
        box("ohr", SHELL, (a, -1.3, 2.55), (b, 1.3, 5.15))
        a, b = sorted((s * 4.6, s * 5.24))
        box("ohr_breit", SHELL, (a, -1.7, 3.05), (b, 1.7, 4.65))
        a, b = sorted((s * 5.0, s * 5.42))
        box(f"punkt_{side}", CYAN if s < 0 else VIOLET, (a, -0.6, 3.25), (b, 0.6, 4.45))
