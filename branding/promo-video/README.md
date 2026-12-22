# Werbevideo

90 Sekunden, 1920×1080, 60 Bilder/s, komplett aus Code: Hüte, Buddys, Emotes und Capes kommen direkt aus
`server/capes/*.json` und `launcher/public/capes`, die Modul-Symbole aus der Mod. Launcher- und Spielszenen sind
nachgebaut (keine Bildschirmaufnahmen), Skins, Welt, Musik und Geräusche eigens dafür gemacht.

```bash
npm install
node build.mjs && node serve.mjs          # Vorschau im Browser (ohne Ton)
node render.mjs --at 12,33.2              # einzelne Standbilder nach out/stills
node render.mjs                           # alle Bilder nach out/frames (braucht Playwright mit Chromium)
python3 music.py out/musik.wav            # Musik (braucht numpy und scipy)
python3 voice.py de_DE-thorsten-high.onnx # Sprecher über die Musik mischen -> out/ton.wav (braucht piper-tts)
ffmpeg -framerate 60 -i out/frames/%05d.jpg -i out/ton.wav -c:v libx264 -crf 17 -preset medium \
  -vf "scale=in_color_matrix=bt601:in_range=pc:out_color_matrix=bt709:out_range=tv,format=yuv420p" \
  -colorspace bt709 -color_primaries bt709 -color_trc bt709 -c:a aac -b:a 256k -shortest -movflags +faststart out/salami-werbevideo.mp4
```

Vorhandene Bilder überspringt `render.mjs`; nach einer Änderung also die betroffenen in `out/frames` löschen.
Die Stimme ist Thorsten-Voice (CC0), Datei von huggingface.co/rhasspy/piper-voices.

Szenen, Texte und Zeiten stehen in `src/main.js`; ändert sich eine Zeit, auch die Geräusche in `music.py` und die Sätze in `voice.py` anpassen.
Beim Aktualisieren prüfen: Minecraft-Versionen, Zahl der Module (75) und Performance-Mods (9).
