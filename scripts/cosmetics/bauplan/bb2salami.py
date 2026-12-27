#!/usr/bin/env python3
"""
Blockbench-Modell (.bbmodel, Format „Generic/Free“) → Salami-Cosmetic (entry.json wie aus werkstatt.sh).

    python3 scripts/cosmetics/blockbench/bb2salami.py <id>        liest <id>/<id>.bbmodel und <id>/cosmetic.json

cosmetic.json:
    {"kind": "hats"|"buddies"|"belts"|"wings", "names": {...}, optional "slot", "covers", "bob", "sway",
     "scale", "glow", "swing": {"<Gruppenname auf oberster Ebene>": [x, y, z]}}

Lage in Blockbench (Spieler schaut nach Norden = −z, Füße bei y 0):
    hats/belts/wings: Nullpunkt mitten im Hals = Blockbench (0, 24, 0); Kopf (−4, 24, −4)…(4, 32, 4)
    buddies:          Nullpunkt = Blockbench (−6.5, 25, 0), der Buddy steht dort über der linken Schulter
Gruppen, deren Name mit „_“ beginnt (z. B. „_referenz“ mit dem Spieler), und Gruppen mit export=false
werden übersprungen. Spiel = (−(x−Ax), Ay−y, z−Az); Drehung (rx, ry, rz) → (−rx, −ry, rz).
Flächen: north=front, south=back, west=left, east=right, up=top, down=bottom (top/bottom um 180° gedreht).
"""
import base64
import io
import json
import math
import os
import sys
from collections import Counter

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
import baker  # noqa: E402

ANCHOR = {"hats": (0, 24, 0), "belts": (0, 24, 0), "wings": (0, 24, 0), "buddies": (-6.5, 25, 0)}
FACE = {"north": "front", "south": "back", "west": "left", "east": "right", "up": "top", "down": "bottom"}
KEYS = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"
MAX_CELLS = 32


def num(v):
    v = round(float(v), 3)
    return int(v) if v == int(v) else v


def hexcolor(rgb):
    return "#%02x%02x%02x" % tuple(rgb[:3])


