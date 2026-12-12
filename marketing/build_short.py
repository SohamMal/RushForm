"""Builds the vertical short from the screen recordings in raw/. Run: python build_short.py"""
import json
import os
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
RAW = HERE / "raw"
WORK = HERE / "work"
WORK.mkdir(exist_ok=True)
FFMPEG = os.path.expandvars(
    r"%LOCALAPPDATA%\Microsoft\WinGet\Packages\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe"
    r"\ffmpeg-9.1-full_build\bin\ffmpeg.exe"
)
LIME, WHITE, NAVY = (198, 244, 50), (244, 247, 255), (11, 18, 38)


def font(size):
    return ImageFont.truetype(r"C:\Windows\Fonts\seguibli.ttf", size)


def centred(draw, y, text, size, colour):
    f = font(size)
    while draw.textlength(text, font=f) > 1000:  # shrink long lines to fit
        size -= 4
        f = font(size)
    x = (1080 - draw.textlength(text, font=f)) / 2
    draw.text((x, y), text, font=f, fill=colour, stroke_width=8, stroke_fill=NAVY)


def avatar(name, size):
    im = Image.open(HERE / name).convert("RGBA")
    if name == "avatar-green.png":
        px = im.load()
        for y in range(im.height):
            for x in range(im.width):
                r, g, b, a = px[x, y]
                if g > 150 and g - max(r, b) > 70 and b < 130:
                    px[x, y] = (r, g, b, 0)
    return im.resize((size, size), Image.LANCZOS)


def backdrop():
    """Clean branded frame behind the gameplay (gameplay sits at y 380..1640)."""
    im = Image.new("RGB", (1080, 1920), NAVY)
    d = ImageDraw.Draw(im)
    for y in range(1920):  # soft vertical gradient
        k = 1 - abs(y - 960) / 960
        d.line([(0, y), (1080, y)], fill=(int(7 + 12 * k), int(11 + 20 * k), int(26 + 40 * k)))
    d.rectangle([0, 372, 1080, 379], fill=LIME)
    d.rectangle([0, 1640, 1080, 1647], fill=LIME)
    centred(d, 1672, "RUSHFORM", 76, WHITE)
    path = WORK / "backdrop.png"
    im.save(path)
    return path


