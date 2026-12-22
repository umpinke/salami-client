#!/usr/bin/env bash
# Baut und rendert ein Cosmetic: scripts/cosmetics/werkstatt.sh <id> [--no-texture] [--no-render]
# Immer nur ein Blender zugleich und mit Speicherdeckel (auf dem Server laufen Minecraft-Server).
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
id="$1"
blender="${BLENDER:-$HOME/tools/blender-4.2.5-linux-x64/blender}"
rm -f "$here/$id/entry.json"
exec 9>/tmp/salami-blender.lock
flock 9
systemd-run --user --scope -q -p MemoryMax=1500M -p MemorySwapMax=0 -p CPUQuota=200% \
  "$blender" -b --factory-startup -noaudio --python-exit-code 1 --python "$here/werkstatt.py" -- "$@" 2>&1 \
  | grep -v -E '^(Blender |Fra:|Saved:|Info:| Time:|$)' || true
[ -f "$here/$id/entry.json" ] || { echo "FEHLGESCHLAGEN: kein entry.json (Meldung oben)"; exit 1; }
if [ -f "$here/$id/_view5.png" ]; then
  python3 - "$here/$id" <<'P'
import glob, os, sys
from PIL import Image
folder = sys.argv[1]
files = sorted(glob.glob(folder + "/_view*.png"))
size = Image.open(files[0]).width
sheet = Image.new("RGB", (size * 3, size * 2))
for i, name in enumerate(files):
    sheet.paste(Image.open(name).convert("RGB"), (i % 3 * size, i // 3 * size))
    os.remove(name)
sheet.save(folder + "/preview.png")
print("BILD", folder + "/preview.png")
P
fi
