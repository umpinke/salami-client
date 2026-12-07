import json, sys
FONT = {
 'M':["101","111","111","101","101"], 'E':["111","100","110","100","111"], 'R':["110","101","110","101","101"],
 'Y':["101","101","010","010","010"], 'C':["011","100","100","100","011"], 'H':["101","101","111","101","101"],
 'I':["111","010","010","010","111"], 'S':["011","100","010","001","110"], 'T':["111","010","010","010","010"],
 'A':["010","101","111","101","101"],
}
P = 0.55
def r(v): return round(v, 3)
def rects(word):
    """Pixelrechtecke (Spalte, Zeile, Breite, Höhe) eines Wortes, Zeilen-Läufe zusammengefasst."""
    grid = [""] * 5
    for i, ch in enumerate(word):
        for y in range(5):
            grid[y] += FONT[ch][y] + ("0" if i < len(word) - 1 else "")
    runs = []
    for y in range(5):
        x = 0
        while x < len(grid[y]):
            if grid[y][x] == "1":
                s = x
                while x < len(grid[y]) and grid[y][x] == "1": x += 1
                runs.append([s, y, x - s, 1])
            else: x += 1
    merged = []
    for run in runs:
        for m in merged:
            if m[0] == run[0] and m[2] == run[2] and m[1] + m[3] == run[1]:
                m[3] += 1; break
        else: merged.append(run)
    return merged, len(grid[0])
def word_boxes(word, top, z, depth, back):
    rs, width = rects(word)
    left = -width * P / 2
    out = []
    for cx, cy, w, h in rs:
        x = left + cx * P
        if back: x = -(x + w * P)   # von hinten gelesen spiegeln
        out.append([r(x), r(top + cy * P), r(z), r(w * P), r(h * P), r(depth)])
    return out
FRONT, BACK = -2.5, -1.0   # Vorderseite / Rückseite des Schilds (z)
def sign_prop():
    z = FRONT; d = BACK - FRONT
    return {"on": "body", "parts": [
        {"color": "#6b4a26", "boxes": [[-0.8, -15, z + 0.2, 1.6, 8.5, d - 0.4]]},          # Pfosten
        {"color": "#b8925a", "boxes": [[-11, -25, z, 22, 10, d]]},                        # Brett
        {"color": "#8f6a3a", "boxes": [[-11, -15.3, z - 0.05, 22, 0.3, d + 0.1], [-11, -25, z - 0.05, 22, 0.3, d + 0.1],
                                       [-11.3, -25, z - 0.05, 0.3, 10, d + 0.1], [11, -25, z - 0.05, 0.3, 10, d + 0.1]]},
        {"color": "#f4f8ff", "boxes": [[-11.4, -25.6, z - 0.2, 22.8, 0.6, d + 0.4], [-9, -26.1, z - 0.1, 4, 0.5, d + 0.2],
                                       [3, -26, z - 0.1, 5, 0.4, d + 0.2]]},             # Schnee oben
        {"color": "#1d6b34", "boxes": [[7.6, -24.4, z - 0.15, 1.4, 0.8, 0.3], [8.7, -23.8, z - 0.15, 0.8, 1.4, 0.3]]},  # Stechpalme
        {"color": "#d42a2a", "boxes": [[8.5, -24.3, z - 0.3, 0.5, 0.5, 0.3]]},
        {"color": "#c8202a", "boxes": word_boxes("MERRY", TOP1, FRONT - 0.2, 0.3, False)},
    ]}
TOP1, TOP2 = -23.6, -19.6
def text_prop(word, top, color, back):
    z = BACK - 0.1 if back else FRONT - 0.2
    return {"on": "body", "parts": [{"color": color, "boxes": word_boxes(word, top, z, 0.3, back)}]}
emote = {
  "id": "merry_christmas",
  "names": {"en_us": "Merry Christmas", "de_de": "Frohe Weihnachten"},
  "loop": True,
  "icon": 1.0,
  "reward": "xmas2026",
  "tracks": {
    "right_arm": {"keys": [{"t": 0, "rot": [0, 0, 5]}, {"t": 0.45, "rot": [-168, 0, 16]}]},
    "left_arm": {"keys": [{"t": 0, "rot": [0, 0, -5]}, {"t": 0.45, "rot": [-168, 0, -16]}]},
    "head": {"base": "current", "cycle": 2.4, "keys": [{"t": 0, "rot": [-6, 0, -4]}, {"t": 1.2, "rot": [-6, 0, 4]}]},
    "right_leg": {"cycle": 1.2, "keys": [{"t": 0, "rot": [0, 0, 0]}, {"t": 0.6, "rot": [0, 0, 3]}]},
    "left_leg": {"cycle": 1.2, "keys": [{"t": 0, "rot": [0, 0, -3]}, {"t": 0.6, "rot": [0, 0, 0]}]},
  },
  "props": [
    sign_prop(),
    text_prop("CHRISTMAS", TOP2, "#1f7a3a", False),
    text_prop("MERRY", TOP1, "#c8202a", True),
    text_prop("CHRISTMAS", TOP2, "#1f7a3a", True),
  ],
  "sounds": [{"t": 0.45, "sound": "bell"}],
}
for p in emote["props"]:
    n = sum(len(x["boxes"]) for x in p["parts"]); assert n <= 64, n
json.dump(emote, sys.stdout, indent=1)
