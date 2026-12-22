"""Katana am Obi. Das Schwert hängt links (+x) an zwei Kordeln, Griff vorn oben, Scheidenspitze hinten unten."""

import math

OBI, OBI_CORD = "#2d3158", "#c23b3f"
SAYA, GOLD, IRON = "#8e1c2a", "#cfa349", "#3c3a44"
SAGEO, HANDLE = "#e0c98c", "#4a4658"

X = 5.4  # Mittelebene des Schwerts: Abstand zum Bein (4) samt zweiter Skin-Schicht (4.25)
MID = (0.0, -14.05)  # y, z der Scheidenmitte: unter der Hand (z -12, zweite Schicht -12.25)
HANG = (4.6, 0.0, -10.5)  # Aufhängepunkt am Gürtel
JOINT = 2.8  # halbe Länge des Mittelstücks, dort sitzen die Wicklungen


def along(start, angle, distance):
    """Punkt (y, z), der von start aus in Richtung hinten (+) auf der gedrehten Achse liegt."""
    a = math.radians(angle)
    return start[0] + distance * math.cos(a), start[1] + distance * math.sin(a)


def build(h):
    c = h.hat("katana", {"en_us": "Katana", "de_de": "Katana"}, anchor="belt")

    # ---- Gürtel (schwingt nicht)
    h.box(c, OBI, (-4.34, -2.36, -11.9), (4.34, 2.36, -9.4), name="obi")
    h.box(c, OBI_CORD, (-4.44, -2.48, -10.95), (4.44, 2.48, -10.35), name="obi_kordel")
    h.box(c, OBI, (-1.2, -3.3, -11.75), (1.2, -2.3, -9.55), name="obi_knoten")
    h.box(c, OBI_CORD, (-0.4, -3.42, -11.82), (0.4, -2.2, -9.48), name="obi_knoten_band")
    for side, length in ((-1, 3.4), (1, 2.8)):
        end = h.pivot(c, (side * 0.55, -2.72 - 0.06 * side, -11.4), (-4, -side * 14, 0), name="obi_ende_punkt")
        h.box(c, OBI, (-0.62, -0.17, -length), (0.62, 0.17, 0.0), end, name="obi_ende")
    # Knoten der Aufhängung an den Gürtelecken (vor und hinter dem Arm)
    for y0, y1 in ((-2.92, -2.28), (2.28, 2.92)):
        h.box(c, SAGEO, (4.02, y0, -11.25), (4.72, y1, -10.05), name="sageo_knoten")

    # ---- Schwert samt Kordeln
    sword = h.pivot(c, HANG, name="schwert")
    sword["swing"] = [6, 0, 3]

    def section(point, angle):
        return h.pivot(c, (X - HANG[0], point[0] - HANG[1], point[1] - HANG[2]), (angle, 0, 0), sword, name="abschnitt")

    mid, front, rear, grip = -20, -25, -14, -30
    front_at, rear_at = along(MID, mid, -JOINT), along(MID, mid, JOINT)

    # Kordeln vom Gürtel zur Scheide
    for (y, z), side in ((front_at, -1), (rear_at, 1)):
        y = side * 2.62
        top, bottom = (4.5, -10.4), (X, z + 0.3)
        dx, dz = bottom[0] - top[0], top[1] - bottom[1]
        cord = h.pivot(c, (top[0] - HANG[0], y - HANG[1], top[1] - HANG[2]), (0, -math.degrees(math.atan2(dx, dz)), 0), sword, name="sageo_punkt")
        h.box(c, SAGEO, (-0.2, -0.2, -math.hypot(dx, dz)), (0.2, 0.2, 0.0), cord, name="sageo")

    # Quaste außen an der vorderen Wicklung, hängt senkrecht
    x, y, z = X - HANG[0], front_at[0] - HANG[1], front_at[1] - HANG[2]
    h.box(c, SAGEO, (x + 0.6, y - 0.35, z - 0.35), (x + 0.95, y + 0.35, z + 0.35), sword, name="quaste_knoten")
    h.box(c, SAGEO, (x + 0.67, y - 0.13, z - 1.4), (x + 0.88, y + 0.13, z), sword, name="quaste_kordel")
    h.box(c, SAGEO, (x + 0.52, y - 0.27, z - 2.9), (x + 1.03, y + 0.27, z - 1.35), sword, name="quaste")

    # Scheide Mitte mit den beiden Wicklungen
    p = section(MID, mid)
    h.box(c, SAYA, (-0.5, -JOINT, -0.68), (0.5, JOINT, 0.68), p, name="saya_mitte")
    for y in (-JOINT, JOINT):
        h.box(c, SAGEO, (-0.7, y - 0.42, -0.88), (0.7, y + 0.42, 0.88), p, name="sageo_wicklung")

    # Scheide vorn bis zum Mund (Koiguchi)
    p = section(front_at, front)
    h.box(c, SAYA, (-0.56, -3.6, -0.74), (0.56, 0.2, 0.74), p, name="saya_vorn")
    h.box(c, GOLD, (-0.68, -3.9, -0.86), (0.68, -3.1, 0.86), p, name="koiguchi")

    # Scheide hinten bis zur Spitze (Kojiri)
    p = section(rear_at, rear)
    h.box(c, SAYA, (-0.45, -0.2, -0.62), (0.45, 5.7, 0.62), p, name="saya_hinten")
    h.box(c, GOLD, (-0.55, 5.0, -0.72), (0.55, 6.2, 0.72), p, name="kojiri")
    h.box(c, GOLD, (-0.53, 2.5, -0.7), (0.53, 2.85, 0.7), p, name="saya_ring")

    # Stichblatt und Griff
    p = section(along(front_at, front, -3.9), grip)
    h.box(c, IRON, (-1.1, -0.42, -1.0), (1.1, -0.08, 1.0), p, name="tsuba_breit")
    h.box(c, IRON, (-0.75, -0.47, -1.45), (0.75, -0.03, 1.45), p, name="tsuba_hoch")
    h.box(c, GOLD, (-0.62, -0.95, -0.8), (0.62, 0.2, 0.8), p, name="fuchi")
    h.box(c, HANDLE, (-0.46, -5.65, -0.63), (0.46, -0.9, 0.63), p, name="tsuka")
    h.box(c, GOLD, (-0.56, -6.35, -0.74), (0.56, -5.6, 0.74), p, name="kashira")
