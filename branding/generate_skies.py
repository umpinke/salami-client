#!/usr/bin/env python3
"""Malt die Himmel für das Modul „Eigener Himmel“ (CustomSkyModule).

Jeder Himmel ist eine Funktion der Blickrichtung. Daraus entstehen die sechs Seiten eines Würfels –
weil benachbarte Seiten dieselbe Funktion abtasten, gibt es keine Nähte. Ein Bild enthält die Seiten
in drei Spalten und zwei Zeilen: oben Norden, Osten, Süden, unten Westen, oben, unten (dieselbe
Reihenfolge und Ausrichtung wie in render/SkyBox.java).

    python3 branding/generate_skies.py            # Texturen in die Mod schreiben
    python3 branding/generate_skies.py --preview DIR   # zusätzlich Vorschaubilder (Blick in die Welt)
"""
import argparse
import json
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "mod/src/main/resources/assets/salami/textures/sky"
FACE = 512
SUPER = 2  # gerechnet in doppelter Größe, dann verkleinert (glatte Kanten)

# je Seite: Mitte, rechts, oben – von innen gesehen (wie SkyBox.FACES)
FACES = [
    ((0, 0, -1), (1, 0, 0), (0, 1, 0)),
    ((1, 0, 0), (0, 0, 1), (0, 1, 0)),
    ((0, 0, 1), (-1, 0, 0), (0, 1, 0)),
    ((-1, 0, 0), (0, 0, -1), (0, 1, 0)),
    ((0, 1, 0), (1, 0, 0), (0, 0, 1)),
    ((0, -1, 0), (1, 0, 0), (0, 0, -1)),
]


# --- Rauschen -------------------------------------------------------------------------------

def _hash(ix, iy, iz, seed):
    h = (ix.astype(np.uint32) * np.uint32(0x8DA6B343)) ^ (iy.astype(np.uint32) * np.uint32(0xD8163841)) \
        ^ (iz.astype(np.uint32) * np.uint32(0xCB1AB31F)) ^ np.uint32((int(seed) * 0x9E3779B1) & 0xFFFFFFFF)
    h ^= h >> np.uint32(13)
    h *= np.uint32(0x5BD1E995)
    h ^= h >> np.uint32(15)
    h *= np.uint32(0x27D4EB2F)
    h ^= h >> np.uint32(16)
    return h.astype(np.float32) / np.float32(4294967296.0)


def noise(x, y, z, seed=0):
    """Weiches Rauschen 0..1 an beliebigen Punkten im Raum."""
    x0, y0, z0 = np.floor(x), np.floor(y), np.floor(z)
    fx, fy, fz = (x - x0).astype(np.float32), (y - y0).astype(np.float32), (z - z0).astype(np.float32)
    fx, fy, fz = (f * f * f * (f * (f * 6 - 15) + 10) for f in (fx, fy, fz))
    ix, iy, iz = x0.astype(np.int64), y0.astype(np.int64), z0.astype(np.int64)
    result = 0
    for dz in (0, 1):
        wz = fz if dz else 1 - fz
        for dy in (0, 1):
            wy = fy if dy else 1 - fy
            for dx in (0, 1):
                wx = fx if dx else 1 - fx
                result = result + _hash(ix + dx, iy + dy, iz + dz, seed) * wx * wy * wz
    return result


def fbm(x, y, z, octaves=5, seed=0, gain=0.5, lacunarity=2.03):
    total, amplitude, norm = 0, 1.0, 0.0
    for i in range(octaves):
        total = total + noise(x, y, z, seed + i * 17) * amplitude
        norm += amplitude
        amplitude *= gain
        x, y, z = x * lacunarity + 11.3, y * lacunarity + 5.7, z * lacunarity + 3.1
    return total / norm


