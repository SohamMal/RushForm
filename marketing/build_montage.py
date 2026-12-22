"""Cut the track montage from capture_montage.mjs frames. Run: python build_montage.py scenic|race"""
import os
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
MODE = sys.argv[1]
SRC = HERE / "work" / "montage" / MODE
OUT = HERE / "reels" / f"tracks-montage-{MODE}.mp4"
FFMPEG = os.path.expandvars(
    r"%LOCALAPPDATA%\Microsoft\WinGet\Packages\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe"
    r"\ffmpeg-9.1-full_build\bin\ffmpeg.exe"
)
LIME, WHITE, NAVY = (198, 244, 50), (255, 255, 255), (11, 18, 38)
# Order and the game's own circuit names (no real venue names in public copy).
TRACKS = [
    ("yasmarina", "MARINA CROWN", "UNITED ARAB EMIRATES"), ("monza", "PARCO REALE", "ITALY"), ("sakhir", "SAHRA", "BAHRAIN"),
    ("austin", "LONE PINE", "UNITED STATES"), ("zandvoort", "DUINEN", "NETHERLANDS"), ("shanghai", "JADE GATE", "CHINA"),
    ("melbourne", "LAKESHORE PARK", "AUSTRALIA"), ("sepang", "RIMBA", "MALAYSIA"), ("montreal", "ILE VERTE", "CANADA"),
    ("sochi", "SEASIDE AUTODROM", "RUSSIA"), ("saopaulo", "BELA VISTA", "BRAZIL"), ("silverstone", "ASHBY FIELDS", "GREAT BRITAIN"),
    ("budapest", "DANUBE VALLEY", "HUNGARY"), ("catalunya", "COSTA DORADA", "SPAIN"), ("mexico", "VALLE ALTO", "MEXICO"),
    ("hockenheim", "KIEFERNWALD", "GERMANY"), ("spielberg", "ALPENBLICK", "AUSTRIA"), ("spa", "ARDENNES FOREST", "BELGIUM"),
]


def font(size):
    return ImageFont.truetype(r"C:\Windows\Fonts\seguibli.ttf", size)


def label(track, name, country, first):
    im = Image.new("RGBA", (1080, 1920))
    d = ImageDraw.Draw(im)
    y0 = 500 if MODE == "race" else 1350  # race: in the sky, clear of the steering wheel
    lines = [(name, 84, WHITE, y0), (country, 44, LIME, y0 + 105)]
    if first:
        lines.append(("18 TRACKS", 130, WHITE, 330))
    for text, size, colour, y in lines:
        x = (1080 - d.textlength(text, font=font(size))) / 2
        d.text((x, y), text, font=font(size), fill=colour, stroke_width=7, stroke_fill=NAVY)
    path = SRC / f"label-{track}.png"
    im.save(path)
    return path


def run(*args):
    subprocess.run([FFMPEG, "-v", "error", "-y", *map(str, args)], check=True)


parts = []
for i, (track, name, country) in enumerate(TRACKS):
    count = len(list((SRC / track).glob("*.jpg")))
    length = count / 30
    part = SRC / f"cut{i:02d}.mov"
    webm = SRC / f"{track}.webm"
    sound = ["-i", webm] if webm.exists() else ["-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo"]
    run("-framerate", 30, "-i", SRC / track / "%04d.jpg", "-i", label(track, name, country, i == 0), *sound,
        "-filter_complex",
        f"[0:v][1:v]overlay,format=yuv420p[o];[2:a]apad,atrim=0:{length:.3f},afade=t=in:d=0.04,afade=t=out:st={length - 0.06:.3f}:d=0.06[a]",
        "-map", "[o]", "-map", "[a]", "-frames:v", count,
        "-c:v", "libx264", "-crf", 18, "-preset", "medium", "-c:a", "pcm_s16le", "-ar", 48000, "-ac", 2, part)
    parts.append(part)

listing = SRC / "list.txt"
listing.write_text("".join(f"file '{p.name}'\n" for p in parts), encoding="utf-8")
loud = ["-af", "loudnorm=I=-14:TP=-1.5:LRA=11"] if MODE == "race" else []
OUT.parent.mkdir(exist_ok=True)
run("-f", "concat", "-safe", 0, "-i", listing, "-c:v", "copy", *loud,
    "-c:a", "aac", "-b:a", "192k", "-ar", 48000, "-movflags", "+faststart", OUT)
print(OUT)
