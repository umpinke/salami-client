"""Sonnenbrille: Gläser laufen von fast Schwarz nach Rauchblau aus, eine schräge Glanzkante je Glas."""
G = {"0": "#0d0f16", "1": "#131722", "2": "#1a2030", "3": "#242d42", "4": "#313d58", "5": "#40506f", "g": "#465879", "w": "#86a0cb"}
F = {"h": "#3b3f4a", "m": "#1a1c22", "d": "#101116"}

# Ein Bild 16 × 9 über das ganze Glas, von vorn gesehen; der Glanz (ein breiter, weicher Streifen mit heller Kante) liegt bei beiden Gläsern gleich herum
FULL = [list(z * 16) for z in "001122345"]
for r in range(1, 7):
    for start, chars in ((9, "wggg"),):
        FULL[r][start - r:start - r + len(chars)] = chars
FULL = ["".join(r) for r in FULL]


def pic(pal, rows):
    return {"palette": {k: v for k, v in pal.items() if any(k in r for r in rows)}, "rows": rows, "fit": True}


TEXTURES = {
    "glas_a": pic(G, FULL[:6]), "glas_b": pic(G, [r[1:15] for r in FULL[6:8]]), "glas_c": pic(G, [FULL[8][3:13]]),
    "kante": pic(F, ["h", "m", "d"]),
    "buegel": pic(F, ["h", "m", "m"]),
}
USE = {
    "glas_a_*": {"front": "glas_a"}, "glas_b_*": {"front": "glas_b"}, "glas_c_*": {"front": "glas_c"},
    "oberkante": {"front": "kante"},
    "buegel*": {"left": "buegel", "right": "buegel"},
}
