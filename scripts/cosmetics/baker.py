"""
Rechnet einen Cosmetics-Eintrag (hats.json, buddies.json, belts.json, wings.json) in farbige Flächen um – ohne Blender.
Referenz für FORMAT.md: Mod, Launcher und Server müssen dasselbe herausbekommen.
"""

import math
import re

COLOR = re.compile(r"#[0-9a-fA-F]{6}")
NAME = re.compile(r"[a-z0-9_]{1,24}")
FACES = ("front", "back", "left", "right", "top", "bottom")
MAX_BOXES, MAX_PARTS, MAX_DEPTH, MAX_PIXELS = 64, 32, 3, 32
MAX_TEXTURES, MAX_CELLS = 16, 6000


class FormatError(ValueError):
    pass


def check_texture(name, tex):
    if not NAME.fullmatch(name):
        raise FormatError(f"Textur {name!r}: Name ungültig")
    palette, rows = tex.get("palette"), tex.get("rows")
    if not isinstance(palette, dict) or not 1 <= len(palette) <= 24:
        raise FormatError(f"Textur {name}: 1 bis 24 Farben nötig")
    for key, color in palette.items():
        if len(key) != 1 or not "!" <= key <= "~" or key == "." or not COLOR.fullmatch(color):
            raise FormatError(f"Textur {name}: Palette {key!r}: {color!r} ungültig")
    if not isinstance(rows, list) or not 1 <= len(rows) <= 32 or not 1 <= len(rows[0]) <= 32:
        raise FormatError(f"Textur {name}: 1 bis 32 Zeilen mit 1 bis 32 Zeichen nötig")
    for i, row in enumerate(rows):
        if len(row) != len(rows[0]):
            raise FormatError(f"Textur {name}: Zeile {i} hat {len(row)} statt {len(rows[0])} Zeichen")
        wrong = set(row) - set(palette) - {"."}
        if wrong:
            raise FormatError(f"Textur {name}: Zeile {i}: {sorted(wrong)} fehlt in der Palette")
    if not 0.25 <= tex.get("texel", 1) <= 8:
        raise FormatError(f"Textur {name}: texel muss 0.25 bis 8 sein")


def _face(face, x0, y0, z0, x1, y1, z1):
    """Ursprung, Spaltenrichtung, Zeilenrichtung, Breite, Höhe, Normale – Tabelle in FORMAT.md."""
    w, h, d = x1 - x0, y1 - y0, z1 - z0
    return {
        "front": ((x0, y0, z0), (1, 0, 0), (0, 1, 0), w, h, (0, 0, -1)),
        "back": ((x1, y0, z1), (-1, 0, 0), (0, 1, 0), w, h, (0, 0, 1)),
        "left": ((x1, y0, z0), (0, 0, 1), (0, 1, 0), d, h, (1, 0, 0)),
        "right": ((x0, y0, z1), (0, 0, -1), (0, 1, 0), d, h, (-1, 0, 0)),
        "top": ((x0, y0, z1), (1, 0, 0), (0, 0, -1), w, d, (0, -1, 0)),
        "bottom": ((x0, y1, z0), (1, 0, 0), (0, 0, 1), w, d, (0, 1, 0)),
    }[face]


def _cuts(length, count, step):
    return [min(i * step, length) for i in range(count)] + [length]


def _cells(tex, width, height):
    """→ (Spaltengrenzen, Zeilengrenzen, Zeichen[zeile][spalte], Zahl der Bildpunkte), schon zusammengefasst."""
    rows = tex["rows"]
    tw, th = len(rows[0]), len(rows)
    if tex.get("fit"):
        cols, lines = tw, th
        us, vs = _cuts(width, cols, width / cols), _cuts(height, lines, height / lines)
    else:
        step = tex.get("texel", 1)
        cols, lines = max(1, math.ceil(width / step - 0.001)), max(1, math.ceil(height / step - 0.001))
        us, vs = _cuts(width, cols, step), _cuts(height, lines, step)
    if cols * lines > MAX_CELLS:
        raise FormatError(f"eine Fläche hat {cols * lines} Bildpunkte, erlaubt sind {MAX_CELLS} je Modell")
    grid = [[rows[v % th][u % tw] for u in range(cols)] for v in range(lines)]
    keep_v = [v for v in range(lines) if v == 0 or grid[v] != grid[v - 1]]
    keep_u = [u for u in range(cols) if u == 0 or any(line[u] != line[u - 1] for line in grid)]
    return [us[u] for u in keep_u] + [width], [vs[v] for v in keep_v] + [height], [[grid[v][u] for u in keep_u] for v in keep_v], cols * lines


def _mul(a, b):
    return [[sum(a[i][k] * b[k][j] for k in range(4)) for j in range(4)] for i in range(4)]


