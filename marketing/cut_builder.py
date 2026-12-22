"""12-second 'I built this' test reel: full-screen moments from raw/Marina-night.mp4. Run: python cut_builder.py"""
import os
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
RAW = HERE / "raw" / "Marina-night.mp4"
WORK = HERE / "work" / "marina" / "builder"
OUT = HERE / "reels" / "marina" / "v2" / "8-i-built-this.mp4"
FFMPEG = os.path.expandvars(
    r"%LOCALAPPDATA%\Microsoft\WinGet\Packages\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe"
    r"\ffmpeg-9.1-full_build\bin\ffmpeg.exe"
)
LIME, WHITE, NAVY = (198, 244, 50), (255, 255, 255), (11, 18, 38)
# (start in the recording, white line, lime line); each shot lasts 4 s
SHOTS = [(313.2, "I BUILT THIS", "RACING GAME"), (344.5, "IT RUNS IN", "YOUR BROWSER"), (397.0, "I FINISHED P6.", "CAN YOU BEAT IT?")]
WORK.mkdir(parents=True, exist_ok=True)
inputs, chain, joined = [], "", ""
for i, (start, top, bottom) in enumerate(SHOTS):
    im = Image.new("RGBA", (1080, 1920))
    d = ImageDraw.Draw(im)
    lines = [(270, top, 100, WHITE), (392, bottom, 100, LIME)]
    if i == 2:
        lines.append((1500, "PLAY FREE - LINK IN BIO", 58, WHITE))
    for y, words, size, colour in lines:
        font = ImageFont.truetype(r"C:\Windows\Fonts\seguibli.ttf", size)
        d.text(((1080 - d.textlength(words, font=font)) / 2, y), words, font=font, fill=colour,
               stroke_width=8, stroke_fill=NAVY)
    im.save(WORK / f"text{i}.png")
    inputs += ["-ss", str(start), "-t", "4", "-i", str(RAW), "-i", str(WORK / f"text{i}.png")]
    chain += (f"[{2 * i}:v]fps=30,crop=675:1200:622:0,scale=1080:1920:flags=lanczos,setsar=1[g{i}];"
              f"[g{i}][{2 * i + 1}:v]overlay[v{i}];"
              f"[{2 * i}:a]apad,atrim=0:4,afade=t=in:d=0.06,afade=t=out:st=3.9:d=0.1[a{i}];")
    joined += f"[v{i}][a{i}]"
chain += f"{joined}concat=n={len(SHOTS)}:v=1:a=1[v][au];[au]loudnorm=I=-14:TP=-1.5:LRA=11[a]"
subprocess.run([FFMPEG, "-v", "error", "-y", *inputs, "-filter_complex", chain, "-map", "[v]", "-map", "[a]",
                "-c:v", "libx264", "-crf", "19", "-preset", "medium", "-pix_fmt", "yuv420p",
                "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-movflags", "+faststart", str(OUT)], check=True)
print(OUT)
