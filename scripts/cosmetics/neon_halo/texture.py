"""Neonröhre: heller Kern, kräftige Kanten; der Verlauf hängt nur davon ab, wie weit links oder rechts man ist."""
import math

STOPS = [(0.0, (255, 62, 165)), (0.5, (160, 92, 255)), (1.0, (46, 226, 255))]
SPALTEN = 4


def farbe(t, weiss=0.0):
    t = min(max(t, 0.0), 1.0)
    (a, ca), (b, cb) = (STOPS[0], STOPS[1]) if t <= 0.5 else (STOPS[1], STOPS[2])
    f = (t - a) / (b - a)
    return "#" + "".join(f"{round((x + (y - x) * f) * (1 - weiss) + 255 * weiss):02x}" for x, y in zip(ca, cb))


def segment(winkel, umgekehrt=False):
    """Vier Farbschritte über 30°, Zeilen: Kante, Kern, Kante."""
    ts = [0.5 + 0.5 * math.sin(math.radians(winkel - 15 + 30 * (i + 0.5) / SPALTEN)) for i in range(SPALTEN)]
    if umgekehrt:
        ts.reverse()
    kante, kern = "abcd", "ABCD"
    palette = {k: farbe(t) for k, t in zip(kante, ts)} | {k: farbe(t, 0.62) for k, t in zip(kern, ts)}
    return {"palette": palette, "rows": [kante, kern, kante], "fit": True}


TEXTURES, USE, COLORS = {}, {}, {}
for x in range(-90, 91, 30):
    n = f"{'m' if x < 0 else 'p'}{abs(x)}"
    TEXTURES[n] = segment(x)
    if abs(x) < 90:
        TEXTURES[n + "r"] = segment(x, True)
    for side, vor, rueck in (("v", n, n + "r"), ("h", n + "r", n)):
        if abs(x) == 90:
            if side == "h":
                continue
            vor = rueck = n
        USE[f"rohr_{side}_{n}"] = {"front": vor, "back": rueck, "top": vor, "bottom": vor}
        COLORS[f"rohr_{side}_{n}"] = farbe(0.5 + 0.5 * math.sin(math.radians(x)), 0.15)
