"""
Trägt fertige Cosmetics (<id>/entry.json) in die Kataloge unter server/capes ein; vorhandene ids werden ersetzt:
    blender -b --factory-startup --python scripts/cosmetics/eintragen.py -- <id> …
Buddys kommen zusätzlich als Schulter-Hut in hats.json (für ältere Spielversionen).
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, "..", "hats")]
import baker  # noqa: E402
import blender_hats as h  # noqa: E402

CAPES = os.path.join(HERE, "..", "..", "server", "capes")
for cosmetic in sys.argv[sys.argv.index("--") + 1 :]:
    with open(os.path.join(HERE, cosmetic, "entry.json"), encoding="utf-8") as handle:
        data = json.load(handle)
    kind, entry = data["kind"], data["entry"]
    for tex in entry.get("textures", {}).values():
        tex["palette"] = {k: v.lower() for k, v in tex["palette"].items()}
        if tex.get("texel") == 1:
            del tex["texel"]
        if tex.get("fit") is False:
            del tex["fit"]
    _, count = baker.bake(entry, belt=kind == "belts")
    if count["unused_textures"]:
        raise SystemExit(f"{cosmetic}: unbenutzte Texturen {count['unused_textures']}")
    if kind == "buddies":
        h._write_catalog(os.path.join(CAPES, "hats.json"), "hats", [entry], None, 64)
        entry = {k: v for k, v in entry.items() if k != "anchor"}
    h._write_catalog(os.path.join(CAPES, f"{kind}.json"), kind, [entry], None, 64)
    print("EINGETRAGEN", cosmetic, "→", kind, count["quads"], "Flächen")
