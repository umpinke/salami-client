"""Neon-Katzenohren: zwei Dreiecke aus Leuchtröhren auf einem schmalen dunklen Haarreif."""
import math

REIF, NEON = "#23232b", "#c07bff"
FUSS_AUSSEN, FUSS_INNEN, SPITZE = (1.95, 0.0), (-1.95, 0.0), (0.5, 3.5)  # x (nach außen), z
T = 0.36  # halbe Dicke der Röhre


def build(h):
    c = h.hat("neon_ears", {"en_us": "Neon cat ears", "de_de": "Neon-Katzenohren"}, anchor="head", glow=True)

    # Haarreif, knapp außerhalb der zweiten Skin-Schicht (4.5 / 8.5)
    h.box(c, REIF, (-4.45, -0.55, 8.56), (4.45, 0.55, 9.0), name="reif_oben")
    for s in (-1, 1):
        ecke = h.pivot(c, (s * 4.62, 0, 8.62), (0, s * 45, 0), name="reif_ecke")
        h.box(c, REIF, (-0.52, -0.5, -0.3), (0.52, 0.5, 0.22), ecke, name="reif_ecke")
        a, b = sorted((s * 4.56, s * 4.98))
        h.box(c, REIF, (a, -0.55, 5.6), (b, 0.55, 8.45), name="reif_seite")
        a, b = sorted((s * 4.52, s * 5.12))
        h.box(c, REIF, (a, -0.75, 4.2), (b, 0.75, 5.7), name="reif_ende")

        ear = h.pivot(c, (s * 2.6, 0, 9.36), (4, 0, s * 8), name="ohr")

        def rohr(name, p, q, dick):
            p, q = (p[0] * s, p[1]), (q[0] * s, q[1])
            dx, dz = q[0] - p[0], q[1] - p[1]
            leg = h.pivot(c, (p[0], 0, p[1]), (0, math.degrees(math.atan2(dx, dz)), 0), ear, name="rohr")
            h.box(c, NEON, (-dick, -dick, -0.05), (dick, dick, math.hypot(dx, dz) + 0.05), leg, name=name)

        rohr("rohr_schraeg", FUSS_AUSSEN, SPITZE, T)
        rohr("rohr_schraeg", FUSS_INNEN, SPITZE, T - 0.03)
        a, b = sorted((s * FUSS_AUSSEN[0], s * FUSS_INNEN[0]))
        r = T + 0.05
        h.box(c, NEON, (a - r, -r, -r), (b + r, r, r), ear, name="rohr_unten")
        # dunkles Innenohr, seine Stufen verschwinden hinter den Röhren
        a, b = sorted((s * FUSS_AUSSEN[0], s * FUSS_INNEN[0]))
        h.box(c, REIF, (a, -0.12, 0.0), (b, 0.12, SPITZE[1]), ear, name="innenohr_" + ("l" if s > 0 else "r"))
        # Spitze übereck gestellt, damit das Ohr spitz endet
        tip = h.pivot(c, (s * SPITZE[0], 0, SPITZE[1]), (0, 45, 0), ear, name="spitze")
        h.box(c, NEON, (-r, -r, -r), (r, r, r), tip, name="ecke_oben")
