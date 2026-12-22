"""Zauberbuch am Gürtel. Links (+x) hängt das Buch an zwei Kettchen (Deckel nach außen, Rücken nach vorn),
rechts (−x) zwei Fläschchen an Schnüren, hinten quer eine Schriftrolle, vorn die Mondschnalle."""

import math

LEATHER, STRAP, SILVER = "#4a3040", "#6e4a3c", "#b4b8c8"
COVER, PAGES, RIBBON = "#51307a", "#d6c698", "#a83250"
STONE = "#3fd0c0"
CORK, CORD = "#a87a4c", "#c4a878"
POTION_BIG, POTION_SMALL, GLASS = "#a044d0", "#48c070", "#a8c4d0"
PARCHMENT = "#d8c08c"

BOOK_HANG = (4.6, 0.0, -10.7)
BOOK_X = 6.2  # Mitte des Buchs: Abstand zum Bein samt zweiter Skin-Schicht (4.25)
BOOK_TURN = 16  # Grad, um die der Deckel nach vorn zeigt – so sieht man das Auge auch schräg von vorn
BOOK_TOP, BOOK_LOW = -13.5, -18.6


def rope(h, c, top, bottom, parent, name):
    """Drehpunkt bei top (relativ zu parent), dessen −z-Achse auf bottom zeigt. Gibt ihn und die Länge zurück."""
    dx, dy, dz = (b - a for a, b in zip(top, bottom))
    length = math.sqrt(dx * dx + dy * dy + dz * dz)
    # Euler XYZ: −z wird zu (−sin b·cos a, sin a, −cos a·cos b)
    a = math.asin(dy / length)
    b = math.atan2(-dx, -dz)
    return h.pivot(c, top, (math.degrees(a), math.degrees(b), 0), parent, name=name), length


def belt(h, c):
    h.box(c, LEATHER, (-4.34, -2.36, -11.7), (4.34, 2.36, -9.8), name="guertel")
    for side, s in ((-1, "r"), (1, "l")):
        x = side * 2.75
        h.box(c, STRAP, (x - 0.38, -2.56, -11.85), (x + 0.38, -2.2, -9.65), name="guertel_schlaufe_" + s)
    # Mondsichel im Raster von 0.42, nach links vom Spieler offen, mit Stein in der Mulde
    u, z = 0.42, -10.75

    def moon(color, col0, col1, row0, row1, y, name):
        h.box(c, color, (-1.35 + col0 * u, y, z + row0 * u), (-1.35 + col1 * u, y + 0.6, z + row1 * u), name=name)
    moon(SILVER, 0, 2.6, -1.6, 1.6, -2.9, "mond_bauch")
    moon(SILVER, 0.9, 3.9, 1.35, 2.75, -2.84, "mond_bogen_oben")
    moon(SILVER, 0.9, 3.9, -2.75, -1.35, -2.84, "mond_bogen_unten")
    moon(SILVER, 2.5, 5.6, 2.45, 3.45, -2.78, "mond_spitze_oben")
    moon(SILVER, 2.5, 5.6, -3.45, -2.45, -2.78, "mond_spitze_unten")
    moon(STONE, 3.6, 5.2, -0.8, 0.8, -2.8, "mond_stein")
    # Ösen an den Gürtelecken, vor und hinter dem Arm
    for y0, y1, e in ((-3.12, -2.28, "vorn"), (2.28, 3.12, "hinten")):
        h.box(c, SILVER, (4.0, y0, -11.2), (4.9, y1, -10.2), name="oese_l_" + e)
        h.box(c, STRAP, (-4.9, y0, -11.2), (-4.0, y1, -10.2), name="oese_r_" + e)


