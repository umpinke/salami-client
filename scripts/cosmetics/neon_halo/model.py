"""Neonring: schwebendes Zwölfeck, leicht gekippt; Farbe läuft von rechts (Pink) über Violett nach links (Cyan)."""
import math

CENTER, TILT = (0.0, 0.3, 11.6), (9, -5, 0)
RADIUS, HALF = 5.0, 0.42  # Mitte der Röhre, halbe Dicke
VIOLETT = "#a565ff"


def build(h):
    c = h.hat("neon_halo", {"en_us": "Neon halo", "de_de": "Neonring"}, anchor="head", glow=True, bob=0.5)
    ring = h.pivot(c, CENTER, TILT, name="ring")
    for i in range(12):
        angle = i * 30  # 0 = vorn, 90 = links vom Spieler (+x); Außenseite ist immer die Vorderseite des Würfels
        t = HALF - 0.05 * (i % 2)  # Nachbarn verschieden dick, sonst flimmert die Ecke
        w = (RADIUS + t) * math.tan(math.radians(15))
        p = h.pivot(c, (0, 0, 0), (0, 0, angle), ring, name="richtung")
        x = angle if angle <= 90 else 180 - angle if angle <= 270 else angle - 360  # gespiegelt vorn/hinten
        side = "h" if 90 < angle < 270 else "v"
        h.box(c, VIOLETT, (-w, -RADIUS - t, -t), (w, -RADIUS + t, t), p, name=f"rohr_{side}_{'m' if x < 0 else 'p'}{abs(x)}")