class Converter:
    def __init__(self, model, meta):
        self.model, self.meta, self.kind = model, meta, meta["kind"]
        self.anchor = ANCHOR[self.kind]
        self.res = (model["resolution"]["width"], model["resolution"]["height"])
        self.images = []
        for tex in model.get("textures", []):
            data = tex["source"].split(",", 1)[1]
            self.images.append(Image.open(io.BytesIO(base64.b64decode(data))).convert("RGBA"))
        self.elements = {e["uuid"]: e for e in model["elements"]}
        self.textures = {}  # Schlüssel (palette, rows) → Name
        self.tex_data = {}

    # Koordinaten -------------------------------------------------------------------------------------------
    def point(self, p):
        ax, ay, az = self.anchor
        return (-(p[0] - ax), ay - p[1], p[2] - az)

    @staticmethod
    def rot(r):
        r = r or (0, 0, 0)
        return [num(-r[0]), num(-r[1]), num(r[2])]

    @staticmethod
    def turned(r):
        return bool(r) and any(abs(v) > 1e-6 for v in r)

    # Flächenbilder -----------------------------------------------------------------------------------------
    def face_image(self, face, name):
        tex = face.get("texture")
        if tex is None or tex is False or face.get("uv") is None:
            return None
        img = self.images[int(tex)] if isinstance(tex, (int, str)) and str(tex).isdigit() else None
        if img is None:
            return None
        sx, sy = img.width / self.res[0], img.height / self.res[1]
        u1, v1, u2, v2 = face["uv"]
        left, right = sorted((u1 * sx, u2 * sx))
        top, bottom = sorted((v1 * sy, v2 * sy))
        box = (int(round(left)), int(round(top)), max(int(round(right)), int(round(left)) + 1),
               max(int(round(bottom)), int(round(top)) + 1))
        part = img.crop(box)
        if u2 < u1:
            part = part.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
        if v2 < v1:
            part = part.transpose(Image.Transpose.FLIP_TOP_BOTTOM)
        turn = face.get("rotation", 0) or 0
        if turn:
            part = part.rotate(-turn, expand=True)  # Blockbench dreht die UV im Uhrzeigersinn
        if name in ("up", "down"):
            part = part.rotate(180)
        if part.width > MAX_CELLS or part.height > MAX_CELLS:
            f = max(part.width, part.height) / MAX_CELLS
            part = part.resize((max(1, round(part.width / f)), max(1, round(part.height / f))), Image.Resampling.NEAREST)
        return part

    @staticmethod
    def tile(img):
        """Kleinste Kachel, aus der sich das Bild ab der linken oberen Ecke zusammensetzt."""
        w, h = img.size
        px = list(img.getdata())
        at = lambda x, y: px[y * w + x]
        def fits(tw, th):
            return all(at(x, y) == at(x % tw, y % th) for y in range(h) for x in range(w))
        best = (w, h)
        for th in range(1, h + 1):
            if h % th and th < h and False:
                continue
            for tw in range(1, w + 1):
                if tw * th >= best[0] * best[1]:
                    break
                if fits(tw, th):
                    best = (tw, th)
                    break
        return img.crop((0, 0, *best)) if best != (w, h) else img

    def texture_name(self, img, texel=None):
        if texel is not None:
            small = self.tile(img)
            if small.size == img.size or not 0.25 <= texel <= 8:
                texel = None
            else:
                img = small
        pixels = list(img.getdata())
        colors = Counter(hexcolor(p) for p in pixels if p[3] >= 128)
        if len(colors) > 24:
            q = img.convert("RGB").quantize(24, dither=Image.Dither.NONE).convert("RGB")
            pixels = [(*q.getpixel((i % img.width, i // img.width)), p[3]) for i, p in enumerate(pixels)]
            colors = Counter(hexcolor(p) for p in pixels if p[3] >= 128)
        keys = {c: KEYS[i] for i, (c, _) in enumerate(colors.most_common())}
        rows = []
        for y in range(img.height):
            row = pixels[y * img.width:(y + 1) * img.width]
            rows.append("".join(keys[hexcolor(p)] if p[3] >= 128 else "." for p in row))
        palette = {k: c for c, k in keys.items()}
        key = (json.dumps(palette, sort_keys=True), tuple(rows), texel)
        if key not in self.textures:
            name = f"t{len(self.textures) + 1}"
            self.textures[key] = name
            self.tex_data[name] = {"palette": palette, "rows": rows, **({"texel": num(texel)} if texel else {"fit": True})}
        return self.textures[key]

    def look(self, el):
        """(Farbe, Texturbelegung) eines Würfels."""
        faces = {}
        weight = Counter()
        for bb_name, face in el.get("faces", {}).items():
            img = self.face_image(face, bb_name)
            if img is None:
                continue
            faces[bb_name] = img
            for p in img.getdata():
                if p[3] >= 128:
                    weight[hexcolor(p)] += 1
        color = weight.most_common(1)[0][0] if weight else "#808080"
        mapping = {}
        for bb_name, img in faces.items():
            colors = {hexcolor(p) for p in img.getdata() if p[3] >= 128}
            if colors == {color} and all(p[3] >= 128 for p in img.getdata()):
                continue
            w, h, d = (abs(el["to"][i] - el["from"][i]) for i in range(3))
            across = {"north": w, "south": w, "up": w, "down": w}.get(bb_name, d)
            down = {"up": d, "down": d}.get(bb_name, h)
            texel = next((t for t in (1, 0.5, 0.25, 1 / 3, across / img.width, down / img.height)
                          if math.ceil(across / t - 0.001) == img.width and math.ceil(down / t - 0.001) == img.height), None)
            mapping[FACE[bb_name]] = self.texture_name(img, texel)
        values = set(mapping.values())
        if len(values) == 1 and len(mapping) == 6:
            mapping = {"all": values.pop()}
        return color, mapping

    # Würfel und Gruppen ------------------------------------------------------------------------------------
    def box(self, el, origin):
        """Würfel relativ zu origin (Spiel-Koordinaten des Drehpunkts)."""
        g = el.get("inflate", 0) or 0
        a = self.point([el["from"][i] - g for i in range(3)])
        b = self.point([el["to"][i] + g for i in range(3)])
        low = [min(a[i], b[i]) - origin[i] for i in range(3)]
        high = [max(a[i], b[i]) - origin[i] for i in range(3)]
        return [num(low[0]), num(low[1]), num(low[2]), num(high[0] - low[0]), num(high[1] - low[1]), num(high[2] - low[2])]

    @staticmethod
    def part_of(color, mapping, boxes):
        part = {"color": color}
        if mapping:
            part["texture"] = mapping["all"] if list(mapping) == ["all"] else mapping
        part["boxes"] = boxes
        return part

    def children(self, items, origin):
        """Teile für eine Liste von Kindern (uuid oder Gruppe), Koordinaten relativ zu origin."""
        looks, order, parts = {}, [], []
        for item in self.flatten(items):
            if isinstance(item, str):
                el = self.elements[item]
                if el.get("visibility") is False or el.get("export") is False or el.get("type", "cube") != "cube":
                    continue
                color, mapping = self.look(el)
                if self.turned(el.get("rotation")):
                    at = self.point(el["origin"])
                    sub = self.part_of(color, mapping, [self.box(el, at)])
                    parts.append({"at": [num(at[i] - origin[i]) for i in range(3)], "rot": self.rot(el["rotation"]), **sub})
                    continue
                key = (color, json.dumps(mapping, sort_keys=True))
                if key not in looks:
                    looks[key] = (color, mapping, [])
                    order.append(key)
                looks[key][2].append(self.box(el, origin))
            else:
                parts.append(self.group(item, origin))
        return [self.part_of(*looks[k]) for k in order] + parts

    def skip(self, group):
        return group["name"].startswith("_") or group.get("export") is False or group.get("visibility") is False

    def flatten(self, items):
        """Ungedrehte Gruppen ohne swing lösen sich in ihre Kinder auf (spart Ebenen)."""
        out = []
        for item in items:
            if isinstance(item, dict):
                if self.skip(item):
                    continue
                if not self.turned(item.get("rotation")) and item["name"] not in self.meta.get("swing", {}):
                    out += self.flatten(item.get("children", []))
                    continue
            out.append(item)
        return out

    def group(self, g, origin):
        at = self.point(g["origin"])
        part = {"at": [num(at[i] - origin[i]) for i in range(3)]}
        if self.turned(g.get("rotation")):
            part["rot"] = self.rot(g["rotation"])
        if g["name"] in self.meta.get("swing", {}):
            part = {"swing": self.meta["swing"][g["name"]], **part}
        inner = self.children(g.get("children", []), at)
        if len(inner) == 1 and "at" not in inner[0] and "parts" not in inner[0]:
            part.update(inner[0])
        else:
            part["parts"] = inner
        return part

    def entry(self, cosmetic_id):
        meta = self.meta
        entry = {"id": cosmetic_id, "names": meta["names"]}
        if self.kind == "buddies":
            entry["anchor"] = "shoulder"
        for key in ("reward", "slot", "covers", "scale", "glow", "bob", "sway"):
            if key in meta:
                entry[key] = meta[key]
        parts = self.children(self.model["outliner"], (0, 0, 0))
        if self.tex_data:
            entry["textures"] = self.tex_data
        entry["parts"] = parts
        return entry


def convert(folder):
    cosmetic_id = os.path.basename(os.path.normpath(folder))
    with open(os.path.join(folder, cosmetic_id + ".bbmodel"), encoding="utf-8") as f:
        model = json.load(f)
    with open(os.path.join(folder, "cosmetic.json"), encoding="utf-8") as f:
        meta = json.load(f)
    conv = Converter(model, meta)
    entry = conv.entry(cosmetic_id)
    quads, count = baker.bake(entry, meta["kind"])
    pixels = sum(len(t["rows"]) * len(t["rows"][0]) for t in entry.get("textures", {}).values())
    with open(os.path.join(folder, "entry.json"), "w", encoding="utf-8") as f:
        json.dump({"kind": meta["kind"], "entry": entry}, f, ensure_ascii=False, indent=1)
    return entry, count, pixels


if __name__ == "__main__":
    base = os.path.dirname(HERE)
    for arg in sys.argv[1:]:
        folder = arg if os.path.isdir(arg) else os.path.join(base, arg)
        try:
            entry, count, pixels = convert(folder)
        except (ValueError, KeyError) as error:
            raise SystemExit(f"FEHLER {arg}: {error}")
        print("OK", entry["id"], json.dumps(count), "Texturen", len(entry.get("textures", {})), "Bildpunkte(Bild)", pixels)
