#!/usr/bin/env python3
"""Symbole und Salamischeibe des Cosmetics-Fensters.

Aufruf: garderobe.py <Ordner icons von lucide-react> [nur diese Symbole …]  (Lucide, ISC-Lizenz; braucht rsvg-convert).
Statt des Ordners geht auch eine .js-Datei mit allen Symbolen als {"name": "<path …/>"}.
"""
import json
import os
import re
import subprocess
import sys

OUT = os.path.join(os.path.dirname(__file__), "../../src/main/resources/assets/salami/textures/gui/mods/")
ICONS = {"flag": "tab_capes", "crown": "tab_hats", "shirt": "tab_belts", "feather": "tab_wings", "shield": "tab_shields",
	"cat": "tab_buddies", "users": "tab_minime", "hand": "tab_emotes", "heart": "heart", "rotate-3d": "menu_turn",
	"blocks": "menu_mods", "disc-3": "menu_music", "square-user-round": "tab_outfits",
	"glasses": "slot_face", "headphones": "slot_neck", "worm": "slot_tail", "save": "menu_save", "eye": "menu_eye",
	"ellipsis": "menu_more", "pencil": "menu_rename", "trash": "menu_delete", "smartphone": "menu_app", "gift": "menu_gift",
	"upload": "menu_upload", "user": "menu_user", "wifi-off": "menu_offline"}
META = '{"texture": {"blur": true, "clamp": true}}\n'


def render(svg, name, width, height):
	subprocess.run(["rsvg-convert", "-w", str(width), "-h", str(height), "-o", OUT + name + ".png"], input=svg.encode(), check=True)
	with open(OUT + name + ".png.mcmeta", "w") as f:
		f.write(META)


def shapes(path):
	if sys.argv[1].endswith(".js"):
		text = open(sys.argv[1]).read()
		return json.JSONDecoder().raw_decode(text[text.index("{"):])[0][os.path.basename(path)[:-4]]
	out = ""
	for tag, attrs in re.findall(r'\[\s*"(path|circle|rect|line|polyline|polygon|ellipse)",\s*\{(.*?)\}\s*\]', open(path).read(), re.S):
		out += "<%s %s/>" % (tag, " ".join('%s="%s"' % kv for kv in re.findall(r'(\w+):\s*"([^"]*)"', attrs) if kv[0] != "key"))
	assert out, path
	return out


for icon, name in ICONS.items():
	if sys.argv[2:] and icon not in sys.argv[2:]:
		continue
	body = shapes(os.path.join(sys.argv[1], icon + ".mjs"))
	for fill, suffix in [("none", "")] + ([("#fff", "_filled")] if icon == "heart" else []):
		render('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="%s" stroke="#fff" stroke-width="2" '
			'stroke-linecap="round" stroke-linejoin="round">%s</svg>' % (fill, body), name + suffix, 64, 64)

if sys.argv[2:]:
	sys.exit()
fat = "".join('<ellipse cx="%s" cy="%s" rx="%s" ry="%s" fill="#f8dcc9"/>' % (x, y, r, r * .42) for x, y, r in
	[(90, 55, 14), (150, 35, 10), (215, 50, 17), (290, 34, 12), (345, 58, 13), (265, 80, 12), (140, 82, 13), (60, 72, 7), (380, 48, 8), (200, 92, 8)])
render('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 430 120"><ellipse cx="215" cy="68" rx="213" ry="50" fill="#5b1212"/>'
	'<ellipse cx="215" cy="58" rx="213" ry="50" fill="#e9cdb4"/><ellipse cx="215" cy="57" rx="203" ry="45" fill="#c8322d"/>%s</svg>' % fat,
	"stage_slice", 430, 120)
