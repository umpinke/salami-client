"""Gruppenbild: mehrere Figuren mit Cosmetics nebeneinander.
blender -b --factory-startup --python gruppenbild.py -- <ausgabe.png> [--abstand=24] <id+id> <id+id:drehung> …"""
import json
import math
import os
import sys

import bpy
from mathutils import Euler, Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.argv, args = [*sys.argv[: sys.argv.index("--")], "--", "nichts"], sys.argv[sys.argv.index("--") + 1 :]
source = open(os.path.join(HERE, "werkstatt.py"), encoding="utf-8").read().rsplit("\nmain()", 1)[0]
exec(compile(source, os.path.join(HERE, "werkstatt.py"), "exec"))

out, groups = args[0], [a for a in args[1:] if not a.startswith("--")]
h.setup_scene()
figure = list(bpy.data.collections[h.REFERENCE].objects)
scene = bpy.context.scene
step = next((float(a.partition("=")[2]) for a in args if a.startswith("--abstand=")), 24)
for i, group in enumerate(groups):
    ids, _, turn = group.partition(":")
    place = Matrix.Translation(((i - (len(groups) - 1) / 2) * step, 0, 0)) @ Matrix.Rotation(math.radians(float(turn or 0)), 4, "Z")
    made = []
    for obj in figure:
        copy = obj.copy()
        scene.collection.objects.link(copy)
        made.append(copy)
    for cosmetic in ids.split("+"):
        data = json.load(open(os.path.join(HERE, cosmetic, "entry.json"), encoding="utf-8"))
        kind = data["kind"]
        quads, _ = baker.bake(data["entry"], kind)
        made.append(quads_object(data["entry"], quads, "shoulder" if kind == "buddies" else "head", 0))
    for obj in made:
        obj.matrix_world = place @ obj.matrix_basis
for obj in figure:
    obj.hide_render = True
bpy.ops.mesh.primitive_plane_add(size=2000, location=(0, 0, -24.02))
bpy.context.object.data.materials.append(h.material("#c9b9a6"))
sun = bpy.data.objects["Sonne"]
sun.rotation_euler = Euler((math.radians(48), 0, math.radians(-28)), "XYZ")
sun.data.energy, sun.data.angle = 2.6, 0.15
background = scene.world.node_tree.nodes["Background"]
background.inputs[0].default_value, background.inputs[1].default_value = (0.75, 0.78, 0.85, 1), 0.75
camera = scene.camera
camera.data.lens = 85
width = step * len(groups)
camera.location = (0, -width * 2.55, 14)
camera.rotation_euler = (Vector((0, 0, -6)) - camera.location).to_track_quat("-Z", "Y").to_euler()
scene.render.engine = "CYCLES"
use_gpu(scene)
scene.cycles.samples, scene.cycles.use_denoising, scene.cycles.max_bounces = 24, False, 3
scene.render.threads_mode, scene.render.threads = "FIXED", 2
scene.render.resolution_x, scene.render.resolution_y = 1500, int(1500 * 46 / width)
scene.render.filepath = out
bpy.ops.render.render(write_still=True)
