"""Kitsune-Maske vom Schreinfest: sitzt schräg oben an der linken Kopfseite, Kordel um den Kopf, Troddel mit Glöckchen."""

WEISS = "#f1ebe0"
ROT = "#c22f2f"
INNEN = "#8a5f3c"
SCHWARZ = "#2a2024"
GOLD = "#e0ac3a"


def build(h):
    c = h.hat("kitsune_mask", {"en_us": "Kitsune mask", "de_de": "Kitsune-Maske"}, anchor="head")

    # ---- Maske: örtlich schaut sie nach -y, Mitte = Rückseite zwischen den Augen
    m = h.pivot(c, (4.9, -3.55, 7.55), (-18, -12, 36), name="Maske")

    # Mittelstück: Stirn, Gesicht, Kinn
    h.box(c, WEISS, (-2.2, -1.0, 0.4), (2.2, 0.0, 2.8), m, "stirn")
    h.box(c, WEISS, (-1.3, -0.95, 2.8), (1.3, -0.05, 3.3), m, "scheitel")
    h.box(c, WEISS, (-2.2, -1.0, -2.0), (2.2, 0.0, 0.4), m, "gesicht")
    h.box(c, WEISS, (-1.4, -0.95, -2.9), (1.4, -0.05, -2.0), m, "kinn")
    # Holz auf der Innenseite
    h.box(c, INNEN, (-2.0, -0.04, -1.8), (2.0, 0.15, 2.6), m, "innenseite")
    # gewölbter Stirnwulst, geht in den Nasenrücken über
    h.box(c, WEISS, (-0.95, -1.4, 0.7), (0.95, -0.9, 2.3), m, "stirnwulst")

    # Schnauze, leicht nach unten geneigt
    s = h.pivot(c, (0, -0.9, -0.9), (8, 0, 0), m, "Schnauze")
    h.box(c, WEISS, (-0.65, -0.95, 0.3), (0.65, 0.2, 1.7), s, "nasenruecken")
    h.box(c, WEISS, (-0.95, -1.5, -1.2), (0.95, 0.2, 0.3), s, "schnauze")
    h.box(c, WEISS, (-0.6, -2.9, -0.95), (0.6, -1.5, 0.05), s, "schnauzenspitze")
    h.box(c, SCHWARZ, (-0.4, -3.1, -0.3), (0.4, -2.7, 0.2), s, "nase")

    # Namen enden auf _links/_rechts, damit Texturen gespiegelt werden können
    for side, sign in (("links", 1), ("rechts", -1)):
        def b(color, low, high, parent, name):
            x = sorted((low[0] * sign, high[0] * sign))
            h.box(c, color, (x[0], low[1], low[2]), (x[1], high[1], high[2]), parent, f"{name}_{side}")

        # schräge Augen, außen höher
        a = h.pivot(c, (1.6 * sign, -1.0, 0.3), (0, -24 * sign, 0), m, f"Auge {side}")
        b(SCHWARZ, (-0.8, -0.15, -0.32), (0.8, 0.1, 0.32), a, "auge")

        # Wangen: nach hinten gewölbt, unten schmal
        w = h.pivot(c, (2.2 * sign, -1.0, 0), (0, 0, 32 * sign), m, f"Wange {side}")
        b(WEISS, (0, 0, 0.7), (1.5, 0.9, 2.5), w, "schlaefe")
        b(WEISS, (0, 0, -1.0), (1.9, 0.9, 0.7), w, "wange")
        b(WEISS, (0, 0, -1.7), (1.0, 0.9, -1.0), w, "backe")

        # Ohren
        o = h.pivot(c, (2.0 * sign, -0.5, 2.3), (0, 14 * sign, 12 * sign), m, f"Ohr {side}")
        b(WEISS, (-1.25, -0.45, 0), (1.25, 0.45, 1.4), o, "ohr_fuss")
        b(WEISS, (-0.8, -0.4, 1.4), (0.95, 0.4, 2.4), o, "ohr_mitte")
        b(WEISS, (-0.2, -0.35, 2.4), (0.5, 0.35, 3.1), o, "ohr_spitze")
        b(ROT, (-0.75, -0.55, 0.3), (0.8, -0.3, 1.47), o, "innenohr")
        b(ROT, (-0.35, -0.55, 1.47), (0.5, -0.3, 2.2), o, "innenohr")

    # ---- Kordel rund um den Kopf, hinten tiefer; vorn links endet sie hinter der Maske (die Ecke stäche durch)
    k = h.pivot(c, (0, 0, 6.2), (-6, 0, 0), name="Kordel")
    h.box(c, ROT, (-5.0, -5.05, -0.35), (4.1, -4.65, 0.35), k, "kordel")
    h.box(c, ROT, (-5.0, 4.65, -0.35), (5.0, 5.05, 0.35), k, "kordel")
    h.box(c, ROT, (4.6, -4.0, -0.35), (5.0, 4.65, 0.35), k, "kordel")
    h.box(c, ROT, (-5.0, -4.65, -0.35), (-4.6, 4.65, 0.35), k, "kordel")
    # Schleife am Hinterkopf
    h.box(c, ROT, (-0.6, 4.8, -0.55), (0.6, 5.6, 0.55), k, "knoten")
    for sign in (1, -1):
        def b(low, high, name):
            x = sorted((low[0] * sign, high[0] * sign))
            h.box(c, ROT, (x[0], low[1], low[2]), (x[1], high[1], high[2]), f, name)

        f = h.pivot(c, (0.3 * sign, 5.25, 0), (0, -20 * sign, 0), k, "Schleife")
        b((0.1, -0.2, -0.3), (1.0, 0.2, 0.4), "schlaufe")
        b((1.0, -0.25, -0.5), (2.3, 0.25, 0.75), "schlaufe")
        b((-0.2, -0.15, -2.6 - 0.3 * sign), (0.35, 0.15, -0.3), "band")

    # ---- Troddel mit Glöckchen, hängt an der linken Seite
    h.box(c, ROT, (4.7, 0.9, 5.4), (5.6, 2.1, 6.5), name="knoten")
    h.box(c, ROT, (5.0, 1.35, 4.6), (5.3, 1.65, 5.4), name="schnur")
    h.box(c, GOLD, (4.6, 0.95, 3.5), (5.7, 2.05, 4.6), name="gloeckchen")
    h.box(c, SCHWARZ, (4.95, 0.85, 3.4), (5.35, 2.15, 3.75), name="glockenschlitz")
    h.box(c, GOLD, (4.75, 1.1, 2.9), (5.55, 1.9, 3.55), name="troddelkappe")
    h.box(c, ROT, (4.6, 0.95, 0.9), (5.7, 2.05, 2.9), name="troddel")
