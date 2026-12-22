"""Sprecher zum Werbevideo: python3 voice.py <stimme.onnx> – spricht die Sätze mit Piper und mischt sie über out/musik.wav.
Stimme: Thorsten-Voice (CC0), https://huggingface.co/rhasspy/piper-voices (de/de_DE/thorsten/high)."""
import sys, wave
import numpy as np
from scipy.signal import resample_poly, butter, sosfilt
from piper import PiperVoice, SynthesisConfig
SR = 44100
# (Beginn, spätestes Ende, Text) – englische Wörter stehen als Lautschrift in [[…]]
LINES = [
 (.45, 2.6, "Dein [[mˈaɪnkraft.]]"), (3.0, 5.4, "Frisch aufgeschnitten."), (6.0, 9.8, "Das ist der Salami [[klˈaɪənt, ]]mit eigenem [[lˈɔːntʃɜ.]]"),
 (10.4, 13.8, "Profile, [[mˈɔds, skˈɪns ]]und [[kˈeːps: ]]alles an einem Ort."), (14.2, 17.8, "[[mˈɔds ]]legst du in den Korb. Der Rest kommt automatisch mit."),
 (18.2, 21.8, "Version wählen, auf Spielen drücken, los."), (22.6, 27.8, "Neun Performance [[mˈɔds ]]sind schon dabei. Für mehr Leistung, beim gleichen Aussehen."),
 (28.5, 31.8, "Im Spiel hast du alles im Blick,"), (32.2, 35.8, "und schiebst es, wohin du willst."),
 (36.3, 38.1, "Volle Helligkeit."), (38.3, 40.1, "Kein Nebel."), (40.3, 42.1, "Eigener Himmel."), (42.3, 44.1, "Und [[zˈuːm.]]"),
 (44.5, 47.9, "Fünfundsiebzig Module, jedes einzeln einstellbar."), (48.4, 51.9, "Dazu Hüte, die auch andere Spieler sehen."),
 (52.4, 55.9, "Animierte [[kˈeːps, ]]oder dein eigenes Bild."), (56.5, 61.8, "Baddis und Mini Mies begleiten dich auf Schritt und Tritt."),
 (62.6, 67.8, "Und mit achtundzwanzig [[ˈiːmoːts]] wird getanzt."), (68.5, 73.8, "Mit Freunden schreibst und telefonierst du direkt im Spiel."),
 (74.5, 79.8, "F acht drücken, und die letzten dreißig Sekunden sind gespeichert."), (80.5, 83.9, "Fair, quelloffen, und immer aktuell."),
 (84.6, 89.6, "Salami [[klˈaɪənt. ]]Hol dir deine Scheibe. Kostenlos."),
]
v = PiperVoice.load(sys.argv[1])
with wave.open("out/musik.wav") as w: music = np.frombuffer(w.readframes(w.getnframes()), "<i2").reshape(-1, 2) / 32768
voice = np.zeros(len(music))
for a, end, text in LINES:
    for speed in (1.1, 1.0, .94, .88, .82):
        x = np.concatenate([c.audio_float_array for c in v.synthesize(text, SynthesisConfig(length_scale=speed))]); x = resample_poly(x, SR, v.config.sample_rate)
        on = np.flatnonzero(np.abs(x) > .01); x = x[on[0]:on[-1] + 2000]
        if len(x) / SR <= end - a: break
    print(f"{a:5.1f} {len(x) / SR:4.1f}s von {end - a:.1f}s  x{speed}  {''.join(sum(v.phonemize(text), []))}", "" if len(x) / SR <= end - a else "  ZU LANG")
    x = sosfilt(butter(2, 85, "high", fs=SR, output="sos"), x); x *= .1 / np.sqrt((x[np.abs(x) > .02] ** 2).mean())
    i = int(a * SR); x = x[: len(voice) - i]; voice[i:i + len(x)] += x
voice = np.tanh(voice * 2.6) / 1.5
# Musik weicht der Stimme: Hüllkurve mit schnellem Anfang und weichem Ende
act = (np.abs(voice) > .015).astype(float); hop = 441; e = act[: len(act) // hop * hop].reshape(-1, hop).max(1); env = np.zeros(len(e)); s = 0.
for i, q in enumerate(e): s += (q - s) * (.25 if q > s else .035); env[i] = s
duck = 1 - .62 * np.interp(np.arange(len(voice)), np.arange(len(e)) * hop, env)
mix = music * duck[:, None] * .85 + voice[:, None]; mix = np.tanh(mix * 1.05); mix *= .89 / np.abs(mix).max()
with wave.open("out/ton.wav", "wb") as w: w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((mix * 32767).astype("<i2").tobytes())
on = act > 0; print("Stimme/Musik beim Sprechen: %.1f dB" % (20 * np.log10(np.sqrt((voice[on] ** 2).mean()) / np.sqrt(((music[on] * duck[on, None] * .85) ** 2).mean()))))
