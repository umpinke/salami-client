"""Salamikette: Schnurgürtel mit vier baumelnden Mini-Salamis (wie in der Feinkosttheke). → salami_chain/bauplan.json"""
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "bauplan"))
from gemeinsam import *
import bbbau, muster as M

m = bbbau.Model("salami_chain", "belts")
m.reference()
schnur = M.rope(SCHNUR, SCHNUR2)
m.cube("guertel", (-4.35, 12.4, -2.35), (4.35, 13.6, 2.35), {"all": schnur, "up": SCHNUR2, "down": SCHNUR2}, k=2)
m.cube("knoten", (-2.7, 11.9, -2.8), (-1.3, 14.0, -2.3), {"all": schnur}, k=2)
m.cube("ende1", (-2.6, 10.3, -2.7), (-2.1, 11.9, -2.35), {"all": schnur}, k=2)
m.cube("ende2", (-1.9, 10.8, -2.7), (-1.4, 11.9, -2.35), {"all": schnur}, k=2)

# dunkle Pelle mit feinem weißem Edelschimmel, alle 8 Bildpunkte ein Schnurring
P1, P2 = "#8f3a31", "#a5483e"
grund = M.speckle(P1, [SCHIMMEL, P2, P2], 0.1, seed=7, size=8)(8, 8)
netz = [[SCHNUR2] * 8 if r == 0 else grund[r] for r in range(8)]
pelle = lambda cols, rows: [[netz[r % 6][c % 6] for c in range(cols)] for r in range(rows)]
for name, (px, pz, length) in {"wurst_rechts": (4.8, -0.9, 5.2), "wurst_rechts2": (4.8, 1.1, 3.8),
                               "wurst_links": (-4.8, 0.0, 4.6), "wurst_hinten": (1.7, 2.8, 4.0)}.items():
    g = m.group(name, origin=(px, 13.0, pz))
    m.cube("faden", (px - 0.2, 10.6, pz - 0.2), (px + 0.2, 13.0, pz + 0.2), SCHNUR2, parent=g)
    m.cube("zipfel", (px - 0.35, 10.0, pz - 0.35), (px + 0.35, 10.7, pz + 0.35), SCHNUR2, parent=g)
    top, bottom = 10.1, 10.1 - length
    m.cube("wurst_a", (px - 1.0, bottom + 0.6, pz - 0.67), (px + 1.0, top - 0.5, pz + 0.67), {"all": pelle, "up": P1, "down": P1}, parent=g, k=3)
    m.cube("wurst_b", (px - 0.67, bottom + 0.6, pz - 1.0), (px + 0.67, top - 0.5, pz + 1.0), {"all": pelle, "up": P1, "down": P1}, parent=g, k=3)
    m.cube("kappe_o", (px - 0.7, top - 0.5, pz - 0.7), (px + 0.7, top, pz + 0.7), P1, parent=g)
    m.cube("kappe_u", (px - 0.7, bottom + 0.15, pz - 0.7), (px + 0.7, bottom + 0.6, pz + 0.7), P1, parent=g)
    m.cube("ende", (px - 0.3, bottom - 0.15, pz - 0.3), (px + 0.3, bottom + 0.15, pz + 0.3), SCHNUR2, parent=g)
m.plan(os.path.dirname(os.path.abspath(__file__)))
