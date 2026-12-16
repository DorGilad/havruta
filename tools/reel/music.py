"""Original soundtrack for the Havruta Reel, synthesized from scratch (no samples, no third-party music).
120 BPM pop loop (C–G–Am–F), soft intro, drums drop at the logo reveal, effects on every scene change."""
import numpy as np, wave
SR = 44100; DUR = 30.0; N = int(SR * DUR)
rng = np.random.default_rng(7)
mix = np.zeros((N, 2))
t_all = np.arange(N) / SR

def add(sig, at, gain=1.0, pan=0.0):
    i = int(at * SR); sig = sig[: max(0, N - i)]
    if len(sig) == 0: return
    l, r = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
    mix[i:i + len(sig), 0] += sig * gain * l * 1.41
    mix[i:i + len(sig), 1] += sig * gain * r * 1.41

def env(n, a=0.005, d=0.3):
    t = np.arange(n) / SR
    return np.minimum(1, t / max(a, 1e-6)) * np.exp(-t / d)

def bandpass(x, lo, hi):
    X = np.fft.rfft(x); f = np.fft.rfftfreq(len(x), 1 / SR)
    X[(f < lo) | (f > hi)] = 0
    return np.fft.irfft(X, len(x))

hz = lambda m: 440 * 2 ** ((m - 69) / 12)
BEAT = 0.5; BAR = 2.0
# chords as MIDI: C, G, Am, F
CHORDS = [[60, 64, 67], [55, 59, 62], [57, 60, 64], [53, 57, 60]]
ROOTS = [36, 31, 33, 29]
DROP, END = 3.2, 28.6

def kick():
    n = int(0.35 * SR); t = np.arange(n) / SR
    f = 45 + 85 * np.exp(-t / 0.04)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * env(n, 0.001, 0.12)

def clap():
    n = int(0.25 * SR); x = bandpass(rng.standard_normal(n), 900, 4500)
    return x / np.abs(x).max() * env(n, 0.002, 0.07)

def hat(open_=False):
    n = int((0.18 if open_ else 0.06) * SR); x = bandpass(rng.standard_normal(n), 6000, 15000)
    return x / np.abs(x).max() * env(n, 0.001, 0.06 if open_ else 0.018)

def bass(m, length):
    n = int(length * SR); t = np.arange(n) / SR; f = hz(m)
    x = sum(np.sin(2 * np.pi * f * k * t) / k for k in range(1, 5))
    return x * env(n, 0.004, 0.18)

def pluck(m, length=0.45):
    n = int(length * SR); t = np.arange(n) / SR; f = hz(m)
    x = np.sin(2 * np.pi * f * t) + 0.35 * np.sin(2 * np.pi * 4 * f * t) * np.exp(-t / 0.05) + 0.2 * np.sin(2 * np.pi * 2 * f * t)
    return x * env(n, 0.002, 0.16)

def pad(chord, length):
    n = int(length * SR); t = np.arange(n) / SR
    x = sum(np.sin(2 * np.pi * hz(m) * t + 0.3 * np.sin(2 * np.pi * 0.25 * t)) + 0.5 * np.sin(2 * np.pi * hz(m) * 1.003 * t) for m in chord)
    a = np.minimum(1, t / 0.4) * np.minimum(1, (length - t) / 0.4)
    return x * a / len(chord)

def whoosh(length=0.6, up=True):
    n = int(length * SR); x = rng.standard_normal(n); out = np.zeros(n); seg = n // 12
    for k in range(12):
        c = 400 * (2 ** (k / 2.2 if up else (11 - k) / 2.2))
        s = bandpass(x[k * seg:(k + 1) * seg + seg], c * 0.6, c * 1.6)[:seg]
        out[k * seg:(k + 1) * seg] = s
    t = np.arange(n) / SR
    shape = np.sin(np.pi * np.minimum(1, t / length)) ** 2
    return out / (np.abs(out).max() + 1e-9) * shape

def ding():
    n = int(1.2 * SR); t = np.arange(n) / SR
    x = sum(a * np.sin(2 * np.pi * f * t) * np.exp(-t / d) for f, a, d in [(1318.5, 1, .5), (2637, .35, .25), (3951, .15, .12)])
    y = np.zeros(n); off = int(0.11 * SR)
    y += x; y[off:] += 0.8 * (np.sin(2 * np.pi * 1760 * t[:-off]) * np.exp(-t[:-off] / .5))
    return y * 0.5

def riser(length):
    n = int(length * SR); t = np.arange(n) / SR
    tone = np.sin(2 * np.pi * np.cumsum(200 + 900 * (t / length) ** 2) / SR)
    noise = bandpass(rng.standard_normal(n), 2000, 9000)
    noise /= np.abs(noise).max()
    return (0.4 * tone + 0.6 * noise) * (t / length) ** 2.2

def sparkle():
    out = np.zeros(int(1.4 * SR))
    for i, m in enumerate([84, 88, 91, 96, 100]):
        p = pluck(m, 0.9) * 0.6; s = int(i * 0.06 * SR); out[s:s + len(p)] += p[: len(out) - s]
    return out

# Pad all the way through, quiet in the intro and swelling after the drop
for b in range(int(DUR / BAR) + 1):
    at = b * BAR
    if at >= DUR: break
    add(pad(CHORDS[b % 4], BAR + 0.05), at, 0.10 if at < DROP else 0.08)

# Pluck arpeggio: sparse in the intro, 8ths after the drop
for i in range(int(DUR / (BEAT / 2))):
    at = i * BEAT / 2
    if at >= END + 0.5: break
    chord = CHORDS[int(at // BAR) % 4]
    pattern = [0, 2, 1, 2, 0, 2, 1, 2]
    if at < DROP and i % 2: continue
    note = chord[pattern[i % 8]] + 12
    add(pluck(note), at, 0.16 if at < DROP else 0.13, pan=0.25 if i % 2 else -0.25)

# Drums and bass after the drop
beat0 = DROP
k = 0
while beat0 + k * BEAT < END:
    at = beat0 + k * BEAT
    add(kick(), at, 0.9)
    if k % 2 == 1: add(clap(), at, 0.35, pan=0.1)
    add(hat(), at + BEAT / 2, 0.12, pan=-0.3)
    add(hat(k % 4 == 3), at + BEAT / 4 * 3, 0.07, pan=0.3)
    root = ROOTS[int(at // BAR) % 4]
    add(bass(root, BEAT * 0.45), at, 0.32)
    add(bass(root + 12, BEAT * 0.3), at + BEAT / 2, 0.18)
    k += 1

# Effects synced to the picture
add(riser(1.4), DROP - 1.4, 0.35)
for at in [3.2, 6.2, 10.0, 14.0, 18.0, 22.4, 25.8]:
    add(whoosh(0.55), at - 0.3, 0.22, pan=-0.2)
add(ding(), 11.05, 0.45, pan=0.15)
add(sparkle(), 26.7, 0.5)
add(sparkle(), 3.35, 0.3)

# Final chord rings out
add(pad(CHORDS[0], 1.6), END, 0.12)
add(pluck(72, 1.2) + pluck(76, 1.2) + pluck(79, 1.2), END, 0.18)

# Master: fade out, gentle saturation, normalize to -1 dBFS
fade = np.ones(N); fs = int(1.2 * SR); fade[-fs:] = np.linspace(1, 0, fs) ** 1.5
mix *= fade[:, None]
mix = np.tanh(mix * 1.3)
mix /= np.abs(mix).max() / 0.89
pcm = (mix * 32767).astype(np.int16)
with wave.open('music.wav', 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
print('ok', pcm.shape)
