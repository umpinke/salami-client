#!/usr/bin/env python3
"""Zeichnet die Symbole der Mod-Kacheln (weiß, 64 x 64; das Spiel färbt sie) aus Lucide (ISC-Lizenz).

Aufruf: python3 scripts/render_mod_icons.py   (braucht launcher/node_modules und rsvg-convert)
Neues Modul: hier Modul-ID -> Lucide-Name eintragen, sonst zeigt die Kachel das Puzzleteil.
"""
import json, pathlib, subprocess

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "mod/src/main/resources/assets/salami/textures/gui/mods"
ICONS = {
    "default": "puzzle", "star": "star", "star_filled": "star",
    "salami_theme": "pizza", "watermark": "stamp", "capes": "flag", "particles": "sparkles", "live_tracker": "radar",
    "gui_scale": "app-window", "crosshair": "crosshair", "block_outline": "box", "armor_hud": "shirt", "item_counter": "hash",
    "info_hud": "info", "combo_counter": "swords", "logo_overlay": "badge", "kits": "backpack", "side_shield": "shield-half",
    "hide_armor": "eye-off", "custom_sky": "cloud-sun", "overlay": "layers", "low_fire": "flame", "no_hurt_cam": "video",
    "hit_color": "droplet", "hitbox": "scan", "fullbright": "sun", "zoom": "zoom-in", "nametags": "tag", "keystrokes": "keyboard",
    "cps": "mouse-pointer-click", "potion_status": "flask-conical", "reach_display": "ruler", "shield_status": "shield",
    "toggle_sprint": "footprints", "free_look": "rotate-3d", "fov_changer": "telescope", "no_fog": "cloud-fog",
    "clear_water": "waves", "clear_lava": "flame-kindling",
    "time_changer": "sunrise", "weather_changer": "cloud-rain", "clear_background": "image", "item_physics": "package-open",
    "glint_colorizer": "wand-sparkles", "shiny_pots": "flask-round", "arrow_trail": "move-up-right", "tnt_timer": "bomb",
    "item_model": "hand", "light_level": "lightbulb", "health_indicators": "heart", "color_saturation": "palette",
    "motion_blur": "wind", "old_animations": "history", "scoreboard": "list-ordered", "titles": "heading", "clock": "clock",
    "speedometer": "gauge", "uptime": "hourglass", "day_counter": "calendar-days", "tps": "activity",
    "resource_pack_display": "package", "jump_reset": "chevrons-up", "music": "music", "auto_text": "message-square-quote",
    "streamer_mode": "cast", "no_advancement": "bell-off", "auto_reconnect": "refresh-cw", "confirm_disconnect": "log-out",
    "panic_disconnect": "siren", "chat_tweaks": "message-square", "tab_tweaks": "table-2", "borderless_fullscreen": "maximize",
    "friends": "users", "emotes": "smile", "hats": "hat-glasses", "belts": "sword", "wings": "feather", "shields": "shield-plus", "buddy": "paw-print", "minime": "person-standing",
    # Startmenü und Kopfleisten im Look „Anschnitt“
    "menu_hud": "monitor", "menu_configs": "sliders-vertical", "menu_panels": "panels-top-left", "menu_friends": "users",
    "menu_cosmetics": "crown", "menu_minigames": "dices", "menu_settings": "settings", "menu_search": "search", "menu_open": "chevron-right",
    # Zeichen in Knöpfen und Zeilen (gui/skin/Icons zeichnet sie im Look „Anschnitt“ statt der Pixel-Symbole)
    "menu_back": "arrow-left", "menu_left": "chevron-left", "menu_down": "chevron-down", "menu_close": "x", "menu_reset": "rotate-ccw",
    "menu_plus": "plus", "menu_check": "check", "menu_zoom_in": "zoom-in", "menu_zoom_out": "zoom-out", "menu_play": "play",
    "menu_pause": "pause", "menu_previous": "skip-back", "menu_next": "skip-forward", "menu_sound": "volume-2", "menu_muted": "volume-x", "menu_trophy": "trophy", "menu_lock": "lock",
    "menu_phone": "phone", "menu_mic": "mic", "menu_mic_off": "mic-off", "menu_camera": "video",
}
# Striche, die auch sehr klein (8 UI-Pixel) lesbar bleiben müssen
STROKES = {"menu_settings": "2.25", "menu_search": "2.5", "menu_open": "3", "menu_left": "3", "menu_down": "3", "menu_back": "2.25",
    "menu_close": "2.5", "menu_reset": "2.25", "menu_plus": "2.5", "menu_check": "3", "menu_zoom_in": "2.25", "menu_zoom_out": "2.25", "menu_play": "2.25",
    "menu_pause": "2.25", "menu_previous": "2.25", "menu_next": "2.25", "menu_sound": "2", "menu_muted": "2", "menu_trophy": "2", "menu_lock": "2.25", "menu_phone": "2.25", "menu_mic": "2.25",
    "menu_mic_off": "2.25", "menu_camera": "2.25"}
# kleine Scheibe neben „Salami“: wenige große Fettaugen
SLICE = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="49" fill="#5c1416"/>
<circle cx="50" cy="50" r="44" fill="#c93630"/><g fill="#f8ddcc"><ellipse cx="33" cy="30" rx="9" ry="7"/><ellipse cx="71" cy="45" rx="8" ry="9"/>
<ellipse cx="42" cy="72" rx="9" ry="7"/><ellipse cx="47" cy="50" rx="6" ry="5"/><ellipse cx="60" cy="22" rx="5" ry="4"/>
<ellipse cx="22" cy="54" rx="5" ry="6"/><ellipse cx="67" cy="73" rx="6" ry="6"/></g></svg>"""
data = json.loads((ROOT / "launcher/node_modules/@iconify-json/lucide/icons.json").read_text())
OUT.mkdir(parents=True, exist_ok=True)
for module, name in ICONS.items():
    name = data.get("aliases", {}).get(name, {}).get("parent", name)
    body = data["icons"][name]["body"].replace("currentColor", "#fff").replace('stroke-width="2"', f'stroke-width="{STROKES.get(module, "1.75")}"')
    if module == "star_filled":
        body = body.replace('fill="none"', 'fill="#fff"')
    svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">{body}</svg>'
    target = OUT / f"{module}.png"
    subprocess.run(["rsvg-convert", "-w", "64", "-h", "64", "-o", target], input=svg.encode(), check=True)
    # glatt statt pixelig verkleinern
    (OUT / f"{module}.png.mcmeta").write_text('{"texture": {"blur": true, "clamp": true}}\n')
subprocess.run(["rsvg-convert", "-w", "96", "-h", "96", "-o", OUT / "menu_slice.png"], input=SLICE.encode(), check=True)
(OUT / "menu_slice.png.mcmeta").write_text('{"texture": {"blur": true, "clamp": true}}\n')
print(len(ICONS), "Symbole")
