"""Three more reels from footage already captured. Run: python build_three.py guess|rivals|phone"""
import os
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
MODE = sys.argv[1]
RACE, RAW = HERE / "work" / "montage" / "race", HERE / "raw"
WORK = HERE / "work" / f"three-{MODE}"
FFMPEG = os.path.expandvars(
    r"%LOCALAPPDATA%\Microsoft\WinGet\Packages\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe"
    r"\ffmpeg-9.1-full_build\bin\ffmpeg.exe"
)
LIME, WHITE, NAVY = (198, 244, 50), (255, 255, 255), (11, 18, 38)
OUT = HERE / "reels" / {"guess": "guess-the-track.mp4", "rivals": "19-rivals.mp4", "phone": "phone-wheel.mp4"}[MODE]
CODEC = ["-r", 30, "-c:v", "libx264", "-crf", 18, "-preset", "medium", "-pix_fmt", "yuv420p",
         "-c:a", "pcm_s16le", "-ar", 48000, "-ac", 2]
WORK.mkdir(parents=True, exist_ok=True)


def run(*args):
    subprocess.run([FFMPEG, "-v", "error", "-y", *map(str, args)], check=True)


def overlay(name, *lines):
    """A transparent caption layer; each line is (y, words, size, colour)."""
    im = Image.new("RGBA", (1080, 1920))
    d = ImageDraw.Draw(im)
    for y, words, size, colour in lines:
        font = ImageFont.truetype(r"C:\Windows\Fonts\seguibli.ttf", size)
        d.text(((1080 - d.textlength(words, font=font)) / 2, y), words, font=font, fill=colour,
               stroke_width=8, stroke_fill=NAVY)
    path = WORK / f"{name}.png"
    im.save(path)
    return path


def engine(seconds):
    return f"apad,atrim=0:{seconds:.3f},afade=t=in:d=0.05,afade=t=out:st={seconds - 0.08:.3f}:d=0.08"


parts = []
if MODE == "guess":
    tracks = [("sakhir", "SAHRA", "BAHRAIN"), ("melbourne", "LAKESHORE PARK", "AUSTRALIA"),
              ("catalunya", "COSTA DORADA", "SPAIN"), ("shanghai", "JADE GATE", "CHINA"),
              ("yasmarina", "MARINA CROWN", "UNITED ARAB EMIRATES")]
    for i, (track, name, country) in enumerate(tracks):
        ask = overlay(f"ask{i}", (260, "GUESS THE TRACK", 92, WHITE), (400, f"{i + 1} / 5", 60, LIME),
                      (500, "?", 200, WHITE))
        tell = overlay(f"tell{i}", (260, "IT'S", 70, WHITE), (400, name, 92, LIME), (525, country, 50, WHITE))
        part = WORK / f"cut{i}.mov"
        run("-framerate", 30, "-i", RACE / track / "%04d.jpg", "-i", ask, "-i", tell, "-i", RACE / f"{track}.webm",
            "-filter_complex", "[0:v][1:v]overlay=enable='lt(n,45)'[a0];[a0][2:v]overlay=enable='gte(n,45)'[o];"
            f"[3:a]{engine(2.2)}[a]", "-map", "[o]", "-map", "[a]", "-frames:v", 66, *CODEC, part)
        parts.append(part)
elif MODE == "rivals":
    shots = [("budapest", "19 RIVALS."), ("hockenheim", "ONE OF YOU."), ("spielberg", "START LAST."),
             ("mexico", "FIGHT THROUGH."), ("saopaulo", "18 TRACKS."), ("montreal", "NO DOWNLOAD."),
             ("spa", "IN YOUR BROWSER."), ("silverstone", "CAN YOU WIN?")]
    for i, (track, words) in enumerate(shots):
        part = WORK / f"cut{i}.mov"
        run("-framerate", 30, "-i", RACE / track / "%04d.jpg",
            "-i", overlay(f"t{i}", (420, words, 96, LIME if i % 2 else WHITE)), "-i", RACE / f"{track}.webm",
            "-filter_complex", f"[0:v][1:v]overlay[o];[2:a]{engine(1.5)}[a]",
            "-map", "[o]", "-map", "[a]", "-frames:v", 45, *CODEC, part)
        parts.append(part)
else:
    # Gameplay on top, the phone's own screen recording in sync below it (phone.mp4 runs 18.8 s ahead of lap2.mp4).
    shots = [(6.6, 3.5, "MY PHONE IS"), (15.0, 3.5, "THE STEERING WHEEL"), (24.5, 3.5, "TILT TO STEER"),
             (34.0, 3.5, "TRY IT YOURSELF")]
    for i, (start, length, words) in enumerate(shots):
        part = WORK / f"cut{i}.mov"
        run("-ss", start, "-t", length, "-i", RAW / "lap2.mp4", "-ss", start + 18.8, "-t", length, "-i", RAW / "phone.mp4",
            "-i", overlay(f"t{i}", (130, words, 84, WHITE if i < 3 else LIME)), "-i", RACE / "monza.webm",
            "-f", "lavfi", "-t", length, "-i", "color=c=0x0b1226:s=1080x1920:r=30",
            "-filter_complex",
            "[0:v]fps=30,crop=900:860:(iw-900)/2:160,scale=1080:1032:flags=lanczos[game];"
            "[1:v]fps=30,crop=2074:420:80:390,scale=1064:216:flags=lanczos[phone];"
            "[4:v][game]overlay=0:330[b];[b][phone]overlay=8:1420[c];[c][2:v]overlay[o];"
            f"[3:a]aloop=loop=2:size=96000,{engine(length)}[a]",
            "-map", "[o]", "-map", "[a]", "-t", length, *CODEC, part)
        parts.append(part)

end = WORK / "end.mov"
headline = {"guess": ("HOW MANY", "DID YOU GET?"), "rivals": ("TAKE THEM ON.", "DRIVE NOW"),
            "phone": ("GRAB YOUR PHONE.", "DRIVE NOW")}[MODE]
run("-i", HERE / "mascot" / "kart-loop.mp4",
    "-i", overlay("end", (300, headline[0], 92, WHITE), (420, headline[1], 110, LIME),
                  (1600, "PLAY FREE", 96, WHITE), (1725, "LINK IN BIO", 70, LIME)),
    "-i", RACE / "monza.webm", "-filter_complex",
    "[0:v]scale=1080:1080,pad=1080:1920:0:500:color=0x0c1d32[bg];[bg][1:v]overlay[o];"
    "[2:a]aloop=loop=1:size=96000,apad,atrim=0:3,volume=0.5,afade=t=out:st=1.5:d=1.5[a]",
    "-map", "[o]", "-map", "[a]", "-t", 3, *CODEC, end)
parts.append(end)

(WORK / "list.txt").write_text("".join(f"file '{p.name}'\n" for p in parts), encoding="utf-8")
run("-f", "concat", "-safe", 0, "-i", WORK / "list.txt", "-c:v", "copy", "-af", "loudnorm=I=-14:TP=-1.5:LRA=11",
    "-c:a", "aac", "-b:a", "192k", "-ar", 48000, "-movflags", "+faststart", OUT)
print(OUT)
