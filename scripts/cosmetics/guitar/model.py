"""E-Gitarre auf dem Rücken: Korpus an der rechten Hüfte, Hals über die linke Schulter am Kopf vorbei, Gurt quer über die Brust."""
import importlib.util
import math
import os

spec = importlib.util.spec_from_file_location("guitar_form", os.path.join(os.path.dirname(os.path.abspath(__file__)), "form.py"))
form = importlib.util.module_from_spec(spec)
spec.loader.exec_module(form)

BODY, NECK, BOARD, HEAD = "#1c3f8f", "#d9b27c", "#4a3226", "#141a2e"
CHROME, BLACK, STRAP, PEARL = "#c4cad5", "#15171d", "#3a2a24", "#eef1f6"
TILT = 36
OBEN, UNTEN = (3.0, 0.3), (-4.0, -9.0)
W = 0.75


def build(h):
    c = h.hat("guitar", {"en_us": "Electric guitar", "de_de": "E-Gitarre"}, anchor="belt")

    def box(name, color, low, high, parent=None):
        h.box(c, color, low, high, parent=parent, name=name)

    g = h.pivot(c, (-0.9, 0, -8.5), (0, TILT, 0), name="gitarre")
    for x0, x1, z0, z1, *_ in form.runs():
        box("korpus", BODY, (x0, 2.72, z0), (x1, 3.6, z1), g)
    w, top = form.COLS * form.CELL / 2, form.Z1
    box("decke", BODY, (-w, 3.55, top - form.ROWS * form.CELL), (w, 3.63, top), g)

    # Hals, Griffbrett, Kopfplatte (eigene, schräge Form)
    box("hals", NECK, (-0.44, 3.1, 1.3), (0.44, 3.62, 9.3), g)
    box("griffbrett", BOARD, (-0.5, 3.6, 1.0), (0.5, 3.84, 9.3), g)
    box("sattel", PEARL, (-0.5, 3.6, 9.25), (0.5, 3.9, 9.42), g)
    for x0, x1, z0, z1 in ((-0.62, 0.66, 9.4, 9.95), (-0.82, 0.86, 9.9, 11.1), (-0.82, 0.5, 11.05, 11.45), (-0.82, 0.05, 11.4, 11.75)):
        box("kopf", HEAD, (x0, 3.12, z0), (x1, 3.6, z1), g)
    for s in (-1, 1):
        for i in range(3):
            z = 10.05 + i * 0.42
            a, b = sorted((s * 0.82, s * 1.24))
            box("mechanik", CHROME, (a, 3.22, z - 0.12), (b, 3.48, z + 0.14), g)
            box("mechanik", CHROME, (s * 0.45 - 0.1, 3.58, z - 0.1), (s * 0.45 + 0.1, 3.74, z + 0.1), g)

    # Tonabnehmer, Steg, Regler, Saiten
    for z in (0.62, -0.55):
        box("rahmen", CHROME, (-0.82, 3.6, z - 0.33), (0.82, 3.74, z + 0.33), g)
        box("tonabnehmer", BLACK, (-0.72, 3.6, z - 0.24), (0.72, 3.84, z + 0.24), g)
    box("steg", CHROME, (-0.72, 3.6, -1.75), (0.72, 3.86, -1.4), g)
    box("steg_platte", CHROME, (-0.55, 3.6, -2.3), (0.55, 3.76, -1.72), g)
    box("saiten", PEARL, (-0.35, 3.88, -1.6), (0.35, 3.94, 9.3), g)
    for x, z in ((1.35, -1.35), (1.75, -0.62), (1.05, -2.1)):
        box("regler", CHROME, (x - 0.2, 3.6, z - 0.2), (x + 0.2, 3.86, z + 0.2), g)
    box("knopf", CHROME, (-0.16, 3.0, -3.6), (0.16, 3.34, -3.3), g)

    dx, dz = OBEN[0] - UNTEN[0], OBEN[1] - UNTEN[1]
    winkel, halb = math.degrees(math.atan2(dx, dz)), math.hypot(dx, dz) / 2
    p = h.pivot(c, ((OBEN[0] + UNTEN[0]) / 2, 0, (OBEN[1] + UNTEN[1]) / 2), (0, winkel, 0), name="gurt_punkt")
    box("gurt", STRAP, (-W, -2.62, -halb + 1.0), (W, -2.32, halb), p)
    box("gurt_rueck", STRAP, (-W, 2.3, -halb + 1.0), (W, 2.6, halb), p)
    box("gurt_schnalle", CHROME, (-W - 0.14, -2.78, 2.5), (W + 0.14, -2.34, 3.3), p)
    box("gurt_quer", STRAP, (2.2, -2.55, 0.04), (3.7, 2.55, 0.28))
    box("gurt_huefte", STRAP, (-4.36, -2.64, -9.25), (-2.9, 2.64, -7.8))
