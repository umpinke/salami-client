"""Musik und Geräusche zum Werbevideo – komplett berechnet, keine fremden Aufnahmen. 120 BPM: ein Takt = 2 s."""
import sys, wave
import numpy as np
from scipy.signal import butter, sosfilt
SR, DUR = 44100, 90; N = SR * DUR; rng = np.random.default_rng(3)
dry, wet, sfx = np.zeros((N, 2)), np.zeros((N, 2)), np.zeros((N, 2))
hz = lambda m: 440 * 2 ** ((m - 69) / 12)
def tt(d): return np.arange(int(SR * d)) / SR
def flt(x, f, k="low", o=2): return sosfilt(butter(o, f, k, fs=SR, output="sos"), x)
def put(bus, x, at, g=1, pan=0):
    i = int(at * SR); 
    if i < 0 or i >= N: return
    x = x[: N - i]; bus[i:i + len(x), 0] += x * g * np.cos((pan + 1) * np.pi / 4) * 1.41; bus[i:i + len(x), 1] += x * g * np.sin((pan + 1) * np.pi / 4) * 1.41
t = tt(.4); KICK = np.sin(2 * np.pi * (48 * t + 26 * (1 - np.exp(-t * 32)) / 6)) * np.exp(-t * 9) + flt(rng.normal(size=len(t)), 3000) * np.exp(-t * 300) * .4
t = tt(.25); CLAP = flt(rng.normal(size=len(t)), [900, 4500], "band") * (np.exp(-t * 26) + .7 * (np.exp(-np.abs(t - .012) * 400) + np.exp(-np.abs(t - .024) * 400)))
t = tt(.08); HAT = flt(rng.normal(size=len(t)), 8000, "high") * np.exp(-t * 70); t = tt(.25); OHAT = flt(rng.normal(size=len(t)), 7500, "high") * np.exp(-t * 16)
def bass(m, d): t = tt(d); f = hz(m); x = sum(np.sin(2 * np.pi * f * k * t) / k * np.exp(-t * k * 2.2) for k in range(1, 9)); return np.tanh(x * 1.4) * np.minimum(1, t * 400) * np.minimum(1, (d - t) * 60)
def mar(m, d=.7): t = tt(d); f = hz(m); return (np.sin(2 * np.pi * f * t) * np.exp(-t * 7) + .35 * np.sin(2 * np.pi * f * 3.93 * t) * np.exp(-t * 22) + .12 * np.sin(2 * np.pi * f * 9.2 * t) * np.exp(-t * 50)) * np.minimum(1, t * 900)
def stab(ms, d=.32, a=9): t = tt(d); x = sum(np.sin(2 * np.pi * hz(m) * t + 1.6 * np.sin(2 * np.pi * hz(m) * t) * np.exp(-t * 8)) for m in ms); return x / len(ms) * np.exp(-t * a) * np.minimum(1, t * 500)
def pad(ms, d): t = tt(d); x = sum(np.sin(2 * np.pi * hz(m) * k * t * (1 + .0015 * s)) / k for m in ms for k in (1, 2, 3) for s in (-1, 1)); return x / len(ms) / 2 * np.minimum(1, t * 3) * np.minimum(1, (d - t) * 3)
CH = [(45, [60, 64, 67, 71]), (50, [60, 62, 66, 69]), (43, [59, 62, 66, 71]), (48, [59, 64, 67, 71])]     # Am7 D7 Gmaj7 Cmaj7
MEL = [[76, 0, 79, 76, 0, 74, 72, 0], [74, 0, 78, 0, 81, 78, 74, 0], [79, 0, 78, 74, 0, 71, 0, 74], [76, 74, 72, 0, 71, 0, 67, 0]]
sw = lambda i: i * .25 + (.03 if i % 2 else 0)
def lvl(b):   # (Trommel, Bass, Akkorde, Melodie, Fläche)
    s = b * 2
    if s < 6: return (0, .55 if s >= 2 else 0, 0, 0, .5)
    if s < 10: return (1, 1, 1, 0, .4)
    if s < 22: return (1, 1, .8, .7, 0)
    if s < 28: return (.5, 1, 0, .5, .5)
    if s < 44: return (1, 1, 1, .8 if s >= 36 else .45, .2)
    if s < 48: return (1, 1, 1, 0, .6)
    if s < 68: return (1, 1, 1, 1, .3)
    if s < 74: return (.35, .7, 0, .7, .9)
    if s < 80: return (1, 1, .9, .5, .2)
    if s < 84: return (.5, 1, .8, 0, .6)
    return (1, 1, 1, 1, .5) if s < 88 else (0, 0, 0, 0, 0)
for b in range(45):
    D, B, C, M, P = lvl(b); s = b * 2; root, ch = CH[b % 4]
    for q in range(4):
        if D >= .5: put(dry, KICK, s + q * .5, .85)
        if D and q % 2: put(dry, CLAP, s + q * .5, .5 * D); put(wet, CLAP, s + q * .5, .15 * D)
    for i in range(8):
        if D: put(dry, OHAT if i % 2 and D == 1 else HAT, s + sw(i), .13 * D, .25)
        if D == 1: put(dry, HAT, s + sw(i) + .125, .06, -.3)
    if s < 6:
        for i in range(8): put(dry, HAT, s + i * .25, .05 + .02 * (s / 2), .2)
    for i, n in enumerate([0, None, 12, 0, None, 7, 10 if b % 4 != 2 else 11, None]):
        if B and n is not None: put(dry, bass(root - 12 + n, .21), s + sw(i), .3 * B)
    for i in (0, 3, 6) if b % 2 else (1, 3, 5, 6):
        if C: x = stab(ch); put(dry, x, s + sw(i), .22 * C, -.2); put(wet, x, s + sw(i), .1 * C)
    for i, m in enumerate(MEL[b % 4]):
        if M and m: x = mar(m); put(dry, x, s + sw(i), .2 * M, .25); put(wet, x, s + sw(i), .1 * M)
    if P: put(dry, flt(pad(ch, 2.1), 1400), s, .13 * P); put(wet, pad(ch, 2.1), s, .05 * P)
