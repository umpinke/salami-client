"""
Baut ein Cosmetic aus seinem Ordner und rendert es – läuft in Blender, gestartet über werkstatt.sh.

    <id>/model.py    def build(h):  Form aus Würfeln mit h.hat(…), h.box(…), h.pivot(…) aus blender_hats
    <id>/texture.py  TEXTURES = {name: {palette, rows, texel?, fit?}}
                     USE      = {"muster": "name" | {"all": "name", "front": "name"}}  Muster (fnmatch) auf Würfelnamen,
                                das letzte passende zählt
                     COLORS   = {"muster": "#rrggbb"}  optional: Grundfarbe ersetzen

Ergebnis im Ordner: entry.json (Eintrag für den Katalog), <id>.blend und preview.png (sechs Ansichten). Gerendert
werden nicht die Blender-Würfel, sondern die Flächen aus entry.json – also genau das, was das Spiel zeichnet.
"""

import fnmatch
import importlib.util
import json
import math
import os
import sys

import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import baker  # noqa: E402


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


h = load("blender_hats", os.path.join(HERE, "..", "hats", "blender_hats.py"))


def paint(coll, tex):
    def last(table, name):
        found = None
        for pattern, value in table.items():
            if fnmatch.fnmatchcase(name, pattern):
                found = value
        return found

    names = [o.name.split(".")[0] for o in coll.objects if o.type == "MESH"]
    use, colors = getattr(tex, "USE", {}), getattr(tex, "COLORS", {})
    for pattern in [*use, *colors]:
        if not any(fnmatch.fnmatchcase(n, pattern) for n in names):
            raise SystemExit(f"FEHLER texture.py: Muster {pattern!r} passt auf keinen Würfel. Es gibt: {sorted(set(names))}")
    for obj in coll.objects:
        if obj.type != "MESH":
            continue
        name = obj.name.split(".")[0]
        color, texture = last(colors, name), last(use, name)
        if color:
            obj.material_slots[0].material = h.material(color)
        if texture:
            obj["texture"] = json.dumps(texture)
    coll["textures"] = json.dumps(tex.TEXTURES)


def quads_object(entry, quads, anchor, lift):
    """Die Flächen aus dem Eintrag als ein Objekt, Farbe je Fläche, in Blender-Koordinaten am richtigen Platz."""
    scale = entry.get("scale", 1)
    offset = {"shoulder": h.SHOULDER_ANCHOR, "ground": Vector((0, 0, lift))}.get(anchor, Vector((0, 0, 0)))
    points, faces, slots, materials = [], [], [], {}
    mesh = bpy.data.meshes.new("Vorschau")
    for corners, _normal, color in quads:
        base = len(points)
        points += [Vector((x, z, -y)) * scale + offset for x, y, z in corners]
        faces.append((base, base + 1, base + 2, base + 3))
        if color not in materials:
            materials[color] = len(materials)
            mesh.materials.append(h.material(color))
        slots.append(materials[color])
    mesh.from_pydata(points, [], faces)
    mesh.polygons.foreach_set("material_index", slots)
    mesh.update()
    obj = bpy.data.objects.new("Vorschau", mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def use_gpu(scene):
    """Mit BLENDER_GPU=1 auf der Grafikkarte rechnen (OptiX), sonst bleibt es bei der CPU."""
    if os.environ.get("BLENDER_GPU") != "1":
        return
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "OPTIX"
    prefs.get_devices()
    for device in prefs.devices:
        device.use = device.type == "OPTIX"
    scene.cycles.device = "GPU"


def main():
    args = sys.argv[sys.argv.index("--") + 1 :]
    cosmetic, plain, views = args[0], "--no-texture" in args, "--no-render" not in args
    folder = os.path.join(HERE, cosmetic)
    h.setup_scene()
    load("model", os.path.join(folder, "model.py")).build(h)
    coll = bpy.data.collections.get(h.PREFIX + cosmetic)
    if coll is None:
        raise SystemExit(f"FEHLER model.py: h.hat({cosmetic!r}, …) fehlt")
    texture_file = os.path.join(folder, "texture.py")
    if not plain and os.path.exists(texture_file):
        paint(coll, load("texture", texture_file))
    try:
        entry = h.export_hat(coll)
        buddy, anchor = bool(coll.get("buddy")), coll.get("anchor", "head")
        kind = {"belt": "belts", "wings": "wings"}.get(anchor, "buddies" if buddy else "hats")
        quads, count = baker.bake(entry, kind)
    except ValueError as error:
        raise SystemExit(f"FEHLER: {error}")
    with open(os.path.join(folder, "entry.json"), "w", encoding="utf-8") as handle:
        json.dump({"kind": kind, "entry": entry}, handle, ensure_ascii=False, indent=1)
    names = {}
    for obj in coll.objects:
        if obj.type == "MESH":
            size = [round(v, 2) for v in obj.dimensions]
            names.setdefault(obj.name.split(".")[0], []).append(f"B{size[0]} T{size[1]} H{size[2]}")
    for name, sizes in sorted(names.items()):
        print("WÜRFEL", name, "×", len(sizes), sorted(set(sizes))[:4])
    print("ZAHLEN", json.dumps(count, ensure_ascii=False))
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(folder, cosmetic + ".blend"), compress=True)
    if not views:
        return

    coll.hide_render = True
    shown = quads_object(entry, quads, anchor, 0)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    use_gpu(scene)
    scene.cycles.samples = 12
    scene.cycles.use_denoising = False
    scene.cycles.max_bounces = 2
    scene.render.threads_mode = "FIXED"
    scene.render.threads = 2
    scene.render.resolution_x = scene.render.resolution_y = 420
    # Modell formatfüllend: Mittelpunkt und Größe aus den Flächen
    points = [v.co for v in shown.data.vertices]
    low = Vector([min(p[i] for p in points) for i in range(3)])
    high = Vector([max(p[i] for p in points) for i in range(3)])
    center, near = (low + high) / 2, max((high - low).length * 2.9, 16)
    far = 125.0
    shots = [
        (center, -30, 18, near), (center, 0, 5, near), (center, 150, 20, near),
        (center, 80, 8, near), (Vector((0, 0, -4)), -30, 12, far), (Vector((0, 0, -4)), 145, 12, far),
    ]
    for i, (target, turn, tilt, distance) in enumerate(shots):
        h.look_at(tuple(target), turn=turn, tilt=tilt, distance=distance)
        scene.render.image_settings.file_format = "PNG"
        scene.render.filepath = os.path.join(folder, f"_view{i}.png")
        bpy.ops.render.render(write_still=True)


main()
