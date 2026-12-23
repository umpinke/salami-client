"""Bild auf der Unterseite: Sonnenuntergang über dem Meer, ein Verlauf vom Nachtviolett bis Gelb, glatt und ohne Schrift."""
import math

V = dict(zip("abcdefgh", ["#2b1b5a", "#4d2478", "#7d2c8a", "#b43a86", "#e14f74", "#f77a5c", "#fca45a", "#ffd07a"]))
V |= {"S": "#fff0b8", "T": "#ffdd8a", "n": "#1a2a5e", "m": "#24508c", "l": "#3f8fbf", "w": "#aee6ee"}
HOCH, BREIT = 30, 12
HORIZONT = 17


def pic(rows, pal):
    rows = list(rows)
    return {"palette": {k: v for k, v in pal.items() if any(k in r for r in rows)}, "rows": rows, "fit": True}


def bild():
    rows = []
    for y in range(HOCH):
        row = ""
        for x in range(BREIT):
            d = math.hypot(x - 5.5, (y - HORIZONT + 0.5))
            if y < HORIZONT:
                char = "abcdefgh"[min(7, int(y * 8 / HORIZONT))]
                if d < 4.8:
                    char = "S" if y < HORIZONT - 3 else "T"
            else:
                tief = y - HORIZONT
                char = "l" if tief < 2 else "m" if tief < 6 else "n"
                # Spiegelung der Sonne: Streifen, nach unten kürzer
                if tief % 2 == 0 and abs(x - 5.5) < 4.6 - tief * 0.42:
                    char = "T" if tief < 5 else "f" if tief < 9 else "d"
            row += char
        rows.append(row)
    for y, x in ((1, 2), (3, 9), (5, 3), (2, 6)):
        rows[y] = rows[y][:x] + "w" + rows[y][x + 1:]
    return rows


R = {"w": "#fffaf0", "m": "#f4ead8", "d": "#d6c8b0", "o": "#f77a5c", "k": "#8d8372"}
TEXTURES = {
    "bild": pic(bild(), V),
    "holz": pic(["abcab"], {"a": "#e6bb88", "b": "#c98f58", "c": "#e0566f"}),
    "metall": pic(["wmm", "mdm", "mmk"], {"w": "#e6eaf0", "m": "#aab1bd", "d": "#8a919e", "k": "#6d7481"}),
    "platte": pic(["mkmmkm", "mmmmmm", "mmddmm", "mmddmm", "mmmmmm", "mkmmkm"], {"m": "#aab1bd", "d": "#8a919e", "k": "#4c525e"}),
    "rolle": pic(["dmwwmd"], R),
    "nabe": pic(["mom", "oko", "mom"], R),
    "gurt": pic(["lmmmmd"], {"l": "#4a4f5c", "m": "#2b2e37", "d": "#1b1d24"}),
    "polster": pic(["hhhhhh", "hmmmmh", "hmhhmh", "hmmmmh", "hmhhmh", "hmmmmh", "hmhhmh", "hmmmmh", "hhhhhh"], {"h": "#474c58", "m": "#343843"}),
    "schnalle": pic(["wwwwwm", "wmkkmd", "wmkkmd", "mddddd"], {"w": "#dfe3ea", "m": "#aab1bd", "d": "#7d8492", "k": "#1b1d24"}),
}
USE = {
    "bild": {"back": "bild"},
    "holz": {"left": "holz", "right": "holz"},
    "platte": {"back": "platte"},
    "achse": {"back": "metall"},
    "rolle": {"back": "rolle", "front": "rolle", "top": "rolle", "bottom": "rolle"},
    "nabe": {"left": "nabe", "right": "nabe"},
    "gurt": {"front": "gurt"},
    "gurt_hinten": {"back": "gurt"},
    "schlaufe": {"back": "gurt"},
    "polster": {"front": "polster"},
    "schnalle": {"front": "schnalle"},
}
COLORS = {"bild_oben*": "#2b1b5a", "bild_unten*": "#1a2a5e", "holz_ende": "#d9a873"}