def smooth(lo, hi, v):
    t = np.clip((v - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    a, b = np.asarray(a, np.float32), np.asarray(b, np.float32)
    return a + (b - a) * t[..., None]


def ramp(t, stops):
    """Farbverlauf: stops = [(Stelle, (r, g, b)), …], aufsteigend."""
    out = np.zeros(t.shape + (3,), np.float32) + np.asarray(stops[0][1], np.float32)
    for (p0, c0), (p1, c1) in zip(stops, stops[1:]):
        out = np.where((t >= p0)[..., None], mix(c0, c1, smooth(p0, p1, t)), out)
    return out


# --- Bausteine ------------------------------------------------------------------------------

def gradient(d, zenith, middle, horizon, ground):
    y = d[..., 1]
    up = np.clip(y, 0, 1)
    sky = ramp(1 - up, [(0.0, zenith), (0.62, middle), (1.0, horizon)])
    return np.where((y < 0)[..., None], mix(horizon, ground, smooth(0.0, 0.45, -y)), sky)


def cloud_plane(d, scale):
    """Punkt, an dem der Blick eine Wolkendecke trifft – Wolken werden zum Horizont hin flach und klein."""
    y = np.maximum(d[..., 1], 0) + 0.11
    return d[..., 0] / y * scale, d[..., 2] / y * scale


def clouds(d, color, *, seed, scale=1.3, cover=0.5, soft=0.22, light=(1, 1, 1), shadow=(0.62, 0.68, 0.8), stretch=1.0,
           amount=1.0, warp=0.7):
    qx, qz = cloud_plane(d, scale)
    qx = qx * stretch
    bend = fbm(qx * 0.5, qz * 0.5, 3.0, 3, seed + 90) - 0.5
    x, z = qx + bend * warp, qz - bend * warp
    # große Haufen, deren Rand von feinem Rauschen ausgefranst wird
    heap = fbm(x * 0.55, z * 0.55, 0.0, 4, seed)
    detail = fbm(x * 2.2, z * 2.2, 1.7, 5, seed + 23)
    density = heap * 0.72 + detail * 0.28
    higher = fbm((x + 0.22) * 0.55, (z + 0.16) * 0.55, 0.3, 3, seed) * 0.72 + detail * 0.28
    shape = smooth(cover, cover + soft, density)
    # dicke Stellen und die Unterseite sind schattig, der Rand leuchtet
    shade = smooth(-0.015, 0.07, density - higher) * 0.5 + smooth(cover + soft, cover + soft * 3.0, density) * 0.5
    cloud = mix(light, shadow, np.clip(shade, 0, 1))
    alpha = shape * smooth(0.0, 0.16, d[..., 1]) * amount
    return color + (cloud - color) * alpha[..., None]


def star_field(d, count, seed, *, size=1.0, tint=True):
    """Sterne als kleine weiche Punkte; die hellsten bekommen einen Schein."""
    rng = np.random.default_rng(seed)
    points = rng.normal(size=(count, 3)).astype(np.float32)
    points /= np.linalg.norm(points, axis=1, keepdims=True)
    brightness = rng.pareto(2.2, count).astype(np.float32) * 0.22 + 0.08
    colors = np.ones((count, 3), np.float32)
    if tint:
        warm = rng.random(count).astype(np.float32)
        colors = np.stack([0.82 + 0.18 * warm, 0.86 + 0.1 * np.abs(warm - 0.5), 1.0 - 0.25 * warm], axis=1)
    out = np.zeros(d.shape, np.float32)
    flat_d = d.reshape(-1, 3)
    flat = out.reshape(-1, 3)
    n = int(round(np.sqrt(flat_d.shape[0] / 6)))
    # je Würfelseite nur die Sterne, die dort liegen (mit Rand), in ein kleines Fenster zeichnen
    for face in range(6):
        centre, right, up = (np.asarray(v, np.float32) for v in FACES[face])
        along = points @ centre
        visible = along > 0.5
        sx = (points[visible] @ right) / along[visible]
        sy = (points[visible] @ up) / along[visible]
        keep = (np.abs(sx) < 1.04) & (np.abs(sy) < 1.04)
        sx, sy = sx[keep], sy[keep]
        b, c = brightness[visible][keep], colors[visible][keep]
        img = flat[face * n * n:(face + 1) * n * n].reshape(n, n, 3)
        for x, y, bi, ci in zip(sx, sy, b, c):
            radius_px = size * (0.7 + min(bi, 1.5) * 0.6) * SUPER
            window = int(np.ceil(radius_px * 4))
            cx, cy = (x + 1) / 2 * n - 0.5, (1 - y) / 2 * n - 0.5
            x0, x1 = max(int(cx) - window, 0), min(int(cx) + window + 2, n)
            y0, y1 = max(int(cy) - window, 0), min(int(cy) + window + 2, n)
            if x0 >= x1 or y0 >= y1:
                continue
            gx, gy = np.meshgrid(np.arange(x0, x1) - cx, np.arange(y0, y1) - cy)
            r2 = (gx * gx + gy * gy) / (radius_px * radius_px)
            glow = np.exp(-r2 * 2.2) * min(bi, 1.6) + np.exp(-r2 * 0.35) * max(bi - 0.6, 0) * 0.05
            img[y0:y1, x0:x1] += glow[..., None] * ci
    return out


def band(d, normal, width):
    """Helligkeit eines Bands quer über den Himmel (Milchstraße)."""
    n = np.asarray(normal, np.float32)
    n /= np.linalg.norm(n)
    return np.exp(-((d @ n) / width) ** 2)


def milky_way(d, color, normal, seed, strength=1.0, tint=((0.55, 0.62, 0.95), (1.0, 0.82, 0.7))):
    b = band(d, normal, 0.33)
    x, y, z = d[..., 0] * 3.2, d[..., 1] * 3.2, d[..., 2] * 3.2
    dust = fbm(x, y, z, 6, seed)
    lanes = smooth(0.42, 0.62, fbm(x * 1.7, y * 1.7, z * 1.7, 5, seed + 40))
    glow = b * (0.35 + dust * 1.1) * (1 - lanes * 0.75) * strength
    core = band(d, normal, 0.12) * dust
    tone = mix(tint[0], tint[1], np.clip(core * 1.5, 0, 1))
    return color + tone * (glow * 0.42)[..., None]


def aurora(d, color, seed, tones, strength=1.0):
    """Vorhänge aus Licht: dünne geschwungene Linien am Himmel, über viele Höhen aufsummiert."""
    full = d
    n = int(round(np.sqrt(d.shape[0] / 6)))
    cube = d.shape[0] == 6 * n * n and n % SUPER == 0
    if cube:  # weiche Formen: in der Zielgröße rechnen (ein Viertel der Arbeit)
        d = d.reshape(6, n, n, 3)[:, SUPER // 2::SUPER, SUPER // 2::SUPER].reshape(-1, 3)
    y = np.maximum(d[..., 1], 0.0) + 0.06
    total = np.zeros(d.shape, np.float32)
    steps = 40
    # jeder Bildpunkt beginnt etwas versetzt – sonst sieht man die einzelnen Höhen als Streifen
    jitter = _hash((d[..., 0] * 4096).astype(np.int64), (d[..., 1] * 4096).astype(np.int64), (d[..., 2] * 4096).astype(np.int64), seed)
    for k in range(steps):
        t = (k + jitter) / steps
        height = 1.0 + t * 1.5
        qx, qz = d[..., 0] / y * height * 0.42, d[..., 2] / y * height * 0.42
        wave = fbm(qx * 0.7, qz * 0.7, 1.0, 2, seed + 5) * 2.4
        line = 1 - np.abs(2 * noise(qx * 0.9 + wave, qz * 0.9 - wave, 7.0, seed) - 1)
        sheet = line ** 10
        rays = 0.4 + 0.6 * noise(qx * 7, qz * 7, 2.0, seed + 9)
        fade = np.exp(-t * 2.6) * (1 - np.exp(-t * 12))
        tone = np.asarray(tones[0], np.float32) * (1 - t)[..., None] + np.asarray(tones[1], np.float32) * t[..., None]
        total += (sheet * rays * fade)[..., None] * tone
    total *= 26.0 / steps * 0.8 * strength * smooth(0.02, 0.3, d[..., 1])[..., None]
    if cube:
        m = n // SUPER
        total = total.reshape(6, m, m, 3).repeat(SUPER, axis=1).repeat(SUPER, axis=2).reshape(-1, 3)
    return color + total


def nebula(d, color, seed, tones, strength=1.0, scale=1.6):
    x, y, z = d[..., 0] * scale, d[..., 1] * scale, d[..., 2] * scale
    warp = fbm(x, y, z, 4, seed + 70) - 0.5
    a = fbm(x + warp * 2.2, y + warp * 2.2, z - warp * 2.2, 6, seed)
    b = fbm(x * 1.4 - warp * 1.8 + 4, y * 1.4 + 9, z * 1.4 + warp * 1.8, 6, seed + 31)
    c = fbm(x * 0.8 + 13, y * 0.8 - warp * 1.5, z * 0.8 + 2, 5, seed + 57)
    out = color
    for value, tone, lo in ((a, tones[0], 0.5), (b, tones[1], 0.52), (c, tones[2], 0.54)):
        cloud = smooth(lo, lo + 0.3, value) ** 1.5
        out = out + np.asarray(tone, np.float32) * (cloud * strength)[..., None]
    dark = smooth(0.5, 0.68, fbm(x * 2.4 + 7, y * 2.4, z * 2.4 - 3, 5, seed + 88))
    return out * (1 - dark * 0.45)[..., None]


def planet(d, color, centre, radius, tone, light, *, alpha=1.0, ring=None):
    """Planet oder Mond als Kugel mit Schattenseite; optional mit Ring."""
    c = np.asarray(centre, np.float32)
    c /= np.linalg.norm(c)
    cos = d @ c
    angle = np.arccos(np.clip(cos, -1, 1))
    # Ebene quer zum Blick auf den Planeten
    side = np.cross(c, (0, 1, 0))
    side /= np.linalg.norm(side)
    upward = np.cross(side, c)
    px, py = (d @ side) / radius, (d @ upward) / radius
    r = np.sqrt(px * px + py * py)
    inside = smooth(1.0, 0.985, r) * (cos > 0)
    pz = np.sqrt(np.clip(1 - r * r, 0, 1))
    l = np.asarray(light, np.float32)
    l /= np.linalg.norm(l)
    lit = np.clip(px * l[0] + py * l[1] + pz * l[2], 0, 1)
    bands = 0.82 + 0.18 * np.sin(py * 9 + fbm(px * 2, py * 7, 1.0, 3, 5) * 5)
    body = np.asarray(tone, np.float32) * (0.1 + 0.9 * lit ** 0.8)[..., None] * bands[..., None]
    if alpha < 1:  # am Tag: blass wie der Mond am hellen Himmel – die Schattenseite verschwindet im Blau
        out = color + (np.asarray(tone, np.float32) - color) * (inside * alpha * lit ** 0.7 * bands)[..., None]
    else:
        out = color + (body - color) * inside[..., None]
    halo = np.exp(-np.clip(angle / radius - 1, 0, None) * 5) * (cos > 0) * 0.16 * alpha
    out = out + np.asarray(tone, np.float32) * (halo * (1 - inside))[..., None]
    if ring:
        tilt, inner, outer, ring_tone = ring
        ry = py / tilt
        rr = np.sqrt(px * px + ry * ry)
        stripes = 0.72 + 0.28 * np.sin(rr * 21)
        in_ring = smooth(inner, inner + 0.06, rr) * smooth(outer, outer - 0.06, rr) * stripes * (cos > 0)
        behind = (py > 0) & (r < 1)  # der hintere Teil des Rings liegt hinter dem Planeten
        in_ring = np.where(behind, 0, in_ring)
        out = out + (np.asarray(ring_tone, np.float32) - out) * (in_ring * 0.85 * alpha)[..., None]
    return out


def horizon_glow(d, color, tone, height=0.22, strength=0.6):
    glow = np.exp(-np.abs(d[..., 1]) / height) * strength
    return color + np.asarray(tone, np.float32) * glow[..., None]


def night_ground(d, color, ground):
    """Unter dem Horizont wird es ruhig dunkel (dort sieht man selten hin)."""
    return np.where((d[..., 1] < 0)[..., None], mix(color, ground, smooth(0.0, 0.3, -d[..., 1])), color)


# --- die Himmel -----------------------------------------------------------------------------

def summer_day(d):
    c = gradient(d, (0.11, 0.33, 0.80), (0.33, 0.58, 0.94), (0.74, 0.86, 0.98), (0.62, 0.74, 0.88))
    c = clouds(d, c, seed=4, scale=0.55, cover=0.5, soft=0.2, amount=0.55, shadow=(0.8, 0.85, 0.94), stretch=0.6)
    return clouds(d, c, seed=1, scale=1.25, cover=0.47, soft=0.16, shadow=(0.58, 0.66, 0.82))


def summer_night(d):
    c = gradient(d, (0.004, 0.008, 0.03), (0.012, 0.022, 0.07), (0.04, 0.065, 0.15), (0.01, 0.015, 0.04))
    c = milky_way(d, c, (0.55, 0.35, -0.75), 21, 1.0)
    c = c + star_field(d, 5200, 11)
    return night_ground(d, c, (0.008, 0.012, 0.03))


def sunset_day(d):
    c = gradient(d, (0.20, 0.24, 0.58), (0.72, 0.42, 0.55), (1.0, 0.72, 0.42), (0.55, 0.36, 0.36))
    c = horizon_glow(d, c, (0.9, 0.42, 0.12), 0.14, 0.32)
    c = clouds(d, c, seed=7, scale=0.6, cover=0.47, soft=0.3, amount=0.6, light=(1.0, 0.72, 0.62), shadow=(0.62, 0.36, 0.56),
               stretch=0.45)
    return clouds(d, c, seed=3, scale=1.2, cover=0.52, soft=0.18, light=(1.0, 0.82, 0.6), shadow=(0.5, 0.28, 0.48))


def sunset_night(d):
    c = gradient(d, (0.012, 0.006, 0.04), (0.05, 0.02, 0.1), (0.22, 0.08, 0.2), (0.03, 0.012, 0.05))
    c = horizon_glow(d, c, (0.5, 0.16, 0.2), 0.1, 0.35)
    c = milky_way(d, c, (0.2, 0.5, 0.84), 33, 0.8, ((0.7, 0.5, 0.95), (1.0, 0.75, 0.75)))
    c = c + star_field(d, 4200, 12)
    return night_ground(d, c, (0.02, 0.008, 0.035))


def aurora_day(d):
    c = gradient(d, (0.16, 0.42, 0.72), (0.45, 0.7, 0.88), (0.86, 0.94, 0.98), (0.72, 0.83, 0.9))
    c = clouds(d, c, seed=14, scale=0.5, cover=0.44, soft=0.34, amount=0.7, light=(1, 1, 1), shadow=(0.84, 0.92, 0.97), stretch=0.3)
    return clouds(d, c, seed=15, scale=1.5, cover=0.58, soft=0.2, amount=0.75, shadow=(0.68, 0.78, 0.88))


def aurora_night(d):
    c = gradient(d, (0.004, 0.012, 0.035), (0.008, 0.03, 0.06), (0.02, 0.09, 0.11), (0.004, 0.02, 0.03))
    c = c + star_field(d, 3600, 13) * 0.9
    c = aurora(d, c, 2, ((0.12, 1.0, 0.45), (0.55, 0.25, 0.95)))
    c = aurora(d, c, 6, ((0.1, 0.85, 0.75), (0.2, 0.45, 1.0)))
    return night_ground(d, c, (0.004, 0.018, 0.028))


GAS_GIANT = ((0.55, 0.42, -0.72), 0.2)
LITTLE_MOON = ((-0.72, 0.5, 0.48), 0.055)


def galaxy_day(d):
    c = gradient(d, (0.07, 0.2, 0.62), (0.26, 0.45, 0.86), (0.66, 0.78, 0.97), (0.5, 0.62, 0.84))
    c = planet(d, c, GAS_GIANT[0], GAS_GIANT[1], (0.93, 0.9, 1.0), (-0.5, 0.6, 0.62), alpha=0.42,
               ring=(0.32, 1.35, 2.1, (0.95, 0.93, 1.0)))
    c = planet(d, c, LITTLE_MOON[0], LITTLE_MOON[1], (0.95, 0.96, 1.0), (0.6, 0.5, 0.6), alpha=0.5)
    return clouds(d, c, seed=22, scale=1.1, cover=0.56, soft=0.2, amount=0.9, shadow=(0.6, 0.66, 0.86))


def galaxy_night(d):
    c = gradient(d, (0.006, 0.004, 0.03), (0.012, 0.008, 0.05), (0.03, 0.02, 0.09), (0.008, 0.005, 0.03))
    c = nebula(d, c, 5, ((0.5, 0.08, 0.6), (0.06, 0.24, 0.72), (0.02, 0.42, 0.42)), 0.75)
    c = milky_way(d, c, (0.3, 0.6, 0.74), 44, 1.3, ((0.6, 0.55, 1.0), (1.0, 0.78, 0.9)))
    c = c + star_field(d, 7000, 14)
    c = planet(d, c, GAS_GIANT[0], GAS_GIANT[1], (1.0, 0.72, 0.5), (-0.5, 0.6, 0.62), ring=(0.32, 1.35, 2.1, (0.9, 0.8, 0.7)))
    c = planet(d, c, LITTLE_MOON[0], LITTLE_MOON[1], (0.7, 0.85, 1.0), (0.6, 0.5, 0.6))
    return night_ground(d, c, (0.008, 0.005, 0.03))


def candy_day(d):
    c = gradient(d, (0.42, 0.56, 0.98), (0.74, 0.7, 1.0), (1.0, 0.8, 0.9), (0.86, 0.7, 0.86))
    c = clouds(d, c, seed=31, scale=0.6, cover=0.46, soft=0.3, amount=0.6, light=(1.0, 0.9, 0.97), shadow=(0.8, 0.74, 0.98),
               stretch=0.5)
    return clouds(d, c, seed=32, scale=1.15, cover=0.5, soft=0.17, light=(1.0, 0.95, 0.98), shadow=(0.86, 0.62, 0.86))


def candy_night(d):
    c = gradient(d, (0.035, 0.012, 0.09), (0.08, 0.03, 0.16), (0.22, 0.09, 0.3), (0.05, 0.02, 0.1))
    c = nebula(d, c, 9, ((0.55, 0.14, 0.42), (0.16, 0.2, 0.6), (0.1, 0.38, 0.5)), 0.5, 1.2)
    c = c + star_field(d, 3800, 15, size=1.15)
    return night_ground(d, c, (0.04, 0.015, 0.08))


SKIES = {
    "summer": (summer_day, summer_night),
    "sunset": (sunset_day, sunset_night),
    "aurora": (aurora_day, aurora_night),
    "galaxy": (galaxy_day, galaxy_night),
    "candy": (candy_day, candy_night),
}


# --- Ausgabe --------------------------------------------------------------------------------

def directions(size):
    """Blickrichtungen aller Bildpunkte der sechs Seiten, hintereinander (6·size·size, 3)."""
    s = (np.arange(size, dtype=np.float32) + 0.5) / size * 2 - 1
    sx, sy = np.meshgrid(s, -s)
    faces = []
    for centre, right, up in FACES:
        v = (np.asarray(centre, np.float32) + sx[..., None] * np.asarray(right, np.float32)
             + sy[..., None] * np.asarray(up, np.float32))
        faces.append(v / np.linalg.norm(v, axis=-1, keepdims=True))
    return np.stack(faces).reshape(-1, 3)


def to_image(rgb, size):
    """Sechs Seiten (linear 0..1) als Bild 3 × 2, verkleinert auf FACE."""
    rgb = 1 - np.exp(-np.clip(rgb, 0, None) * 1.0) if rgb.max() > 1.5 else np.clip(rgb, 0, 1)
    faces = (np.clip(rgb, 0, 1).reshape(6, size, size, 3) * 255 + 0.5).astype(np.uint8)
    sheet = Image.new("RGB", (FACE * 3, FACE * 2))
    for i in range(6):
        face = Image.fromarray(faces[i]).resize((FACE, FACE), Image.LANCZOS)
        sheet.paste(face, (i % 3 * FACE, i // 3 * FACE))
    return sheet


def view(sheet, yaw, pitch, width=960, height=540, fov=80):
    """Blick wie im Spiel, aus dem fertigen Würfelbild abgetastet – zeigt auch, ob die Seiten zusammenpassen."""
    pixels = np.asarray(sheet)
    aspect = width / height
    t = np.tan(np.radians(fov) / 2)
    x = (np.arange(width, dtype=np.float32) + 0.5) / width * 2 - 1
    y = 1 - (np.arange(height, dtype=np.float32) + 0.5) / height * 2
    gx, gy = np.meshgrid(x * t * aspect, y * t)
    yaw, pitch = np.radians(yaw), np.radians(pitch)
    forward = np.array([np.sin(yaw) * np.cos(pitch), np.sin(pitch), -np.cos(yaw) * np.cos(pitch)], np.float32)
    right = np.array([np.cos(yaw), 0, np.sin(yaw)], np.float32)
    up = np.cross(right, forward)
    d = forward + gx[..., None] * right + gy[..., None] * up
    out = np.zeros((height, width, 3), np.uint8)
    best = np.full((height, width), -1.0, np.float32)
    for i, (centre, face_right, face_up) in enumerate(FACES):
        along = d @ np.asarray(centre, np.float32)
        safe = np.where(along > 1e-6, along, 1)
        fx = (d @ np.asarray(face_right, np.float32)) / safe
        fy = (d @ np.asarray(face_up, np.float32)) / safe
        hit = (along > 1e-6) & (np.abs(fx) <= 1) & (np.abs(fy) <= 1) & (along / np.linalg.norm(d, axis=-1) > best)
        px = np.clip(((fx + 1) / 2 * FACE).astype(int), 0, FACE - 1) + i % 3 * FACE
        py = np.clip(((1 - fy) / 2 * FACE).astype(int), 0, FACE - 1) + i // 3 * FACE
        out[hit] = pixels[py[hit], px[hit]]
    return Image.fromarray(out)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--preview", type=Path, help="Ordner für Vorschaubilder")
    parser.add_argument("--only", help="nur diesen Himmel")
    args = parser.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    size = FACE * SUPER
    d = directions(size)
    for name, pair in SKIES.items():
        if args.only and name != args.only:
            continue
        for part, function in zip(("day", "night"), pair):
            path = OUT / f"{name}_{part}.png"
            sheet = to_image(function(d), size)
            sheet.save(path, optimize=True)
            # weich gefiltert und ohne Wiederholen, sonst sieht man die Würfelkanten
            path.with_suffix(".png.mcmeta").write_text(json.dumps({"texture": {"blur": True, "clamp": True}}) + "\n")
            print(path.name, path.stat().st_size // 1024, "KB", flush=True)
            if args.preview:
                args.preview.mkdir(parents=True, exist_ok=True)
                view(sheet, 25, 22).save(args.preview / f"{name}_{part}.jpg", quality=90)
                view(sheet, 200, 55, fov=100).save(args.preview / f"{name}_{part}_oben.jpg", quality=90)


if __name__ == "__main__":
    main()
