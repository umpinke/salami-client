"""Klingen: oben schwarz, nach unten violett, eine Schneide glüht von Violett bis Türkis; im Gestein ein leuchtender Riss."""

KERN = ["#0d0920", "#130d2c", "#1b123c", "#26184f", "#342066", "#452a82"]
GRAT = ["#1c1440", "#281a56", "#37226f", "#4a2e8f", "#603cb2", "#7a4dd6"]
SCHNEIDE = ["#5a35b8", "#6b46d8", "#6f6cf0", "#62a0f4", "#55c6ee", "#4fe3e0"]
PAL = dict(zip("abcdef", KERN)) | dict(zip("ABCDEF", GRAT)) | dict(zip("123456", SCHNEIDE)) | {"w": "#c4fff6", "k": "#100b22", "s": "#1b1530", "h": "#2c2349"}


def tex(rows):
    used = set("".join(rows))
    return {"palette": {k: v for k, v in PAL.items() if k in used}, "rows": rows, "fit": True}


def spiegel(rows):
    return [r[::-1] for r in rows]


KLINGE = [f"{k}{k}{k}{k}{g}{g}{g}{s}" for k, g, s in zip("abcdef", "ABCDEF", "123456")]
# Spitze über Eck: die beiden äußeren Kanten glühen, die äußerste Ecke ist am hellsten
N = 5
SPITZE = ["".join("w" if r == s == N - 1 else "6" if N - 1 in (r, s) else "F" if s > r else "f" for s in range(N)) for r in range(N)]
SPITZE_R = ["".join(z) for z in zip(*SPITZE)]
RISS = ["shhkhs", "sh4khs", "s5kkhs", "sk4khs", "skk5hs", "shk4hs", "sh5khs", "s4kkhs", "sk5khs", "shk4hs", "shhkhs", "shhhhs"]
TEXTURES = {
    "klinge": tex(KLINGE), "klinge_m": tex(spiegel(KLINGE)),
    "spitze": tex(SPITZE), "spitze_m": tex(spiegel(SPITZE)), "spitze_r": tex(SPITZE_R), "spitze_rm": tex(spiegel(SPITZE_R)),
    "kante": tex(list("123456")), "kern": tex(list("abcdef")), "glut": tex(["6"]),
    "riss": tex(RISS), "riss_m": tex(spiegel(RISS)),
    "splitter": tex(["65", "43"]),
}
USE = {
    # links zeigt die Schneide (+x) nach außen, rechts spiegelbildlich
    "klinge_l": {"front": "klinge", "back": "klinge_m", "left": "kante", "right": "kern"},
    "klinge_r": {"front": "klinge_m", "back": "klinge", "right": "kante", "left": "kern"},
    "spitze_l": {"all": "glut", "front": "spitze", "back": "spitze_m"},
    "spitze_r": {"all": "glut", "front": "spitze_r", "back": "spitze_rm"},
    "arm_l": {"front": "riss", "back": "riss_m"},
    "arm_r": {"front": "riss_m", "back": "riss"},
    "kralle_*": {f: "kern" for f in ("front", "back", "left", "right")},
    "splitter": {f: "splitter" for f in ("front", "back", "left", "right")},
}
