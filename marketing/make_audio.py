"""Synthesizes music, engine and effects, ducks them under the voice and muxes onto the cut."""
import json, os, subprocess, wave
import numpy as np

FFMPEG = os.path.expandvars(r"%LOCALAPPDATA%\Microsoft\WinGet\Packages\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe\ffmpeg-9.1-full_build\bin\ffmpeg.exe")
SR, XF = 48000, 0.25
rng = np.random.default_rng(7)
timing = json.load(open("work/timing.json"))
lengths = timing["lengths"]
cuts = [sum(lengths[:k]) - XF * k for k in range(9)]          # where each shot begins
total = cuts[8] + lengths[8]
N = int(total * SR)

def t_of(sec): return np.arange(int(sec * SR)) / SR
def add(track, at, sound, gain=1.0):
    i = max(0, int(at * SR)); n = min(len(sound), N - i)
    if n > 0: track[i:i + n] += gain * sound[:n]
def lowpass(x, fc):                                           # FFT low-pass, soft edge
    X = np.fft.rfft(x); f = np.fft.rfftfreq(len(x), 1 / SR)
    return np.fft.irfft(X / (1 + (f / fc) ** 4), len(x))
def highpass(x, fc): return x - lowpass(x, fc)

# ---- music: 128 bpm, four-on-the-floor, A-minor bass and stabs ----
beat = 60 / 128
music = np.zeros(N)
tt = t_of(0.3); kick = np.sin(2*np.pi*(45*tt + 90*(1-np.exp(-tt*30))/30)) * np.exp(-tt*14)
tt = t_of(0.05); hat = highpass(rng.standard_normal(len(tt)), 7000) * np.exp(-tt*90)
tt = t_of(0.18); clap = highpass(lowpass(rng.standard_normal(len(tt)), 6000), 900) * np.exp(-tt*28)
def note(freq, sec, fc, decay):
    tt = t_of(sec); saw = sum(np.sin(2*np.pi*freq*k*tt)/k for k in range(1, 14))
    return lowpass(saw, fc) * np.exp(-tt*decay) * np.minimum(1, tt*200)
roots = [55.0, 55.0, 43.65, 49.0]                             # A A F G
i = 0
while i * beat < total - 0.3:
    at, bar = i * beat, (i // 4) % 4
    full = i >= 4                                             # first bar is sparse
    add(music, at, kick, 0.9)
    add(music, at + beat/2, hat, 0.16)
    if full and i % 2 == 1: add(music, at, clap, 0.28)
    if full:
        add(music, at + beat/2, note(roots[bar], beat/2, 420, 6), 0.34)
        if i % 4 == 0:
            for m in (4, 4*1.1892, 4*1.4983):
                add(music, at, note(roots[bar]*m, beat*1.6, 1800, 3.5), 0.07)
    i += 1

# ---- engine: pitch climbs through gears, follows each shot ----
def engine(sec, rpm_from, rpm_to, shifts):
    tt = t_of(sec); phase = tt / sec * shifts
    saw_up = (phase % 1) if shifts > 1 else tt / sec
    f = rpm_from + (rpm_to - rpm_from) * saw_up
    f = f * (1 + 0.012*np.sin(2*np.pi*31*tt))
    ph = 2*np.pi*np.cumsum(f)/SR
    tone = sum(np.sin(ph*k + k)/k**0.8 for k in range(1, 12)) + 0.8*np.sin(ph*0.5)
    tone = np.tanh(tone * 1.4) + 0.12*lowpass(rng.standard_normal(len(tt)), 2500)
    env = np.minimum(1, np.minimum(tt/0.15, (sec-tt)/0.2))
    return lowpass(tone, 3200) * env
eng = np.zeros(N)
plan = [(95, 250, 3), (190, 300, 2), (110, 260, 3), (150, 270, 2), (230, 330, 2), (260, 120, 1), (140, 290, 2), (200, 320, 2)]
for k, (a, b, s) in enumerate(plan):
    add(eng, cuts[k], engine(lengths[k], a, b, s), 0.5)

# ---- effects ----
fx = np.zeros(N)
def whoosh(sec=0.55):
    tt = t_of(sec); n = rng.standard_normal(len(tt)); p = tt/sec
    x = highpass(lowpass(n, 1500), 250)*(1-p) + highpass(lowpass(n, 7000), 1800)*p
    return x * np.sin(np.pi*p)**3
def impact():
    tt = t_of(0.9)
    return np.sin(2*np.pi*(38*tt + 60*(1-np.exp(-tt*18))/18))*np.exp(-tt*5) + 0.5*lowpass(rng.standard_normal(len(tt)), 900)*np.exp(-tt*9)
def gravel(sec=2.0):
    tt = t_of(sec); grit = rng.standard_normal(len(tt)) * (rng.random(len(tt)) > 0.985) * 6
    x = highpass(lowpass(grit + 0.5*rng.standard_normal(len(tt)), 3500), 300)
    return x * np.minimum(1, tt*20) * np.exp(-tt*1.3)
def riser(sec=1.2):
    tt = t_of(sec); p = tt/sec
    return (highpass(rng.standard_normal(len(tt)), 2000)*0.6 + np.sin(2*np.pi*(200*tt + 500*tt**2))*0.25) * p**2
add(fx, 0.0, impact(), 0.9)                                   # opening hit
for c in cuts[1:]: add(fx, c - 0.22, whoosh(), 0.55)
add(fx, cuts[5] + 1.3, impact(), 0.8)                         # off into the gravel
add(fx, cuts[8] + 0.1, impact(), 1.0)                         # end card

# ---- voice, ducking, mix ----
MUSIC, ENGINE, FX = 0.0, 0.0, 0.14   # clean mix: voice plus soft hits and whooshes
w = wave.open("work/voice_clean.wav"); v = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(float)/32768
if w.getnchannels() == 2: v = v[::2]
voice = np.zeros(N); add(voice, timing["lead"], v)
env = np.sqrt(np.convolve(voice**2, np.ones(SR//20)/(SR//20), "same").clip(0))
talking = np.minimum(1, np.convolve((env > 0.02).astype(float), np.ones(SR//4)/(SR//4), "same")*1.6)
duck = 1 - 0.62*talking
bed = (MUSIC*music + ENGINE*eng) * duck + FX*fx * (1 - 0.3*talking)
bed *= np.minimum(1, (total - np.arange(N)/SR) / 1.2)         # fade out
# slight stereo width on the bed only; voice stays centred
d = int(0.012*SR)
left, right = voice + bed, voice + 0.85*bed + 0.15*np.r_[np.zeros(d), bed[:-d]]
st = np.stack([left, right], 1); st /= max(1.0, np.abs(st).max()/0.98)
(st*32767).astype(np.int16).tofile("work/mix.raw")
subprocess.run([FFMPEG, "-v", "error", "-y", "-f", "s16le", "-ar", str(SR), "-ac", "2", "-i", "work/mix.raw",
                "-af", "loudnorm=I=-14:TP=-1.5:LRA=11", "-ar", str(SR), "work/mix.wav"], check=True)
subprocess.run([FFMPEG, "-v", "error", "-y", "-i", "rushform-short-v6.mp4", "-i", "work/mix.wav", "-map", "0:v", "-map", "1:a",
                "-c:v", "copy", "-c:a", "aac", "-b:a", "256k", "-shortest", "-movflags", "+faststart", "rushform-short-v9.mp4"], check=True)
print("ok", round(total, 2))
