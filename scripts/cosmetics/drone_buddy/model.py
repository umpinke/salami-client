"""Mini-Drohne: rundlicher weißer Körper, großes dunkles Gesichtsdisplay mit Leuchtaugen, vier kleine Rotoren, zwei Füßchen."""
import math

WHITE, GREY, DARK = "#eef0f4", "#b9c0cc", "#3b404d"
SCREEN, EYE = "#141824", "#5ff0f5"


def build(h):
    c = h.hat("drone_buddy", {"en_us": "Mini drone buddy", "de_de": "Mini-Drohnen-Kumpel"}, anchor="shoulder", glow=True, bob=1.0, sway=8, buddy=True)
    ax, ay, az = h.SHOULDER_ANCHOR
    ax += 0.4  # etwas nach außen, damit auf der Schulter nichts im Kopf steckt

    def box(name, color, low, high, parent=None):
        if parent is None:
            low, high = [tuple(v + o for v, o in zip(p, (ax, ay, az))) for p in (low, high)]
        h.box(c, color, low, high, parent=parent, name=name)

    # ---- Körper: drei ineinander steckende Quader ergeben ein rundes Ei
    box("koerper", WHITE, (-1.85, -1.7, 1.3), (1.85, 1.7, 4.3))
    box("koerper_breit", WHITE, (-2.15, -1.3, 1.75), (2.15, 1.3, 3.85))
    box("koerper_tief", WHITE, (-1.6, -1.75, 1.7), (1.6, 2.1, 3.9))
    box("koerper_hoch", WHITE, (-1.55, -1.25, 0.95), (1.55, 1.25, 4.65))

    # ---- Gesichtsdisplay, Ecken gerundet
    box("display", SCREEN, (-1.62, -1.98, 1.85), (1.62, -1.6, 3.8))
    box("display_hoch", SCREEN, (-1.35, -2.04, 1.6), (1.35, -1.65, 4.05))
    for s in (-1, 1):
        a, b = sorted((s * 0.45, s * 1.05))
        box("auge", EYE, (a, -2.14, 2.4), (b, -1.9, 3.45))
        a, b = sorted((s * 0.35, s * 1.15))
        box("auge", EYE, (a, -2.09, 2.55), (b, -1.9, 3.3))

    # ---- Füßchen
    for s in (-1, 1):
        a, b = sorted((s * 0.7, s * 1.2))
        box("fuss", GREY, (a, -0.3, 0.25), (b, 0.3, 1.1))
        a, b = sorted((s * 0.6, s * 1.3))
        box("fuss_sohle", DARK, (a, -0.95, 0.0), (b, 0.95, 0.3))

    # ---- Vier Rotoren über den Ecken: Arm, Motor, Achse, Blatt (Blätter längs, damit innen nichts in den Kopf ragt)
    for sx in (-1, 1):
        for sy in (-1, 1):
            x, y = sx * 1.75, sy * 2.15
            arm = h.pivot(c, (ax + sx * 0.9, ay + sy * 0.95, az + 4.15), (0, 0, math.degrees(math.atan2(sy * 1.2, sx * 0.85))), name="arm")
            box("arm", GREY, (0, -0.25, -0.2), (1.45, 0.25, 0.2), arm)
            box("motor", WHITE, (x - 0.42, y - 0.42, 4.12), (x + 0.42, y + 0.42, 4.9))
            box("achse", DARK, (x - 0.17, y - 0.17, 4.85), (x + 0.17, y + 0.17, 5.22))
            rotor = h.pivot(c, (ax + x, ay + y, az + 5.06), (0, 0, -sx * sy * 68), name="rotor")
            box("rotor", DARK, (-1.45, -0.2, -0.05), (1.45, 0.2, 0.05), rotor)

    # ---- Statuslicht hinten, kleines Antennchen
    box("licht", EYE, (-0.6, 2.0, 2.65), (0.6, 2.2, 2.95))
    box("antenne", GREY, (-0.12, -0.12, 4.6), (0.12, 0.12, 5.75))
    box("antenne_licht", EYE, (-0.28, -0.28, 5.65), (0.28, 0.28, 6.2))
