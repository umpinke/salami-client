"""Pizzastück-Kumpel: ein Stück Salamipizza mit Gesicht, das auf der Schulter mitwippt. → pizza_buddy/bauplan.json"""
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "bauplan"))
from gemeinsam import *
import bbbau, muster as M

KAESE, KAESE2, KAESE3 = "#f3c447", "#e3a42b", "#fbe28c"
SOSSE, TEIG, KRUSTE, KRUSTE2 = "#c8402e", "#e8bd73", "#c98a3d", "#a96a2a"
AUGE, WEISS, WANGE = "#2a1512", "#ffffff", "#f08a7a"
CX, K, Z = -6.5, 2, 0.8          # Mitte des Kumpels, Bildpunkte je Pixel, halbe Dicke
TOP = 35.0                        # Oberkante der Kruste

def front(gx, gy):
    """Vorderseite als ein Bild (gx, gy in Bildpunkten ab links oben, von vorn gesehen)."""
    x, y = gx / K, gy / K
    if 2.4 <= y < 3.4 and (2.6 <= x < 3.6 or 5.0 <= x < 6.0):
        return WEISS if (y < 2.9 and (2.6 <= x < 3.1 or 5.0 <= x < 5.5)) else AUGE
    if 3.6 <= y < 4.1 and (1.8 <= x < 2.4 or 6.2 <= x < 6.8):
        return WANGE
    if (3.8 <= y < 4.3 and 3.6 <= x < 5.0) or (3.4 <= y < 3.9 and (3.1 <= x < 3.6 or 5.0 <= x < 5.5)):
        return AUGE
    h = (gx * 73856093 ^ gy * 19349663) % 100
    return KAESE2 if h < 12 else (KAESE3 if h < 18 else KAESE)

def face_of(x1, y1):
    return M.plane(front, (4.3 - (x1 - CX)), TOP - y1, K)

def side(front_first):
    cols_ = [KAESE, SOSSE, TEIG, TEIG]
    return lambda cols, rows: [[(cols_ if front_first else cols_[::-1])[min(c, 3)] for c in range(cols)] for _ in range(rows)]

m = bbbau.Model("pizza_buddy", "buddies")
kruste = M.speckle(KRUSTE, [KRUSTE2, TEIG], 0.2, seed=11, size=6)
m.cube("kruste", (CX - 4.3, TOP - 2.0, -1.1), (CX + 4.3, TOP, 1.1), {"all": kruste, "down": TEIG}, k=K)
y = TOP - 2.0
for i, (half, height) in enumerate(((3.8, 2.4), (3.0, 2.2), (2.1, 1.8), (1.2, 1.0))):
    x0, x1, y0 = CX - half, CX + half, y - height
    m.cube(f"stueck{i}", (x0, y0, -Z), (x1, y, Z),
           {"north": face_of(x1, y), "south": TEIG, "west": side(True), "east": side(False), "up": KAESE, "down": TEIG}, k=K)
    y = y0
for i, (gx, gy) in enumerate(((2.7, 5.4), (5.9, 5.6), (4.3, 7.4))):
    x = CX + 4.3 - gx
    m.cube(f"salami{i}", (x - 0.8, TOP - gy - 0.8, -Z - 0.25), (x + 0.8, TOP - gy + 0.8, -Z + 0.1),
           {"all": PELLE, "north": M.slice_disc(PELLE, FLEISCH, FETT, PFEFFER, seed=20 + i, bg=KAESE)}, k=5)
m.cube("basilikum", (CX - 1.9, TOP - 3.0 - 2.6, -Z - 0.15), (CX - 1.1, TOP - 3.0 - 2.0, -Z + 0.1), "#4f8a3a")
for sx in (-1, 1):
    m.cube(f"bein{sx}", (CX + sx * 0.7 - 0.35, 25.0, -0.35), (CX + sx * 0.7 + 0.35, y + 0.1, 0.35), TEIG)
    m.cube(f"schuh{sx}", (CX + sx * 0.7 - 0.5, 25.0, -0.6), (CX + sx * 0.7 + 0.5, 25.45, 0.45), DUNKEL)
m.cube("arm_l", (CX + 3.5, 30.2, -0.35), (CX + 4.9, 30.9, 0.35), TEIG)
g = m.group("winken", origin=(CX - 3.6, 30.6, 0), rotation=(0, 0, -50))
m.cube("arm_r", (CX - 5.2, 30.25, -0.35), (CX - 3.5, 30.95, 0.35), TEIG, parent=g)
m.plan(os.path.dirname(os.path.abspath(__file__)))