def book(h, c):
    p = h.pivot(c, BOOK_HANG, (0, 0, -BOOK_TURN), name="buch")
    p["swing"] = [5, 0, 3]
    cos, sin = math.cos(math.radians(BOOK_TURN)), math.sin(math.radians(BOOK_TURN))
    X, Y = (BOOK_X - BOOK_HANG[0]) * cos, (BOOK_X - BOOK_HANG[0]) * sin  # Buchmitte im gedrehten Drehpunkt
    top, low = BOOK_TOP - BOOK_HANG[2], BOOK_LOW - BOOK_HANG[2]

    def b(color, lo, hi, name):
        return h.box(c, color, (X + lo[0], Y + lo[1], lo[2]), (X + hi[0], Y + hi[1], hi[2]), p, name=name)

    b(COVER, (0.52, -2.05, low), (0.85, 2.1, top), "buch_deckel")
    b(COVER, (-0.85, -2.05, low), (-0.52, 2.1, top), "buch_deckel_innen")
    b(COVER, (-0.78, -2.25, low + 0.06), (0.78, -1.8, top - 0.06), "buch_ruecken")
    b(PAGES, (-0.56, -1.9, low + 0.25), (0.56, 1.85, top - 0.25), "buch_seiten")
    for i, z in enumerate((0.95, 2.55, 4.15)):
        b(COVER, (-0.9, -2.42, low + z - 0.2), (0.9, -1.7, low + z + 0.2), "buch_bund")
    # Metallecken: umfassen beide Deckel nur außen
    for x0, x1, s in ((0.44, 0.97, "aussen"), (-0.97, -0.44, "innen")):
        for z0, z1, n in ((top - 0.95, top + 0.12, "oben"), (low - 0.12, low + 0.95, "unten")):
            b(SILVER, (x0, 1.2, z0), (x1, 2.22, z1), f"buch_ecke_{s}_{n}")
    # Verschluss: Riemen um die Schnittkante, Schloss auf dem Deckel
    mid = (top + low) / 2
    b(RIBBON, (-0.93, 1.3, mid - 0.32), (0.93, 2.3, mid + 0.32), "buch_riemen")
    b(SILVER, (0.6, 1.12, mid - 0.5), (1.14, 1.8, mid + 0.5), "buch_schloss")
    # Auge auf dem Deckel
    y = -0.66
    b(SILVER, (0.7, y - 1.28, mid - 0.48), (1.02, y + 1.28, mid + 0.48), "auge_fassung_breit")
    b(SILVER, (0.7, y - 0.95, mid - 0.88), (1.08, y + 0.95, mid + 0.88), "auge_fassung_hoch")
    b(STONE, (0.7, y - 0.7, mid - 0.58), (1.28, y + 0.7, mid + 0.58), "auge")
    b(COVER, (0.7, y - 0.15, mid - 0.45), (1.36, y + 0.15, mid + 0.45), "auge_pupille")
    # Lesezeichen
    b(RIBBON, (-0.08, -0.75, low - 1.3), (0.08, -0.2, low + 0.4), "lesezeichen")
    # Kettchen: abwechselnd quer und längs stehende Glieder
    for side, e in ((-1, "vorn"), (1, "hinten")):
        b(SILVER, (-0.3, side * 1.72 - 0.3, top - 0.3), (0.3, side * 1.72 + 0.3, top + 0.3), "kette_oese")
        chain, length = rope(h, c, (-side * 2.8 * sin, side * 2.8 * cos, 0.2), (X, Y + side * 1.75, top + 0.15), p, "kette_" + e)
        n = 5
        step = length / n
        for i in range(n):
            wide, flat = (0.25, 0.1) if i % 2 else (0.1, 0.25)
            h.box(c, SILVER, (-wide, -flat, -(i + 1) * step - 0.08), (wide, flat, -i * step + 0.08), chain, name="kette_glied")


def flask(h, c, y, name, x, cork_top, draw):
    hang = (-4.6, y, -10.7)
    p = h.pivot(c, hang, name=name)
    p["swing"] = [9, 0, 5]
    dx, z = x - hang[0], cork_top - hang[2]
    cord, length = rope(h, c, (0, 0, 0), (dx, 0, z + 0.1), p, name + "_schnur_punkt")
    h.box(c, CORD, (-0.13, -0.13, -length), (0.13, 0.13, 0.1), cord, name="flaschen_schnur")

    def ring(color, half, z0, z1, part, deep=None):
        deep = deep or half
        h.box(c, color, (dx - half, -deep, z + z0), (dx + half, deep, z + z1), p, name=part)
    draw(ring)


def flasks(h, c):
    def big(ring):  # bauchige Flasche
        ring(CORK, 0.42, -0.75, 0.0, "korken_gross")
        ring(GLASS, 0.68, -0.95, -0.5, "flasche_gross_rand")
        ring(GLASS, 0.48, -1.6, -0.9, "flasche_gross_hals")
        ring(POTION_BIG, 0.95, -4.15, -1.5, "flasche_gross_kern")
        ring(POTION_BIG, 1.35, -3.75, -1.95, "flasche_gross_bauch_x", 1.02)
        ring(POTION_BIG, 1.02, -3.81, -1.89, "flasche_gross_bauch_y", 1.35)

    def small(ring):  # schlankes Röhrchen
        ring(CORK, 0.36, -0.6, 0.0, "korken_klein")
        ring(GLASS, 0.58, -0.8, -0.42, "flasche_klein_rand")
        ring(GLASS, 0.4, -1.2, -0.7, "flasche_klein_hals")
        ring(POTION_SMALL, 0.82, -3.4, -1.1, "flasche_klein_x", 0.58)
        ring(POTION_SMALL, 0.58, -3.46, -1.04, "flasche_klein_y", 0.82)

    flask(h, c, -2.7, "flaeschchen_gross", -6.1, -12.9, big)
    flask(h, c, 2.7, "flaeschchen_klein", -5.7, -12.7, small)


def scroll(h, c):
    def b(color, x0, x1, half_y, half_z, name):
        h.box(c, color, (x0, 3.33 - half_y, -10.8 - half_z), (x1, 3.33 + half_y, -10.8 + half_z), name=name)
    b(PARCHMENT, -2.7, 2.7, 0.8, 0.55, "rolle_papier_flach")
    b(PARCHMENT, -2.65, 2.65, 0.55, 0.8, "rolle_papier_hoch")
    for x0, x1, s in ((-1.95, -1.35, "r"), (1.35, 1.95, "l")):
        b(STRAP, x0, x1, 0.94, 0.94, "rolle_riemen_" + s)
    b(STRAP, -3.4, 3.4, 0.38, 0.38, "rolle_stab")
    b(SILVER, -3.7, -3.3, 0.5, 0.5, "rolle_knauf")
    b(SILVER, 3.3, 3.7, 0.5, 0.5, "rolle_knauf")
    h.box(c, RIBBON, (-0.45, 3.6, -11.25), (0.45, 4.3, -10.35), name="rolle_siegel")


def build(h):
    c = h.hat("grimoire", {"en_us": "Grimoire", "de_de": "Zauberbuch"}, anchor="belt")
    belt(h, c)
    book(h, c)
    flasks(h, c)
    scroll(h, c)
