#!/usr/bin/env python3
"""Symbole und Salamischeibe des Cosmetics-Fensters.

Aufruf: garderobe.py <Ordner icons von lucide-react>  (Lucide, ISC-Lizenz; braucht rsvg-convert)
"""
import os
import re
import subprocess
import sys

OUT = os.path.join(os.path.dirname(__file__), "../../src/main/resources/assets/salami/textures/gui/mods/")
ICONS = {"flag": "tab_capes", "crown": "tab_hats", "shirt": "tab_belts", "feather": "tab_wings", "shield": "tab_shields",
	"cat": "tab_buddies", "users": "tab_minime", "hand": "tab_emotes", "heart": "heart", "rotate-3d": "menu_turn",
	"blocks": "menu_mods", "disc-3": "menu_music"}
META = '{"texture": {"blur": true, "clamp": true}}\n'


def render(svg, name, width, height):
	subprocess.run(["rsvg-convert", "-w", str(width), "-h", str(height), "-o", OUT + name + ".png"], input=svg.encode(), check=True)
	with open(OUT + name + ".png.mcmeta", "w") as f:
		f.write(META)


def shapes(path):
	out = ""
	for tag, attrs in re.findall(r'\[\s*"(path|circle|rect|line|polyline|polygon|ellipse)",\s*\{(.*?)\}\s*\]', open(path).read(), re.S):
		out += "<%s %s/>" % (tag, " ".join('%s="%s"' % kv for kv in re.findall(r'(\w+):\s*"([^"]*)"', attrs) if kv[0] != "key"))
	assert out, path
	return out


for icon, name in ICONS.items():
	body = shapes(os.path.join(sys.argv[1], icon + ".mjs"))
	for fill, suffix in [("none", "")] + ([("#fff", "_filled")] if icon == "heart" else []):
		render('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="%s" stroke="#fff" stroke-width="2" '
			'stroke-linecap="round" stroke-linejoin="round">%s</svg>' % (fill, body), name + suffix, 64, 64)

fat = "".join('<ellipse cx="%s" cy="%s" rx="%s" ry="%s" fill="#f8dcc9"/>' % (x, y, r, r * .42) for x, y, r in
	[(90, 55, 14), (150, 35, 10), (215, 50, 17), (290, 34, 12), (345, 58, 13), (265, 80, 12), (140, 82, 13), (60, 72, 7), (380, 48, 8), (200, 92, 8)])
render('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 430 120"><ellipse cx="215" cy="68" rx="213" ry="50" fill="#5b1212"/>'
	'<ellipse cx="215" cy="58" rx="213" ry="50" fill="#e9cdb4"/><ellipse cx="215" cy="57" rx="203" ry="45" fill="#c8322d"/>%s</svg>' % fat,
	"stage_slice", 430, 120)
