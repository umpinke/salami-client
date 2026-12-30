"""
Trägt fertige Cosmetics (<id>/entry.json) in die Kataloge unter server/capes ein; vorhandene ids werden ersetzt:
    python3 scripts/cosmetics/eintragen.py <id> …          (in Blender: blender -b --factory-startup --python … -- <id> …)
Buddys kommen zusätzlich als Schulter-Hut in hats.json (für ältere Spielversionen) – mit --nur-buddy nicht: Diese
Spielversionen sind kaum noch unterwegs, und die Plätze in hats.json sind für ältere Launcher knapp (die ersten 64 zählen).
"""
import json
import os
import sys
import types

try:
    import bpy  # noqa: F401
except ImportError:
    # blender_hats braucht Blender nur zum Bauen; für die Kataloge reichen leere Stellvertreter
    sys.modules["bpy"] = types.ModuleType("bpy")
    ersatz = types.ModuleType("mathutils")
    ersatz.Euler = ersatz.Matrix = ersatz.Vector = tuple
    sys.modules["mathutils"] = ersatz

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, "..", "hats")]
import baker  # noqa: E402
import blender_hats as h  # noqa: E402

CAPES = os.path.join(HERE, "..", "..", "server", "capes")
args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else sys.argv[1:]
only_buddy = "--nur-buddy" in args
for cosmetic in [a for a in args if not a.startswith("--")]:
    with open(os.path.join(HERE, cosmetic, "entry.json"), encoding="utf-8") as handle:
        data = json.load(handle)
    kind, entry = data["kind"], data["entry"]
    for tex in entry.get("textures", {}).values():
        tex["palette"] = {k: v.lower() for k, v in tex["palette"].items()}
        if tex.get("texel") == 1:
            del tex["texel"]
        if tex.get("fit") is False:
            del tex["fit"]
    _, count = baker.bake(entry, kind)
    if count["unused_textures"]:
        raise SystemExit(f"{cosmetic}: unbenutzte Texturen {count['unused_textures']}")
    if kind == "buddies":
        if not only_buddy:
            h._write_catalog(os.path.join(CAPES, "hats.json"), "hats", [entry], None, 128)
        entry = {k: v for k, v in entry.items() if k != "anchor"}
    h._write_catalog(os.path.join(CAPES, f"{kind}.json"), kind, [entry], None, 128)
    print("EINGETRAGEN", cosmetic, "→", kind, count["quads"], "Flächen")
