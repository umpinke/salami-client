"""Griffbrett mit Bünden und Perlpunkten, Saiten, Chrom; der Ledergurt mit heller Ziernaht."""


def pic(rows, pal):
    rows = list(rows)
    return {"palette": {k: v for k, v in pal.items() if any(k in r for r in rows)}, "rows": rows, "fit": True}


def griffbrett():
    frets = (0, 3, 6, 9, 12, 15, 17, 19, 21, 23, 25, 27, 29, 31)
    return ["ffff" if r in frets else "dppd" if r in (7, 13, 18, 22) else "hddd" for r in range(32)]


H = {"f": "#cfd4dc", "d": "#3a2a24", "h": "#4e3a31", "p": "#f4f6fa"}
C = {"w": "#ffffff", "h": "#e2e6ed", "m": "#c4cad5", "d": "#8f97a5", "k": "#3a3f4a"}
TEXTURES = {
    "leer": {"palette": {"b": "#000000"}, "rows": ["."], "fit": True},
    "griffbrett": pic(griffbrett(), H),
    "saiten": pic(["s.s.s.s"], {"s": "#e8ecf2"}),
    "chrom": pic(["wh", "md"], C),
    "tonabnehmer": pic(["kkkkkkk", "kwkwkwk", "kkkkkkk"], {"k": "#15171d", "w": "#aeb5c2"}),
    "steg": pic(["hkhkhkh", "mdmdmdm"], C),
    "hals": pic(["hmmd"], {"h": "#edcd9d", "m": "#d9b27c", "d": "#b98d57"}),
    "gurt": pic(["drcrrrrrrcrd"], {"d": "#2b1e19", "r": "#4a352b", "c": "#c9d3e2"}),
    "schnalle": pic(["whhm", "hkkd", "mddd"], C),
}
USE = {
    "griffbrett": {"back": "griffbrett"},
    "saiten": {"all": "leer", "back": "saiten"},
    "mechanik": {"back": "chrom"},
    "rahmen": {"back": "chrom"},
    "regler": {"back": "chrom"},
    "tonabnehmer": {"back": "tonabnehmer"},
    "steg": {"back": "steg"},
    "hals": {"left": "hals", "right": "hals"},
    "gurt": {"front": "gurt"},
    "gurt_rueck": {"back": "gurt"},
    "gurt_schnalle": {"front": "schnalle"},
}
