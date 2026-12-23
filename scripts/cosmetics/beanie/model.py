"""Strickmütze: grobe Rippen als durchgehende Balken (vorn/hinten und links/rechts je sieben), umgeschlagener Bund, kleines
Stoffetikett vorn seitlich. Leicht nach hinten gekippt, darunter bleibt die Stirn frei.
"""
WOLLE, BUND, ETIKETT = "#41454e", "#4c515b", "#d98a35"
ABSTAND, BREIT = 1.34, 0.96  # Rippen


def build(h):
    c = h.hat("beanie", {"en_us": "Beanie", "de_de": "Strickmütze"}, anchor="head")
    m = h.pivot(c, (0, 0, 6.5), (-5, 0, 0), name="muetze")

    def box(name, color, r, low, high):
        rx, ry = r if isinstance(r, tuple) else (r, r)
        h.box(c, color, (-rx, -ry, low - 6.5), (rx, ry, high - 6.5), m, name=name)

    def rippen(name, color, r, low, high):
        for i in range(-3, 4):
            a, b = i * ABSTAND - BREIT / 2, i * ABSTAND + BREIT / 2
            h.box(c, color, (a, -r, low - 6.5), (b, r, high - 6.5), m, name=name + "_y")
            h.box(c, color, (-r, a, low - 6.5), (r, b, high - 6.5), m, name=name + "_x")

    # Bund
    box("bund", BUND, 5.06, 4.90, 7.35)
    rippen("bundrippe", BUND, 5.42, 4.97, 7.30)
    # Mütze bis über die zweite Skin-Schicht (gekippt bis z 8.9)
    box("wolle", WOLLE, 4.76, 7.0, 9.45)
    rippen("rippe", WOLLE, 5.02, 7.0, 9.40)
    # Kuppe
    box("kuppe_a", WOLLE, (4.19, 3.52), 9.3, 10.45)
    box("kuppe_b", WOLLE, (3.52, 4.19), 9.3, 10.50)
    box("spitze_a", WOLLE, (3.18, 2.51), 10.3, 11.20)
    box("spitze_b", WOLLE, (2.51, 3.18), 10.3, 11.25)
    # Etikett
    h.box(c, ETIKETT, (1.86, -5.6, 5.4 - 6.5), (3.5, -5.2, 6.85 - 6.5), m, name="etikett")
