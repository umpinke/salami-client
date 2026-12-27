"""Form aus bauplan.json (python3 bauen.py), gebaut in Blender über werkstatt.sh."""
import bauplan.blender_plan as plan


def build(h):
    plan.build(h, __file__)
