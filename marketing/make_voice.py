"""Cuts fillers and long pauses from raw/voice.m4a, cleans it, and writes work/timing.json."""
import json, os, subprocess, wave
import numpy as np

FFMPEG = os.path.expandvars(r"%LOCALAPPDATA%\Microsoft\WinGet\Packages\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe\ffmpeg-9.1-full_build\bin\ffmpeg.exe")
SR, LEAD, MAX_PAUSE, FADE = 48000, 0.2, 0.45, 0.25
START, END = 4.44, 39.0
FILLERS = [(11.40, 11.92), (20.75, 21.42)]          # "aaa" sounds (the first one is before START)
BLOCKS = [4.45, 9.2, 11.95, 14.3, 17.24, 21.45, 26.1, 30.3, 33.9]  # where each line begins

raw = subprocess.run([FFMPEG, "-v", "error", "-i", "raw/voice.m4a", "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"],
                     capture_output=True, check=True).stdout
x = np.frombuffer(raw, np.float32).copy()
# swap the old opening line (up to 8.85 s) for the re-recorded one; later cut times shift with it
OLD_END = 8.85
new = subprocess.run([FFMPEG, "-v", "error", "-ss", "1.25", "-t", "3.95", "-i", "raw/line1.m4a", "-ac", "1", "-ar", str(SR),
                      "-f", "f32le", "-"], capture_output=True, check=True).stdout
new = np.frombuffer(new, np.float32)
shift = len(new) / SR - OLD_END
x = np.concatenate([new, x[int(OLD_END * SR):]])
START, END = 0.0, END + shift
FILLERS = [(a + shift, b + shift) for a, b in FILLERS]
BLOCKS = [0.0] + [b + shift for b in BLOCKS[1:]]
hop = SR // 100
level = np.array([20 * np.log10(np.sqrt(np.mean(x[i:i + hop] ** 2)) + 1e-9) for i in range(0, len(x), hop)])
quiet = level < np.percentile(level, 95) - 32

keep = np.zeros(len(level), bool)
keep[int(START * 100):int(END * 100)] = True
for a, b in FILLERS:
    keep[int(a * 100):int(b * 100)] = False
run = 0
for i in range(len(level)):                         # shorten any pause to MAX_PAUSE
    if keep[i]:
        run = run + 1 if quiet[i] else 0
        if run > MAX_PAUSE * 100:
            keep[i] = False

out, i, ramp = [], 0, np.linspace(0, 1, SR // 100, dtype=np.float32)
while i < len(keep):
    if keep[i]:
        j = i
        while j < len(keep) and keep[j]:
            j += 1
        seg = x[i * hop:j * hop].copy()
        n = min(len(ramp), len(seg) // 2)
        seg[:n] *= ramp[:n]; seg[-n:] *= ramp[:n][::-1]
        out.append(seg)
        i = j
    else:
        i += 1
y = np.concatenate(out)
(np.clip(y, -1, 1) * 32767).astype(np.int16).tofile("work/voice_cut.raw")
subprocess.run([FFMPEG, "-v", "error", "-y", "-f", "s16le", "-ar", str(SR), "-ac", "1", "-i", "work/voice_cut.raw", "-af",
                "highpass=f=80,afftdn=nr=24:nf=-45:tn=1,equalizer=f=250:t=q:w=1:g=-2,equalizer=f=3500:t=q:w=1:g=2,"
                "equalizer=f=130:t=q:w=1:g=2,treble=g=2.5:f=9000,deesser=i=0.3,acompressor=threshold=-20dB:ratio=2.5:attack=10:release=180:makeup=2,"
                "agate=threshold=0.03:range=0.08:ratio=4:attack=5:release=180,loudnorm=I=-14:TP=-1.5:LRA=9", "-ar", str(SR), "work/voice_clean.wav"], check=True)

new_time = lambda t: keep[:int(t * 100)].sum() / 100
starts = [0.0] + [LEAD + new_time(t) - FADE / 2 for t in BLOCKS[1:]]
total = LEAD + len(y) / SR + 0.9
lengths = [round(starts[k + 1] - starts[k] + FADE, 3) for k in range(8)] + [round(total - starts[8], 3)]
json.dump({"lengths": lengths, "lead": LEAD}, open("work/timing.json", "w"))
print("voice", round(len(y) / SR, 2), "video", round(total, 2), lengths)
