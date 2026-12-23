"""Schlankes Rentiergeweih auf einem tannengrünen Samtreif, darum eine Lichterkette mit kleinen bunten Lämpchen."""
import math

from mathutils import Vector

HORN, SPITZE, REIF, KABEL = "#94704f", "#cdb08a", "#1f4d38", "#24573f"
LICHT = {"rot": "#e8434a", "gold": "#ffc94d", "gruen": "#4fc27c", "weiss": "#fff0cf"}

# Linkes Geweih (rechts gespiegelt): Punkte und halbe Breite je Stück
STANGE = [(2.5, 0.2, 9.0), (4.0, 0.7, 11.1), (6.1, 1.1, 13.0), (7.2, 1.0, 15.5), (6.7, 0.4, 18.3)]
STANGE_R = [0.62, 0.54, 0.45, 0.34]
SPROSSEN = [
    ([(3.3, 0.3, 10.2), (3.5, -2.0, 12.3)], [0.34]),
    ([(5.3, 1.0, 12.3), (4.6, 0.8, 14.4), (4.9, 0.5, 16.3)], [0.38, 0.27]),
    ([(7.0, 1.0, 14.9), (8.8, 1.1, 16.0), (9.2, 0.9, 17.7)], [0.36, 0.26]),
]
# Windungen der Kette: Stück der Stange, Anteil der Länge, Seite des Lämpchens, Farbe links, rechts
WINDUNGEN = [
    (0, 0.72, "vorn", "gold", "rot"),
    (1, 0.45, "aussen", "rot", "gruen"),
    (2, 0.02, "vorn", "gruen", "gold"),
    (2, 0.72, "vorn", "weiss", "weiss"),
]
# Lämpchen, die ohne Windung an den Sprossen hängen
FREI = [((4.75, 0.3, 14.9), "rot", "gruen"), ((8.75, 0.55, 15.9), "gold", "rot"), ((4.3, 1.75, 11.6), "weiss", "gold"), ((7.05, 1.65, 15.0), "rot", "gruen")]


def dreh(richtung):
    d = Vector(richtung).normalized()
    return -math.degrees(math.asin(d.y)), math.degrees(math.atan2(d.x, d.z)), 0


def build(h):
    c = h.hat("light_antlers", {"en_us": "Fairy light antlers", "de_de": "Lichtergeweih"}, anchor="head")

    # Reif über den Kopf
    h.box(c, REIF, (-4.6, -0.5, 8.55), (4.6, 0.9, 8.95), name="reif")
    for s in (-1, 1):
        a, b = sorted((s * 4.58, s * 5.0))
        h.box(c, REIF, (a, -0.45, 4.4), (b, 0.85, 8.75), name="reif")

    def lampe(farbe, p):
        """Hängt senkrecht unter dem Punkt p; ohne Drehpunkt, so zählt jede Farbe nur als ein Teil."""
        x, y, z = p
        h.box(c, REIF, (x - 0.24, y - 0.24, z - 0.3), (x + 0.24, y + 0.24, z + 0.12), name="fassung")
        h.box(c, LICHT[farbe], (x - 0.43, y - 0.43, z - 1.2), (x + 0.43, y + 0.43, z - 0.25), name="lampe_" + farbe)

    def geweih(s):
        def um(p):
            return Vector((s * p[0], p[1], p[2]))

        a, b = sorted((s * 1.75, s * 3.2))
        h.box(c, HORN, (a, -0.65, 8.7), (b, 1.05, 9.4), name="rose")

        for punkte, breiten in [(STANGE, STANGE_R), *SPROSSEN]:
            for i, r in enumerate(breiten):
                p, q = um(punkte[i]), um(punkte[i + 1])
                stueck = h.pivot(c, p, dreh(q - p), name="stueck")
                ende = i == len(breiten) - 1
                lang = (q - p).length
                h.box(c, SPITZE if ende else HORN, (-r, -r, -0.15), (r, r, lang + (0 if ende else r * 0.35)), stueck, name="spitze" if ende else "horn")

        for i, anteil, seite, links, rechts in WINDUNGEN:
            p, q = um(STANGE[i]), um(STANGE[i + 1])
            ort = p + (q - p) * anteil
            rx, ry, _ = dreh(q - p)
            k = STANGE_R[i] + 0.13
            ring = h.pivot(c, ort, (rx, ry + s * 24, 0), name="windung")
            h.box(c, KABEL, (-k * 1.08, -k, -0.14), (k * 1.08, k, 0.14), ring, name="kabel")
            lampe(links if s > 0 else rechts, ort + (Vector((0, -k - 0.25, 0.1)) if seite == "vorn" else Vector((s * (k + 0.35), 0, 0.0))))
        for ort, links, rechts in FREI:
            lampe(links if s > 0 else rechts, um(ort))

    geweih(1)
    geweih(-1)