def _matrix(at, rot):
    rx, ry, rz = (math.radians(v) for v in rot)
    cx, sx, cy, sy, cz, sz = math.cos(rx), math.sin(rx), math.cos(ry), math.sin(ry), math.cos(rz), math.sin(rz)
    turn_x = [[1, 0, 0, 0], [0, cx, -sx, 0], [0, sx, cx, 0], [0, 0, 0, 1]]
    turn_y = [[cy, 0, sy, 0], [0, 1, 0, 0], [-sy, 0, cy, 0], [0, 0, 0, 1]]
    turn_z = [[cz, -sz, 0, 0], [sz, cz, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]]
    move = [[1, 0, 0, at[0]], [0, 1, 0, at[1]], [0, 0, 1, at[2]], [0, 0, 0, 1]]
    return _mul(move, _mul(turn_z, _mul(turn_y, turn_x)))


def _apply(m, p, w=1):
    return tuple(m[i][0] * p[0] + m[i][1] * p[1] + m[i][2] * p[2] + m[i][3] * w for i in range(3))


def bake(entry, kind="hats"):
    """Eintrag → (Flächen, Zahlen). Fläche: (vier Ecken im Modellraum, Normale, "#rrggbb"). Wirft FormatError."""
    textures = entry.get("textures", {})
    if len(textures) > MAX_TEXTURES:
        raise FormatError(f"mehr als {MAX_TEXTURES} Texturen")
    for name, tex in textures.items():
        check_texture(name, tex)
    count = {"parts": 0, "boxes": 0, "cells": 0, "quads": 0, "swing": 0}
    used, quads = set(), []

    def part(raw, parent, depth):
        count["parts"] += 1
        if depth > MAX_DEPTH:
            raise FormatError(f"Teile höchstens {MAX_DEPTH} Ebenen tief")
        if "swing" in raw:
            count["swing"] += 1
            low = {"belts": 0, "wings": -45}.get(kind)
            if low is None or depth != 1 or len(raw["swing"]) != 3 or not all(low <= v <= 45 for v in raw["swing"]):
                raise FormatError("swing nur bei Gürteln (je 0 bis 45 Grad) und Flügeln (je -45 bis 45), oberste Ebene")
        m = _mul(parent, _matrix(raw.get("at", (0, 0, 0)), raw.get("rot", (0, 0, 0))))
        texture = raw.get("texture", {})
        by_face = {"all": texture} if isinstance(texture, str) else texture
        for face, name in by_face.items():
            if face != "all" and face not in FACES:
                raise FormatError(f"texture: Fläche {face!r} gibt es nicht")
            if name not in textures:
                raise FormatError(f"Textur {name!r} gibt es nicht")
            used.add(name)
        for x, y, z, w, h, d in raw.get("boxes", ()):
            count["boxes"] += 1
            if min(w, h, d) < 0.05 or max(abs(v) for v in (x, y, z, w, h, d)) > MAX_PIXELS:
                raise FormatError(f"Würfel {[x, y, z, w, h, d]}: zu klein (< 0.05) oder zu groß/zu weit weg (> 32)")
            for face in FACES:
                o, u, v, width, height, normal = _face(face, x, y, z, x + w, y + h, z + d)
                name = by_face.get(face, by_face.get("all"))
                if name is None:
                    us, vs, chars, colors = [0, width], [0, height], [["#"]], {"#": raw["color"]}
                else:
                    us, vs, chars, cells = _cells(textures[name], width, height)
                    count["cells"] += cells
                    colors = textures[name]["palette"]
                n = _apply(m, normal, 0)
                for r, line in enumerate(chars):
                    for c, char in enumerate(line):
                        if char == ".":
                            continue
                        corner = lambda a, b: _apply(m, [o[i] + u[i] * a + v[i] * b for i in range(3)])
                        quads.append((
                            (corner(us[c + 1], vs[r]), corner(us[c], vs[r]), corner(us[c], vs[r + 1]), corner(us[c + 1], vs[r + 1])),
                            n, colors[char].lower()))
        for child in raw.get("parts", ()):
            part(child, m, depth + 1)

    identity = [[float(i == j) for j in range(4)] for i in range(4)]
    for raw in entry["parts"]:
        part(raw, identity, 1)
    count["quads"] = len(quads)
    if not 1 <= count["boxes"] <= MAX_BOXES or count["parts"] > MAX_PARTS:
        raise FormatError(f"{count['boxes']} Würfel, {count['parts']} Teile – erlaubt sind {MAX_BOXES} und {MAX_PARTS}")
    if count["cells"] > MAX_CELLS:
        raise FormatError(f"{count['cells']} Bildpunkte – erlaubt sind {MAX_CELLS}")
    if count["swing"] > 4:
        raise FormatError("höchstens 4 schwingende Teile")
    count["unused_textures"] = sorted(set(textures) - used)
    return quads, count
