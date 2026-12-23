"""Verlauf vom Fuß (Pink) über Violett zur Spitze (Cyan), heller Kern; Reif matt mit feiner Lichtkante."""
STOPS = [(255, 62, 165), (160, 92, 255), (46, 226, 255)]
N = 9


def farbe(t, weiss=0.0):
    i, f = (0, t * 2) if t <= 0.5 else (1, t * 2 - 1)
    return "#" + "".join(f"{round((x + (y - x) * f) * (1 - weiss) + 255 * weiss):02x}" for x, y in zip(STOPS[i], STOPS[i + 1]))


KANTE, KERN = "abcdefghi", "ABCDEFGHI"  # a = Spitze
PAL = {k: farbe(1 - i / (N - 1)) for i, k in enumerate(KANTE)} | {k: farbe(1 - i / (N - 1), 0.62) for i, k in enumerate(KERN)}
REIF = {"l": "#4a4a57", "m": "#2a2a33", "d": "#1b1b22"}

TEXTURES = {
    "leer": {"palette": {"a": "#a05cff"}, "rows": ["."], "fit": True},
    "schraeg": {"palette": PAL, "rows": [k + K + k for k, K in zip(KANTE, KERN)], "fit": True},
    "unten": {"palette": {"i": PAL["i"], "I": PAL["I"]}, "rows": ["i", "I", "i"], "fit": True},
    "spitze": {"palette": {"a": PAL["a"], "A": PAL["A"]}, "rows": ["aaa", "aAa", "aaa"], "fit": True},
    "reif_oben": {"palette": REIF, "rows": ["l", "m", "d"], "fit": True},
    "reif_seite": {"palette": REIF, "rows": ["lmd"], "fit": True},
}
USE = {
    "rohr_schraeg": {"all": "schraeg", "top": "leer", "bottom": "leer"},
    "rohr_unten": {"front": "unten", "back": "unten", "top": "unten", "bottom": "unten"},
    "ecke_oben": {"front": "spitze", "back": "spitze"},
    "reif_oben": {"top": "reif_oben"},
    "reif_seite": {"left": "reif_seite", "right": "reif_seite"},
}
COLORS = {"rohr_schraeg": farbe(0.5, 0.15), "rohr_unten": farbe(0, 0.15), "ecke_oben": farbe(1, 0.25), "reif_*": "#2a2a33", "reif_ende": "#1b1b22"}
