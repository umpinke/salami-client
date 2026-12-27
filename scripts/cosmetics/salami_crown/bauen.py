"""Salami-Krone: goldene Krone mit Salamischeiben als Edelsteine und einer großen Scheibe als Kissen. → salami_crown/bauplan.json"""
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "bauplan"))
from gemeinsam import *
import bbbau, muster as M

m = bbbau.Model("salami_crown", "hats")
m.reference()
reif = lambda cols, rows: [[[GLANZ, GOLD, GOLD, GOLD, GOLD2, GOLD3][min(5, r * 6 // rows)]] * cols for r in range(rows)]
zacke = M.stripes([GOLD, GLANZ, GOLD, GOLD2], 1)
gold = {"all": reif, "up": GOLD, "down": GOLD3}
Y0, Y1, R, T = 31.0, 34.0, 4.7, 0.6
m.cube("reif_vorn", (-R, Y0, -R), (R, Y1, -R + T), gold, k=2)
m.cube("reif_hinten", (-R, Y0, R - T), (R, Y1, R), gold, k=2)
m.cube("reif_links", (R - T, Y0, -R + T), (R, Y1, R - T), gold, k=2)
m.cube("reif_rechts", (-R, Y0, -R + T), (-R + T, Y1, R - T), gold, k=2)
# Zacken: Ecken klein, Mitten groß, je Seite eine
for i, (x, z) in enumerate(((-R, -R), (R - 1.2, -R), (-R, R - 1.2), (R - 1.2, R - 1.2))):
    m.cube(f"ecke{i}", (x, Y1, z), (x + 1.2, Y1 + 1.8, z + 1.2), {"all": zacke, "up": GLANZ}, k=2)
    m.cube(f"kugel{i}", (x + 0.3, Y1 + 1.8, z + 0.3), (x + 0.9, Y1 + 2.4, z + 0.9), GLANZ)
for i, (a, b) in enumerate((((-1.0, -R), (1.0, -R + T)), ((-1.0, R - T), (1.0, R)), ((R - T, -1.0), (R, 1.0)), ((-R, -1.0), (-R + T, 1.0)))):
    m.cube(f"zacke{i}", (a[0], Y1, a[1]), (b[0], Y1 + 3.0, b[1]), {"all": zacke, "up": GLANZ}, k=2)
    cx, cz = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
    m.cube(f"spitze{i}", (cx - 0.4, Y1 + 3.0, cz - 0.4), (cx + 0.4, Y1 + 3.8, cz + 0.4), GLANZ)
scheibe = M.slice_disc(PELLE, FLEISCH, FETT, PFEFFER, seed=8, bg=GOLD)
m.cube("stein_vorn", (-1.25, 31.3, -R - 0.3), (1.25, 33.8, -R + 0.1), {"all": PELLE, "north": scheibe}, k=4)
m.cube("stein_hinten", (-1.0, 31.5, R - 0.1), (1.0, 33.5, R + 0.3), {"all": PELLE, "south": scheibe}, k=4)
m.cube("stein_links", (R - 0.1, 31.5, -1.0), (R + 0.3, 33.5, 1.0), {"all": PELLE, "east": scheibe}, k=4)  # +x zeigt nach Osten
m.cube("stein_rechts", (-R - 0.3, 31.5, -1.0), (-R + 0.1, 33.5, 1.0), {"all": PELLE, "west": scheibe}, k=4)
m.cube("kissen", (-R + T, 31.6, -R + T), (R - T, 33.4, R - T),
       {"all": PELLE, "up": M.slice_disc(PELLE, FLEISCH, FETT, PFEFFER, seed=9, bg=PELLE)}, k=2)
m.plan(os.path.dirname(os.path.abspath(__file__)))
