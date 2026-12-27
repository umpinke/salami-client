"""
Baut ein Cosmetic aus <id>/bauplan.json (Spiel-Koordinaten, von bauen.py) als Würfel in Blender – aufgerufen aus
<id>/model.py, also über werkstatt.sh. Ergebnis wie jedes andere Werkstatt-Cosmetic: <id>.blend, entry.json, preview.png.
"""
import json
import math
import os

from mathutils import Matrix, Vector

ANCHOR = {"hats": "head", "buddies": "shoulder", "belts": "belt", "wings": "wings"}


def _point(p):
    return Vector((p[0], p[2], -p[1]))  # Spiel (x, y unten, z hinten) → Blender (x, y hinten, z oben)


def _rotation(h, rot):
    rx, ry, rz = (math.radians(v) for v in rot)
    game = Matrix.Rotation(rz, 3, "Z") @ Matrix.Rotation(ry, 3, "Y") @ Matrix.Rotation(rx, 3, "X")
    blender = h.TO_GAME.transposed() @ game @ h.TO_GAME
    return [math.degrees(a) for a in blender.to_euler("XYZ")]


def build(h, model_file):
    folder = os.path.dirname(os.path.abspath(model_file))
    with open(os.path.join(folder, "bauplan.json"), encoding="utf-8") as f:
        plan = json.load(f)
    kind, entry = plan["kind"], plan["entry"]
    coll = h.hat(entry["id"], entry["names"], anchor=ANCHOR[kind], scale=entry.get("scale", 1.0), glow=entry.get("glow", False),
                 bob=entry.get("bob", 0.0), sway=entry.get("sway", 0.0), buddy=kind == "buddies", slot=entry.get("slot"),
                 covers=entry.get("covers", ()), reward=entry.get("reward"))
    if entry.get("textures"):
        coll["textures"] = json.dumps(entry["textures"])
    top = h.SHOULDER_ANCHOR if kind == "buddies" else Vector((0, 0, 0))

    def boxes(part, parent, offset):
        for n, (x, y, z, w, hh, d) in enumerate(part.get("boxes", ())):
            low = _point((x, y + hh, z)) + offset
            high = _point((x + w, y, z + d)) + offset
            obj = h.box(coll, part["color"], low, high, parent=parent, name=part.get("_name", "wuerfel"))
            if part.get("texture"):
                tex = part["texture"]
                obj["texture"] = json.dumps(tex if isinstance(tex, str) else tex)

    def parts(items, parent, offset):
        for i, part in enumerate(items):
            if "at" in part or "rot" in part or "swing" in part:
                pv = h.pivot(coll, _point(part.get("at", (0, 0, 0))) + offset, _rotation(h, part.get("rot", (0, 0, 0))),
                             parent=parent, name=f"drehpunkt{i}")
                if "swing" in part:
                    pv["swing"] = part["swing"]
                boxes(part, pv, Vector((0, 0, 0)))
                parts(part.get("parts", ()), pv, Vector((0, 0, 0)))
            else:
                boxes(part, parent, offset)
                parts(part.get("parts", ()), parent, offset)

    parts(entry["parts"], None, top)