for m in (45, 57, 60, 64, 67, 71, 76): put(dry, mar(m, 2) + stab([m], 2, 2.2) * .7, 88, .2); put(wet, mar(m, 2), 88, .12)
put(dry, KICK, 88, .9)
# ---------------------------------------------------------------- Geräusche
def chop(): t = tt(.3); return flt(rng.normal(size=len(t)), [250, 2600], "band") * np.exp(-t * 38) * 1.3 + np.sin(2 * np.pi * 95 * t) * np.exp(-t * 22) + np.sin(2 * np.pi * 3100 * t) * np.exp(-t * 18) * .07
def whoosh(d=.55): t = tt(d); x = rng.normal(size=len(t)); e = np.sin(np.pi * np.clip(t / d, 0, 1)) ** 2; return (flt(x, [500, 2200], "band") * e + flt(x, 4000, "high") * e ** 3 * .4)
def pop(f=520): t = tt(.12); return np.sin(2 * np.pi * (f * t + f * 2.5 * t * t)) * np.exp(-t * 34)
def click(): t = tt(.05); return flt(rng.normal(size=len(t)), [1500, 6000], "band") * np.exp(-t * 130) + np.sin(2 * np.pi * 1500 * t) * np.exp(-t * 160) * .5
def thud(): t = tt(.25); return np.sin(2 * np.pi * 120 * t * (1 - t)) * np.exp(-t * 18) + flt(rng.normal(size=len(t)), 900) * np.exp(-t * 40) * .8
def key(): t = tt(.16); return flt(rng.normal(size=len(t)), [700, 3000], "band") * (np.exp(-t * 90) + .5 * np.exp(-np.abs(t - .07) * 160))
def riser(d): t = tt(d); return flt(rng.normal(size=len(t)), 3000, "high") * (t / d) ** 3
F = lambda x, a, g, p=0: put(sfx, x, a, g, p)
for c in (1, 1.5, 2, 2.5, 3, 3.25, 3.5, 3.75): F(chop(), c, .85)
F(riser(.9), 4.1, .2)
for s in (5, 10, 22, 28, 36, 44, 48, 52, 56, 62, 68, 74, 80, 84): F(whoosh(), s - .32, .34)
for s in (22, 62, 80): F(thud(), s + .05, .9)
for a in (7, 7.25, 7.5): F(pop(440 + a * 40), a, .3)
for i in range(6): F(click(), 11.5 + i * .25, .25)
for a in (14.5, 15, 15.5, 17, 21): F(click(), a, .7); F(pop(600), a + .05, .22)
F(pop(760), 16, .35)
for i in range(7): F(click(), 18.9 + i * .2, .3)
for i in range(9): F(thud(), 23.2 + i * .375, .6); F(pop(380 + i * 45), 23.25 + i * .375, .2, .3 * (-1) ** i)
F(thud(), 27, 1.1)
for a in (29, 29.25, 29.5, 30, 30.5, 31): F(pop(500 + (a - 29) * 120), a, .28)
for a in (32.5, 33.5, 34.05, 35): F(click(), a, .5)
for i in range(4): F(click(), 36.95 + i * 2, .8); F(whoosh(.35), 36.85 + i * 2, .16)
for i in range(18): F(pop(420 + i * 28), 44.3 + i * .07, .12, (i % 5 - 2) / 4)
for i in range(8): F(pop(430 + 40 * (i % 4)), 48 + i * .5, .3)
for i in range(5): F(whoosh(.4), 53.95 + i * .12, .12, (i - 2) / 3)
for i in range(6): F(pop(500 + 30 * i), 56 + i, .28)
F(pop(300), 65, .5)
for i, a in enumerate((68.9, 69.4, 69.9, 70.4)): F(pop(560 + 120 * (i % 2)), a, .4)
for a in (71, 71.35, 71.7): t = tt(.28); F((np.sin(2 * np.pi * 880 * t) + np.sin(2 * np.pi * 1108 * t)) * np.exp(-t * 9), a, .13)
F(click(), 72, .6); F(key(), 76, 1.3); F(chop(), 76.05, .6); F(whoosh(), 78.2, .25)
for i in range(3): F(thud(), 80.75 + i * .5, .7)
F(pop(700), 85.5, .4); F(chop(), 86, .5)
# ---------------------------------------------------------------- Mischung
ir_t = tt(1.4); L = 2 ** int(np.ceil(np.log2(N + len(ir_t)))); rev = np.zeros_like(wet)
for c in (0, 1):
    ir = flt(rng.normal(size=len(ir_t)), 5000) * np.exp(-ir_t * 4.5); ir /= np.sqrt((ir ** 2).sum())
    rev[:, c] = np.fft.irfft(np.fft.rfft(wet[:, c], L) * np.fft.rfft(ir, L), L)[:N]
mix = np.tanh((dry * .8 + rev * .9 + sfx * .55) * .95); fade = np.ones(N); fade[-SR:] = np.linspace(1, 0, SR); mix *= fade[:, None]; mix *= .89 / np.abs(mix).max()
with wave.open(sys.argv[1] if len(sys.argv) > 1 else "out/musik.wav", "wb") as w: w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((mix * 32767).astype("<i2").tobytes())
