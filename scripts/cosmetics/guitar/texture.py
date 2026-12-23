"""Lack im Verlauf von Azur in der Mitte zu Nachtblau am Rand, helle Einfassung, perlweißes Schlagbrett, gewebter Gurt."""
import importlib.util
import math
import os

spec = importlib.util.spec_from_file_location("guitar_form", os.path.join(os.path.dirname(os.path.abspath(__file__)), "form.py"))
form = importlib.util.module_from_spec(spec)
spec.loader.exec_module(form)

L = {"1": "#6cc7ff", "2": "#3ea2f2", "3": "#2a7bd8", "4": "#1f57b3", "5": "#183b85", "6": "#122758", "b": "#dfe8f2", "p": "#eef1f6", "q": "#cfd6e2"}


def pic(rows, pal=L):
    rows = list(rows)
    return {"palette": {k: v for k, v in pal.items() if any(k in r for r in rows)}, "rows": rows, "fit": True}


def decke():
    """Von hinten gesehen (Spalten laufen nach −x)."""
    mask = [[False] * form.COLS for _ in range(form.ROWS)]
    for *_, r0, r1, a, b in form.runs():
        for r in range(r0, r1):
            for i in range(a, b):
                mask[r][i] = True

    def on(r, i):
        return 0 <= r < form.ROWS and 0 <= i < form.COLS and mask[r][i]

    rows = []
    for r in range(form.ROWS):
        row = ""
        for i in range(form.COLS):
            x, z = form.X0 + (i + 0.5) * form.CELL, form.Z1 - (r + 0.5) * form.CELL
            if not on(r, i):
                row += "."
                continue
            if not all(on(r + a, i + b) for a, b in ((0, 1), (0, -1), (1, 0), (-1, 0))):
                row += "b"
                continue
            edge = min((math.hypot(a, b) for a in range(-6, 7) for b in range(-6, 7) if not on(r + a, i + b)), default=9)
            d = math.hypot(x / 1.05, (z + 0.6) / 1.35)
            char = str(min(6, 1 + int(d * 2.1))) if edge > 1.5 else "6"
            # Schlagbrett: schmale Welle auf der Seite der Regler
            if edge > 2.2 and -2.45 < z < 1.6 and x > 0.55 + 0.35 * math.sin(z * 1.4):
                char = "q" if edge < 3.1 else "p"
            row += char
        rows.append(row[::-1])
    return rows


def griffbrett():
    frets = (0, 3, 6, 9, 12, 15, 17, 19, 21, 23, 25, 27, 29, 31)
    return ["ffff" if r in frets else "dppd" if r in (7, 13, 18, 22) else "hddd" for r in range(32)]


H = {"f": "#cfd4dc", "d": "#4a3226", "h": "#5d4233", "p": "#f4f6fa"}
C = {"w": "#ffffff", "h": "#e2e6ed", "m": "#c4cad5", "d": "#8f97a5", "k": "#3a3f4a"}
TEXTURES = {
    "decke": pic(decke()),
    "leer": {"palette": {"b": "#000000"}, "rows": ["."], "fit": True},
    "kante": pic(["545"]),
    "griffbrett": pic(griffbrett(), H),
    "saiten": pic(["s.s.s.s"], {"s": "#e8ecf2"}),
    "chrom": pic(["wh", "md"], C),
    "tonabnehmer": pic(["kkkkkkk", "kwkwkwk", "kkkkkkk"], {"k": "#15171d", "w": "#aeb5c2"}),
    "steg": pic(["hkhkhkh", "mdmdmdm"], C),
    "hals": pic(["hmmd"], {"h": "#edcd9d", "m": "#d9b27c", "d": "#b98d57"}),
    "gurt": pic(["lrrrrl", "lrccrl", "lcrrcl", "lrccrl"] * 6, {"l": "#8b6a4e", "r": "#4a332a", "c": "#e0b872"}),
    "schnalle": pic(["whhm", "hkkd", "mddd"], C),
}
USE = {
    "decke": {"all": "leer", "back": "decke"},
    "korpus": {"left": "kante", "right": "kante"},
    "griffbrett": {"back": "griffbrett"},
    "saiten": {"all": "leer", "back": "saiten"},
    "mechanik": {"back": "chrom"},
    "rahmen": {"back": "chrom"},
    "regler": {"back": "chrom"},
    "tonabnehmer": {"back": "tonabnehmer"},
    "steg": {"back": "steg"},
    "steg_platte": {"back": "chrom"},
    "hals": {"left": "hals", "right": "hals"},
    "gurt": {"front": "gurt"},
    "gurt_rueck": {"back": "gurt"},
    "gurt_schnalle": {"front": "schnalle"},
}
