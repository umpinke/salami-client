"""Salami-Capes für salami-core (CapesModule) und den Launcher (Cape-Galerie, Vorlage).

Die animierten Capes (Neon, Prisma) sind in der Mod als Rechenvorschrift
gemalt (mod/src/main/java/dev/salamiclient/capes/art) und werden im Spiel in der gewählten
Auflösung berechnet. Dieses Skript lässt denselben Code laufen (branding/CapeExport.java,
braucht ein JDK 21+) und legt für den Launcher die Vorschau ab: ein Standbild und alle
Frames als WebP-Raster.

Die Vorlage zum Selbermalen entsteht hier direkt im Minecraft-Layout (64x32, hier 4-fach =
256x128): Cape-Box bei (0,0) mit 10x16x1, Elytra-Box bei (22,0) mit 10x20x2.

    python branding/generate_capes.py
"""

from __future__ import annotations

import os
import shutil
import subprocess
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent

S = 4  # Skalierung gegenüber 64x32

# Flächen im 64x32-Raster: (x, y, breite, höhe)
CAPE_FRONT = (1, 1, 10, 16)   # Außenseite, von hinten sichtbar
CAPE_BACK = (12, 1, 10, 16)   # Innenseite
ELYTRA_FRONT = (24, 2, 10, 20)
ELYTRA_BACK = (36, 2, 10, 20)


def box(area):
    x, y, w, h = area
    return (x * S, y * S, (x + w) * S - 1, (y + h) * S - 1)


TEMPLATE_SCALE = 8  # 512x256: groß genug für Beschriftungen, Verhältnis wie 64x32
TEMPLATE_OUT = ROOT / "launcher/src-tauri/assets/salami_cape_template.png"
LAUNCHER_CAPES = ROOT / "launcher/public/capes"
FONT = ROOT / "launcher/public/fonts/fredoka.ttf"

YELLOW = (255, 216, 0, 255)
CYAN = (0, 255, 255, 255)
BLUE = (0, 148, 255, 255)
TEMPLATE_RED = (255, 0, 0, 255)
ORANGE = (255, 120, 0, 255)
GREEN = (40, 162, 0, 255)
PURPLE = (216, 0, 255, 255)

# Cape-Box 10x16x1 bei (0,0): (Bereich im 64x32-Raster, Farbe, Beschriftung, gedreht)
TEMPLATE_CAPE = [
    ((1, 0, 10, 1), YELLOW, "Oben", False),
    ((11, 0, 10, 1), CYAN, "Unten", False),
    ((0, 1, 1, 16), YELLOW, "Links", True),
    ((1, 1, 10, 16), BLUE, "Vorne", False),
    ((11, 1, 1, 16), YELLOW, "Rechts", True),
    ((12, 1, 10, 16), TEMPLATE_RED, "Hinten", False),
]

# Elytra (Box 10x20x2 bei (22,0)): Minecraft zeichnet nur diese Pixel – dieselbe Form wie
# die Original-Elytra (textures/entity/equipment/wings/elytra.png). Zeile -> Spaltenbereiche.
ELYTRA_ROWS = {
    0: [(31, 39)], 1: [(32, 33)], 2: [(34, 41)], 3: [(34, 42)],
    4: [(35, 43)], 5: [(35, 43)], 6: [(35, 43)],
    7: [(35, 44)], 8: [(35, 44)], 9: [(35, 44)], 10: [(35, 44)],
    **{y: [(22, 22), (36, 45)] for y in range(11, 16)},
    **{y: [(22, 22), (37, 45)] for y in range(16, 19)},
    19: [(22, 22), (38, 45)], 20: [(22, 22), (38, 45)], 21: [(22, 22), (39, 45)],
}


def elytra_part(x: int, y: int) -> str | None:
    """Seite eines benutzten Elytra-Pixels (wie in der Vorlage beschriftet)."""
    if not any(a <= x <= b for a, b in ELYTRA_ROWS.get(y, [])):
        return None
    if y == 0:
        return "top" if x <= 33 else "bottom"
    if y == 1:
        return "top"
    if x == 22:
        return "left"
    if x <= 35:
        return "right"
    return "front"


ELYTRA_STYLE = {"top": ORANGE, "bottom": CYAN, "left": GREEN, "right": GREEN, "front": PURPLE}
# Beschriftung je Elytra-Seite: (Mitte im 64x32-Raster, Text, gedreht)
ELYTRA_LABELS = [
    ((32.9, 0.9), "Oben", False),
    ((37.0, 0.5), "Unten", False),
    ((35.0, 6.5), "Rechts", True),
    ((40.8, 9.0), "Vorne", False),
    ((22.5, 16.5), "Links", True),
]


