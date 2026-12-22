"""Two 9-track reels from capture_montage.mjs footage. Run: python build_two_reels.py 1|2
Picture: scenic frames. Sound: the engine audio captured for the same track in the race pass."""
import os
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
PART = int(sys.argv[1])
SCENIC, RACE = HERE / "work" / "montage" / "scenic", HERE / "work" / "montage" / "race"
WORK = HERE / "work" / f"two{PART}"
OUT = HERE / "reels" / f"tracks-part{PART}.mp4"
FFMPEG = os.path.expandvars(
    r"%LOCALAPPDATA%\Microsoft\WinGet\Packages\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe"
    r"\ffmpeg-9.1-full_build\bin\ffmpeg.exe"
)
LIME, WHITE, NAVY = (198, 244, 50), (255, 255, 255), (11, 18, 38)
FPS, SHOT, END = 30, 45, 3.0  # frames per track, seconds of ending

# Game names only (no real venue names in public copy). The most striking circuit opens each reel.
TRACKS = {
    1: [("yasmarina", "MARINA CROWN", "UNITED ARAB EMIRATES"), ("melbourne", "LAKESHORE PARK", "AUSTRALIA"),
        ("sakhir", "SAHRA", "BAHRAIN"), ("zandvoort", "DUINEN", "NETHERLANDS"), ("shanghai", "JADE GATE", "CHINA"),
        ("saopaulo", "BELA VISTA", "BRAZIL"), ("monza", "PARCO REALE", "ITALY"), ("sepang", "RIMBA", "MALAYSIA"),
        ("budapest", "DANUBE VALLEY", "HUNGARY")],
    2: [("sochi", "SEASIDE AUTODROM", "RUSSIA"), ("austin", "LONE PINE", "UNITED STATES"),
        ("catalunya", "COSTA DORADA", "SPAIN"), ("hockenheim", "KIEFERNWALD", "GERMANY"),
        ("mexico", "VALLE ALTO", "MEXICO"), ("spielberg", "ALPENBLICK", "AUSTRIA"),
        ("silverstone", "ASHBY FIELDS", "GREAT BRITAIN"), ("montreal", "ILE VERTE", "CANADA"),
        ("spa", "ARDENNES FOREST", "BELGIUM")],
}[PART]


def text(draw, y, words, size, colour):
    font = ImageFont.truetype(r"C:\Windows\Fonts\seguibli.ttf", size)
    x = (1080 - draw.textlength(words, font=font)) / 2
    draw.text((x, y), words, font=font, fill=colour, stroke_width=8, stroke_fill=NAVY)


def run(*args):
    subprocess.run([FFMPEG, "-v", "error", "-y", *map(str, args)], check=True)


WORK.mkdir(parents=True, exist_ok=True)
CODEC = ["-r", FPS, "-c:v", "libx264", "-crf", 18, "-preset", "medium", "-pix_fmt", "yuv420p",
         "-c:a", "pcm_s16le", "-ar", 48000, "-ac", 2]
parts = []
for i, (track, name, country) in enumerate(TRACKS):
    label = Image.new("RGBA", (1080, 1920))
    d = ImageDraw.Draw(label)
    text(d, 1300, name, 88, WHITE)
    text(d, 1415, country, 46, LIME)
    text(d, 270, f"{i + 1} / 9", 54, WHITE)
    if i == 0:
        text(d, 360, "18 TRACKS." if PART == 1 else "9 MORE.", 130, WHITE)
        text(d, 510, "DRIVE THEM ALL" if PART == 1 else "DRIVE THESE TOO", 82, LIME)
    label.save(WORK / f"label{i}.png")
    seconds = SHOT / FPS
    part = WORK / f"cut{i:02d}.mov"
    run("-framerate", FPS, "-i", SCENIC / track / "%04d.jpg", "-i", WORK / f"label{i}.png", "-i", RACE / f"{track}.webm",
        "-filter_complex",
        f"[0:v][1:v]overlay[o];[2:a]apad,atrim=0:{seconds},afade=t=in:d=0.05,afade=t=out:st={seconds - 0.08}:d=0.08[a]",
        "-map", "[o]", "-map", "[a]", "-frames:v", SHOT, *CODEC, part)
    parts.append(part)

card = Image.new("RGBA", (1080, 1920))
d = ImageDraw.Draw(card)
text(d, 300, "PICK A TRACK.", 100, WHITE)
text(d, 420, "DRIVE IT NOW", 120, LIME)
text(d, 1600, "PLAY FREE", 96, WHITE)
text(d, 1725, "LINK IN BIO", 70, LIME)
card.save(WORK / "end.png")
end = WORK / "end.mov"
# Kart mascot loop on its own navy, with the last track's engine fading underneath.
run("-i", HERE / "mascot" / "kart-loop.mp4", "-i", WORK / "end.png", "-i", RACE / f"{TRACKS[-1][0]}.webm",
    "-filter_complex",
    f"[0:v]scale=1080:1080,pad=1080:1920:0:500:color=0x0c1d32[bg];[bg][1:v]overlay[o];"
    f"[2:a]aloop=loop=1:size=96000,apad,atrim=0:{END},volume=0.5,afade=t=out:st={END - 1.5}:d=1.5[a]",
    "-map", "[o]", "-map", "[a]", "-t", END, *CODEC, end)
parts.append(end)

(WORK / "list.txt").write_text("".join(f"file '{p.name}'\n" for p in parts), encoding="utf-8")
run("-f", "concat", "-safe", 0, "-i", WORK / "list.txt", "-c:v", "copy", "-af", "loudnorm=I=-14:TP=-1.5:LRA=11",
    "-c:a", "aac", "-b:a", "192k", "-ar", 48000, "-movflags", "+faststart", OUT)
print(OUT)
