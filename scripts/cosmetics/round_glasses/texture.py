"""Gebürstetes Silber mit Lichtkante."""
G = {"w": "#ffffff", "h": "#e3e8f0", "m": "#b4bcc9", "d": "#7f8898", "k": "#4d5462"}


def pic(rows, pal=G):
    return {"palette": {k: v for k, v in pal.items() if any(k in r for r in rows)}, "rows": rows, "fit": True}


TEXTURES = {
    "quer": pic(["h", "m", "d"]),
    "hoch": pic(["hmd"]),
    "buegel": pic(["hhmmmmhhmm", "mmddddmmdd"]),
    "scharnier": pic(["hmh", "mkm", "dmd"]),
}
USE = {
    "draht": {"front": "quer", "back": "quer"},
    "draht_hoch": {"front": "hoch", "back": "hoch"},
    "buegel": {"left": "buegel", "right": "buegel"},
    "scharnier": {"left": "scharnier", "right": "scharnier"},
}
