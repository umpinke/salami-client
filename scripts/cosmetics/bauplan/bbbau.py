"""
Schreibt Blockbench-Modelle (.bbmodel, Format „Generic/Free“) aus Python – für Cosmetics, die Claude ohne
Oberfläche baut. Die Datei lässt sich danach ganz normal in Blockbench öffnen und weiterbearbeiten;
bb2salami.py macht daraus den Katalog-Eintrag.

    m = Model("chef_hat", "hats")
    g = m.group("muetze", origin=(0, 32, 0))
    m.cube("band", (-4.5, 31, -4.5), (4.5, 34, 4.5), {"all": "#f4efe4", "north": bild}, parent=g, k=2)
    m.save("chef_hat/chef_hat.bbmodel")

paint: "#rrggbb" oder {Fläche: Farbe | Funktion} mit Flächen all/north/south/east/west/up/down. Eine Funktion
bekommt (cols, rows) und gibt rows Zeilen mit je cols Farben zurück (None = durchsichtig), so wie man die
Fläche von außen sieht (oben/unten: Zeile 0 = hinten/vorn wie im Spiel, siehe FORMAT.md). k = Bildpunkte je Pixel.
"""
import base64
import math
import io
import json
import uuid as _uuid

from PIL import Image

SIDES = ("north", "south", "east", "west", "up", "down")


def _rgba(c):
    if c is None:
        return (0, 0, 0, 0)
    c = c.lstrip("#")
    return (int(c[0:2], 16), int(c[2:4], 16), int(c[4:6], 16), 255)


class Model:
    def __init__(self, name, kind):
        self.name, self.kind = name, kind
        self.elements, self.outliner, self.faces = [], [], []

    def group(self, name, origin=(0, 0, 0), rotation=None, parent=None):
        g = {"name": name, "origin": list(origin), "color": 0, "uuid": str(_uuid.uuid4()), "export": True,
             "mirror_uv": False, "isOpen": True, "locked": False, "visibility": True, "autouv": 0, "children": []}
        if rotation:
            g["rotation"] = list(rotation)
        (parent["children"] if parent else self.outliner).append(g)
        return g

    def cube(self, name, frm, to, paint, parent=None, origin=None, rotation=None, k=1):
        frm, to = [min(a, b) for a, b in zip(frm, to)], [max(a, b) for a, b in zip(frm, to)]
        el = {"name": name, "box_uv": False, "rescale": False, "locked": False, "render_order": "default",
              "allow_mirror_modeling": True, "from": frm, "to": to, "autouv": 0, "color": 0,
              "origin": list(origin or [(a + b) / 2 for a, b in zip(frm, to)]), "faces": {}, "type": "cube",
              "uuid": str(_uuid.uuid4())}
        if rotation:
            el["rotation"] = list(rotation)
        if isinstance(paint, str):
            paint = {"all": paint}
        w, h, d = (to[i] - frm[i] for i in range(3))
        size = {"north": (w, h), "south": (w, h), "east": (d, h), "west": (d, h), "up": (w, d), "down": (w, d)}
        for side in SIDES:
            p = paint.get(side, paint.get("all"))
            cols, rows = (max(1, math.ceil(v * k - 0.001)) for v in size[side])  # wie das Spiel kachelt
            if callable(p):
                pix = p(cols, rows)
            else:
                pix = [[p] * cols for _ in range(rows)]
            img = Image.new("RGBA", (cols, rows))
            img.putdata([_rgba(c) for row in pix for c in row])
            if side in ("up", "down"):
                img = img.rotate(180)
            self.faces.append((el, side, img))
        self.elements.append(el)
        (parent["children"] if parent else self.outliner).append(el["uuid"])
        return el

    def reference(self):
        """Spieler zum Ausrichten (wird von bb2salami übersprungen)."""
        g = self.group("_referenz")
        for name, a, b, c in (("kopf", (-4, 24, -4), (4, 32, 4), "#b5815f"), ("koerper", (-4, 12, -2), (4, 24, 2), "#2aa6a6"),
                              ("arm_r", (4, 12, -2), (8, 24, 2), "#b5815f"), ("arm_l", (-8, 12, -2), (-4, 24, 2), "#b5815f"),
                              ("bein_r", (0, 0, -2), (4, 12, 2), "#3c44aa"), ("bein_l", (-4, 0, -2), (0, 12, 2), "#3c44aa")):
            self.cube(name, a, b, c, parent=g)
        return g

    def _atlas(self):
        faces = sorted(self.faces, key=lambda f: -f[2].height)
        width = 64
        while True:
            x = y = shelf = 0
            spots = []
            for _, _, img in faces:
                if x + img.width > width:
                    x, y, shelf = 0, y + shelf, 0
                spots.append((x, y))
                x += img.width
                shelf = max(shelf, img.height)
            if y + shelf <= width:
                break
            width *= 2
        atlas = Image.new("RGBA", (width, width))
        for (el, side, img), (px, py) in zip(faces, spots):
            atlas.paste(img, (px, py))
            el["faces"][side] = {"uv": [px, py, px + img.width, py + img.height], "texture": 0}
        return atlas

    def save(self, path):
        with open(path, "w", encoding="utf-8") as f:
            json.dump(self._model(), f, indent=1)

    def plan(self, folder):
        """Schreibt <folder>/bauplan.json (Eintrag in Spiel-Koordinaten) aus dem Modell und <folder>/cosmetic.json."""
        import os
        import bb2salami
        with open(os.path.join(folder, "cosmetic.json"), encoding="utf-8") as f:
            meta = json.load(f)
        entry = bb2salami.Converter(self._model(), meta).entry(os.path.basename(os.path.normpath(folder)))
        with open(os.path.join(folder, "bauplan.json"), "w", encoding="utf-8") as f:
            json.dump({"kind": meta["kind"], "entry": entry}, f, ensure_ascii=False, indent=1)
        return entry

    def _model(self):
        atlas = self._atlas()
        buf = io.BytesIO()
        atlas.save(buf, "PNG")
        name = self.name + ".png"
        model = {
            "meta": {"format_version": "4.10", "model_format": "free", "box_uv": False},
            "name": self.name, "model_identifier": "", "visible_box": [1, 1, 0], "variable_placeholders": "",
            "variable_placeholder_buttons": [], "timeline_setups": [], "unhandled_root_fields": {},
            "resolution": {"width": atlas.width, "height": atlas.height},
            "elements": self.elements, "outliner": self.outliner,
            "textures": [{"path": "", "name": name, "folder": "", "namespace": "", "id": "0", "group": "",
                          "width": atlas.width, "height": atlas.height, "uv_width": atlas.width,
                          "uv_height": atlas.height, "particle": False, "use_as_default": True, "layers_enabled": False,
                          "sync_to_project": "", "render_mode": "default", "render_sides": "auto", "pbr_channel": "color",
                          "frame_time": 1, "frame_order_type": "loop", "frame_order": "", "frame_interpolate": False,
                          "visible": True, "internal": True, "saved": False, "uuid": str(_uuid.uuid4()),
                          "source": "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()}],
        }
        return model