def _label(img: Image.Image, center, text: str, size: int, rotated: bool) -> None:
    """Schwarze Beschriftung, bei schmalen Streifen um 90° gedreht."""
    from PIL import ImageFont

    font = ImageFont.truetype(str(FONT), size)
    probe = ImageDraw.Draw(img).textbbox((0, 0), text, font=font, anchor="lt")
    w, h = probe[2] - probe[0] + 2, probe[3] - probe[1] + 2
    layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    ImageDraw.Draw(layer).text((1, 1), text, font=font, fill=(0, 0, 0, 255), anchor="lt")
    if rotated:
        layer = layer.rotate(-90, expand=True)
    cx, cy = center
    img.alpha_composite(layer, (round(cx - layer.width / 2), round(cy - layer.height / 2)))


def template() -> Image.Image:
    """Vorlage zum Selbermalen: Cape + Elytra, jede Seite eigene Farbe + Beschriftung, Rest durchsichtig."""
    s = TEMPLATE_SCALE
    img = Image.new("RGBA", (64 * s, 32 * s), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    for (x, y, w, h), color, _, _ in TEMPLATE_CAPE:
        draw.rectangle((x * s, y * s, (x + w) * s - 1, (y + h) * s - 1), fill=color)
    for y, ranges in ELYTRA_ROWS.items():
        for a, b in ranges:
            for x in range(a, b + 1):
                draw.rectangle((x * s, y * s, (x + 1) * s - 1, (y + 1) * s - 1), fill=ELYTRA_STYLE[elytra_part(x, y)])
    for (x, y, w, h), _, label, rotated in TEMPLATE_CAPE:
        big = w >= 10 and h >= 10
        _label(img, ((x + w / 2) * s, (y + h / 2) * s - (3 * s if big else 0)), label, 16 if big else 9, rotated)
    for (cx, cy), label, rotated in ELYTRA_LABELS:
        _label(img, (cx * s, cy * s), label, 14 if label == "Vorne" else 9, rotated)
    return img


ART = ROOT / "mod/src/main/java/dev/salamiclient/capes/art"
ANIMATION_INFO = ROOT / "launcher/src/components/salami-capes/animated-capes.json"
# Launcher-Vorschau: große Frames (ganzer Ausschnitt, 3D-Vorschau) und kleine (nur Außenseite, Karten)
SHEET_SCALE, SHEET_COLUMNS = 15, 8
FACE_SCALE, FACE_COLUMNS = 16, 9
WEBP_QUALITY = 82


def jdk_tool(name: str) -> str:
    """javac/java aus JAVA_HOME oder dem PATH."""
    home = os.environ.get("JAVA_HOME")
    if home:
        tool = Path(home) / "bin" / name
        if tool.exists() or tool.with_suffix(".exe").exists():
            return str(tool)
    found = shutil.which(name)
    if not found:
        raise SystemExit(f"{name} nicht gefunden – JDK 21+ installieren oder JAVA_HOME setzen")
    return found


def animated() -> None:
    """Gemalte Capes aus der Mod: Standbild + Frames für die Vorschau im Launcher."""
    with tempfile.TemporaryDirectory() as tmp:
        classes, out = Path(tmp) / "classes", Path(tmp) / "out"
        sources = [str(p) for p in sorted(ART.glob("*.java"))] + [str(ROOT / "branding/CapeExport.java")]
        subprocess.run([jdk_tool("javac"), "-encoding", "UTF-8", "-d", str(classes), *sources], check=True)
        subprocess.run(
            [jdk_tool("java"), "-Xmx900m", "-cp", str(classes), "CapeExport", "frames", str(out),
             str(SHEET_SCALE), str(SHEET_COLUMNS), str(FACE_SCALE), str(FACE_COLUMNS)],
            check=True, stdout=subprocess.DEVNULL,
        )
        for image in sorted(out.glob("*.png")):
            if image.name.endswith((".frames.png", ".face.png")):
                target = LAUNCHER_CAPES / image.name.replace(".png", ".webp")
                Image.open(image).save(target, "WEBP", quality=WEBP_QUALITY, method=6)
            else:
                target = LAUNCHER_CAPES / image.name
                Image.open(image).save(target, optimize=True)
            print(target.relative_to(ROOT), f"{target.stat().st_size // 1024} KB")
        ANIMATION_INFO.write_text((out / "capes.json").read_text(encoding="utf-8"), encoding="utf-8", newline="\n")
        print(ANIMATION_INFO.relative_to(ROOT))


def main() -> None:
    LAUNCHER_CAPES.mkdir(parents=True, exist_ok=True)
    TEMPLATE_OUT.parent.mkdir(parents=True, exist_ok=True)
    template().save(TEMPLATE_OUT)
    print(TEMPLATE_OUT.relative_to(ROOT))
    animated()


if __name__ == "__main__":
    main()
