"""Gameplay-only vertical reel from the frames of capture_reel.mjs. Run: python build_reel.py"""
import os
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = Path(__file__).resolve().parent
REEL = HERE / "work" / "reel"
OUT = HERE / "rushform-reel-gameplay-v1.mp4"
FFMPEG = os.path.expandvars(
    r"%LOCALAPPDATA%\Microsoft\WinGet\Packages\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe"
    r"\ffmpeg-9.1-full_build\bin\ffmpeg.exe"
)
LIME, WHITE, NAVY = (198, 244, 50), (255, 255, 255), (11, 18, 38)

# shot, first frame, frame count, caption lines (text, size, colour)
CUTS = [
    ("pack", 60, 90, [("I BUILT THIS", 112, WHITE), ("RACING GAME", 112, LIME)]),
    ("start", 15, 108, [("20 CARS", 120, WHITE), ("I START LAST", 96, LIME)]),
    ("pod", 120, 90, [("BRAKE LATE", 120, WHITE), ("OR PAY FOR IT", 88, LIME)]),
    ("cockpit", 96, 54, [("300+ KM/H", 130, LIME)]),
    ("pack", 195, 75, [("WHAT SHOULD", 108, WHITE), ("I ADD NEXT?", 108, LIME)]),
]


def caption(index, lines):
    im = Image.new("RGBA", (1080, 1920))
    shadow = Image.new("RGBA", im.size)
    draws = ImageDraw.Draw(shadow), ImageDraw.Draw(im)
    y = 400
    for text, size, colour in lines:
        font = ImageFont.truetype(r"C:\Windows\Fonts\seguibli.ttf", size)
        x = (1080 - draws[1].textlength(text, font=font)) / 2
        draws[0].text((x, y + 8), text, font=font, fill=(0, 0, 0, 190), stroke_width=12, stroke_fill=(0, 0, 0, 190))
        draws[1].text((x, y), text, font=font, fill=colour, stroke_width=7, stroke_fill=NAVY)
        y += int(size * 1.12)
    path = REEL / f"caption{index}.png"
    Image.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(10)), im).save(path)
    return path


def run(*args):
    subprocess.run([FFMPEG, "-v", "error", "-y", *map(str, args)], check=True)


parts = []
for i, (shot, first, count, lines) in enumerate(CUTS):
    start, length = first / 30, count / 30
    part = REEL / f"cut{i}.mov"
    run("-framerate", 30, "-start_number", first, "-i", REEL / shot / "%04d.jpg",
        "-i", caption(i, lines), "-ss", f"{start:.3f}", "-t", f"{length:.3f}", "-i", REEL / f"{shot}.webm",
        "-filter_complex",
        # a quick punch-in on each cut, then the caption
        "[0:v]scale=w='1080*(1+0.06*max(0,1-t/0.25))':h=-2:eval=frame,crop=1080:1920[v];[v][1:v]overlay,format=yuv420p[o];"
        f"[2:a]apad,atrim=0:{length:.3f},afade=t=in:d=0.03,afade=t=out:st={length - 0.05:.3f}:d=0.05[a]",
        "-map", "[o]", "-map", "[a]", "-frames:v", count,
        "-c:v", "libx264", "-crf", 17, "-preset", "medium", "-c:a", "pcm_s16le", "-ar", 48000, part)
    parts.append(part)

listing = REEL / "list.txt"
listing.write_text("".join(f"file '{p.name}'\n" for p in parts), encoding="utf-8")
run("-f", "concat", "-safe", 0, "-i", listing, "-c:v", "copy", "-af", "loudnorm=I=-14:TP=-1.5:LRA=11",
    "-c:a", "aac", "-b:a", "192k", "-ar", 48000, "-movflags", "+faststart", OUT)
print(OUT)