def overlay(index, line1, line2, pose):
    im = Image.new("RGBA", (1080, 1920), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    centred(d, 112, line1, 96, WHITE)
    centred(d, 232, line2, 96, LIME)
    if pose:
        im.alpha_composite(avatar(pose, 330), (-40, 1345))
    path = WORK / f"caption{index}.png"
    im.save(path)
    return path


def end_card():
    im = Image.new("RGBA", (1080, 1920), NAVY + (255,))
    d = ImageDraw.Draw(im)
    for y, h in ((420, 40), (1500, 56)):
        d.polygon([(-50, y + 260), (1130, y - 120), (1130, y - 120 + h), (-50, y + 260 + h)], fill=LIME)
    centred(d, 190, "RUSHFORM", 170, WHITE)
    centred(d, 460, "PLAY FREE", 120, LIME)
    centred(d, 610, "IN YOUR BROWSER", 70, WHITE)
    im.alpha_composite(avatar("avatar-green.png", 620), (230, 830))
    centred(d, 1620, "I NEED YOUR FEEDBACK", 96, WHITE)
    centred(d, 1745, "LINK IN BIO", 60, LIME)
    path = WORK / "end.png"
    im.save(path)
    return path


# clip, start (s), length (s), line 1, line 2, avatar pose, transition INTO the next shot
SHOTS = [
    ("lap2.mp4", 6.6, 3.4, "YOUR PHONE.", "YOUR WHEEL.", None, "smoothleft"),
    ("lap2.mp4", 24.5, 3.6, "NO CONSOLE.", "NO PROBLEM.", None, "fade"),
    ("lap3-keyboard.mp4", 3.0, 3.2, "I BUILT THIS", "GAME", "avatar-green.png", "smoothup"),
    ("lap3-keyboard.mp4", 18.5, 3.6, "TURN ONE:", "CHAOS", None, "smoothleft"),
    ("lap3-keyboard.mp4", 33.0, 2.8, "FLAT", "OUT", None, "fade"),
    ("lap3-keyboard.mp4", 50.8, 3.8, "BRAKED TOO LATE...", "OOPS.", "avatar-pointing.png", "fadewhite"),
    ("lap3-keyboard.mp4", 153.8, 4.4, "PICK YOUR", "VIEW", None, "smoothleft"),
    ("lap3-keyboard.mp4", 118.0, 2.8, "WHAT WOULD", "YOU CHANGE?", None, "fade"),
]
FADE = 0.25

ENCODE = ["-r", "30", "-c:v", "libx264", "-preset", "slow", "-crf", "16", "-pix_fmt", "yuv420p", "-an"]


def run(args):
    subprocess.run([FFMPEG, "-hide_banner", "-loglevel", "error", "-y", *args], check=True)


# phone.mp4 (the phone's own screen recording) runs this much ahead of lap2.mp4; checked
# against the throttle start and the brake presses.
PHONE_OFFSET = 18.8


back = backdrop()
TIMING = json.loads((WORK / "timing.json").read_text())  # written by make_voice.py
SHOTS = [(c, st, n, *rest) for (c, st, _, *rest), n in zip(SHOTS, TIMING["lengths"])]
END_LENGTH = TIMING["lengths"][8]
parts, lengths = [], []
for i, (clip, start, length, line1, line2, pose, _) in enumerate(SHOTS):
    graph = (
        # crop out the menus/HUD edges, then upscale only 1.2x so the picture stays sharp
        "[0:v]fps=30,crop=900:1050:(iw-900)/2:130,scale=1080:1260:flags=lanczos,"
        "unsharp=5:5:0.6,eq=contrast=1.05:saturation=1.12[game];"
        "[1:v][game]overlay=0:380:shortest=1[base];"
        "[2:v]format=rgba,fade=t=in:st=0.05:d=0.25:alpha=1[cap];"
        "[base][cap]overlay=0:'if(lt(t,0.35),36*pow(1-t/0.35,2),0)':shortest=1[out]"
    )
    extra = []
    if clip == "lap2.mp4":  # gameplay on top, the phone controller in sync below it
        graph = (
            "[0:v]fps=30,crop=900:860:(iw-900)/2:160,scale=1080:1032:flags=lanczos,"
            "unsharp=5:5:0.6,eq=contrast=1.05:saturation=1.12[game];"
            "[3:v]fps=30,crop=2074:420:80:390,scale=1064:216:flags=lanczos,"
            "pad=1080:228:8:6:color=0xc6f432[pad];"
            "[1:v][game]overlay=0:380:shortest=1[g];"
            "[g][pad]overlay=0:1412:shortest=1[base];"
            "[2:v]format=rgba,fade=t=in:st=0.05:d=0.25:alpha=1[cap];"
            "[base][cap]overlay=0:'if(lt(t,0.35),36*pow(1-t/0.35,2),0)':shortest=1[out]"
        )
        extra = ["-ss", str(start + PHONE_OFFSET), "-t", str(length), "-i", str(RAW / "phone.mp4")]
    out = WORK / f"v2_part{i}.mp4"
    run(["-ss", str(start), "-t", str(length), "-i", str(RAW / clip),
         "-loop", "1", "-framerate", "30", "-t", str(length), "-i", str(back),
         "-loop", "1", "-framerate", "30", "-t", str(length), "-i", str(overlay(i, line1, line2, pose)),
         *extra, "-filter_complex", graph, "-map", "[out]", "-t", str(length), *ENCODE, str(out)])
    parts.append(out)
    lengths.append(length)

outro = WORK / "v2_end.mp4"
run(["-loop", "1", "-framerate", "30", "-t", str(END_LENGTH), "-i", str(end_card()), *ENCODE, str(outro)])
parts.append(outro)
lengths.append(END_LENGTH)

# join everything with short transitions
inputs, chain, last, offset = [], [], "[0:v]", 0.0
for p in parts:
    inputs += ["-i", str(p)]
for i in range(1, len(parts)):
    offset += lengths[i - 1] - FADE
    label = f"[x{i}]"
    chain.append(f"{last}[{i}:v]xfade=transition={SHOTS[i - 1][6]}:duration={FADE}:offset={offset:.3f}{label}")
    last = label
final = HERE / "rushform-short-v6-silent.mp4"
run([*inputs, "-filter_complex", ";".join(chain), "-map", last, *ENCODE, "-movflags", "+faststart", str(final)])
voiced = HERE / "rushform-short-v6.mp4"
run(["-i", str(final), "-i", str(WORK / "voice_clean.wav"),
     "-filter_complex", f"[1:a]adelay={int(TIMING['lead'] * 1000)},apad[a]", "-map", "0:v", "-map", "[a]",
     "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2", "-shortest",
     "-movflags", "+faststart", str(voiced)])
final.unlink()
print(voiced, voiced.stat().st_size)
