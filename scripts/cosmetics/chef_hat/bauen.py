"""Koch-Mütze: hohe weiße Toque mit Salami-Abzeichen. python3 bauen.py → chef_hat/bauplan.json"""
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "bauplan"))
from gemeinsam import *
import bbbau, muster as M

W1, W2, W3 = "#f7f3ea", "#e6dfd1", "#d4cbb9"
m = bbbau.Model("chef_hat", "hats")
m.reference()
g = m.group("muetze", origin=(0, 30, 0))
falten = M.stripes([W1, W1, W2, W3], width=1)
m.cube("band", (-4.6, 30.6, -4.6), (4.6, 33.6, 4.6), {"all": W1, "north": falten, "south": falten, "east": falten, "west": falten}, parent=g, k=2)
m.cube("rand", (-4.75, 30.2, -4.75), (4.75, 30.9, 4.75), {"all": FLEISCH, "north": M.stripes([FLEISCH, PELLE], 2), "south": M.stripes([FLEISCH, PELLE], 2),
       "east": M.stripes([FLEISCH, PELLE], 2), "west": M.stripes([FLEISCH, PELLE], 2)}, parent=g, k=2)
wolke = M.stripes([W1, W1, "#ffffff", W1, W2], 1)
# runder Bausch: je zwei überkreuzte Würfel statt eines Quaders, nach oben breiter und dann wieder schmaler
for i, (y0, y1, r, e) in enumerate(((33.6, 35.2, 5.2, 4.2), (35.2, 37.8, 5.9, 4.6), (37.8, 39.4, 5.3, 3.9), (39.4, 40.4, 3.9, 2.6))):
    m.cube(f"bausch{i}a", (-r, y0, -e), (r, y1, e), {"all": wolke, "down": W2}, parent=g, k=1)
    m.cube(f"bausch{i}b", (-e, y0, -r), (e, y1, r), {"all": wolke, "down": W2}, parent=g, k=1)
    q = round((r + e) / 2 + 0.1, 2)
    m.cube(f"bausch{i}c", (-q, y0, -q), (q, y1, q), {"all": wolke, "down": W2}, parent=g, k=1)
m.cube("spitze", (-1.8, 40.4, -1.8), (1.8, 41.2, 1.8), {"all": wolke}, parent=g, k=1)
m.cube("abzeichen", (-1.7, 30.7, -5.05), (1.7, 34.1, -4.55),
       {"all": PELLE, "north": M.slice_disc(PELLE, FLEISCH, FETT, PFEFFER, seed=5, bg=W1)}, parent=g, k=4)
m.plan(os.path.dirname(os.path.abspath(__file__)))
