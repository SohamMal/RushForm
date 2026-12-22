"""Original sound effects for the reels, made from scratch with numpy. Run by cut_reels.py."""
import wave

import numpy as np

SR = 48000
rng = np.random.default_rng(7)


def t(seconds):
    return np.arange(int(seconds * SR)) / SR


def at(out, start, sound, gain=1.0):
    i = int(start * SR)
    n = min(len(sound), len(out) - i)
    out[i:i + n] += sound[:n] * gain


def click(pitch):
    x = t(0.035)
    return (rng.standard_normal(len(x)) * 0.5 + np.sin(2 * np.pi * pitch * x)) * np.exp(-x * 160)


def thud(pitch, seconds, decay):
    x = t(seconds)
    return np.sin(2 * np.pi * pitch * x * (1 - 0.35 * x / seconds)) * np.exp(-x * decay)


def ping(pitch, seconds, decay):
    x = t(seconds)
    return (np.sin(2 * np.pi * pitch * x) + 0.4 * np.sin(2 * np.pi * pitch * 2.76 * x)) * np.exp(-x * decay)


def swap():
    """Whoosh, a ratchet pulling up, then the clunk as the new position locks in."""
    out = np.zeros(int(0.9 * SR))
    x = t(0.45)
    noise = np.convolve(rng.standard_normal(len(x)), np.ones(14) / 14, "same")
    at(out, 0.0, noise * np.sin(np.pi * x / 0.45) ** 2, 0.9)
    for n in range(7):
        at(out, 0.03 + n * 0.042, click(1500 + 220 * n), 0.35 + 0.04 * n)
    at(out, 0.34, thud(120, 0.25, 18), 0.9)
    at(out, 0.34, ping(1244, 0.45, 9), 0.3)
    return out


def noise(seconds, smooth):
    return np.convolve(rng.standard_normal(len(t(seconds))), np.ones(smooth) / smooth, "same")


def horn(seconds):
    """A stadium air horn: three slightly sour, buzzy notes."""
    x = t(seconds)
    wobble = 1 + 0.004 * np.sin(2 * np.pi * 6 * x)
    tone = sum(np.tanh(3 * np.sin(2 * np.pi * pitch * wobble * x)) for pitch in (370, 466, 494))
    return tone * np.minimum(1, x * 60) * np.minimum(1, (seconds - x) * 25)


def fastest_moment(engine):
    """The engine winds down to nothing, two heartbeats, then horns and a crowd. `engine`: game sound, -1..1."""
    out = np.zeros(int(3.4 * SR))
    length = int(0.65 * SR)
    speed = np.linspace(1, 0, length) ** 1.3
    where = np.cumsum(speed)
    at(out, 0.0, np.interp(where, np.arange(len(engine)), engine) * np.linspace(1, 0.3, length), 1.3)
    for start, gain in ((0.72, 0.9), (0.9, 0.6), (1.08, 1.0), (1.24, 0.7)):
        at(out, start, thud(58, 0.2, 20), gain)
    hit = 1.35
    at(out, hit, thud(55, 1.2, 3), 1.2)
    for start, seconds in ((0.0, 0.13), (0.19, 0.13), (0.38, 0.75)):
        at(out, hit + start, horn(seconds), 0.22)
    x = t(2.0)
    swell = np.minimum(1, x * 3.5) * np.exp(-np.maximum(x - 0.9, 0) * 2.2)
    at(out, hit, (noise(2.0, 9) - noise(2.0, 90)) * swell, 1.1)
    for n in range(14):  # whistles in the crowd
        w = t(0.22)
        pitch = rng.uniform(1900, 3200)
        at(out, hit + rng.uniform(0.15, 1.4), np.sin(2 * np.pi * (pitch * w + 900 * w * w)) * np.sin(np.pi * w / 0.22), 0.05)
    return out


def rewind():
    """Tape running backwards: a rising whine with chatter, then the stop clunk."""
    out = np.zeros(int(1.3 * SR))
    x = t(1.15)
    rise = 500 + 1700 * (x / 1.15) ** 0.7 + 180 * np.sin(2 * np.pi * 17 * x)
    whine = np.sin(2 * np.pi * np.cumsum(rise) / SR)
    chatter = 0.6 + 0.4 * np.sign(np.sin(2 * np.pi * 23 * x))
    at(out, 0.0, (whine * 0.6 + noise(1.15, 3) * 0.5) * chatter * np.minimum(1, x * 30), 0.8)
    at(out, 1.14, click(900), 1.2)
    at(out, 1.16, thud(110, 0.14, 30), 1.0)
    return out


def end():
    out = np.zeros(int(1.6 * SR))
    for n, pitch in enumerate((523, 784, 1047)):
        at(out, n * 0.11, ping(pitch, 1.2, 4), 0.3)
    return out


def save(path, sound, peak):
    sound = (sound / np.abs(sound).max() * peak * 32767).astype("<i2")
    with wave.open(str(path), "wb") as f:
        f.setnchannels(1)
        f.setsampwidth(2)
        f.setframerate(SR)
        f.writeframes(sound.tobytes())


def write(folder):
    for name, make, peak in (("swap", swap, 0.75), ("rewind", rewind, 0.6), ("end", end, 0.45)):
        save(folder / f"{name}.wav", make(), peak)
