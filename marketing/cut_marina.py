"""Story reels from raw/Marina-night.mp4. Run: python cut_marina.py <name>

All times are seconds in the recording. The game picture is cropped to a centre square, the position badge is
copied from the recording's own HUD (so it is always what the game showed), and the sound is the game's own."""
import os
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
NAME = sys.argv[1]
RAW = HERE / "raw" / "Marina-night.mp4"
WORK = HERE / "work" / "marina" / NAME
OUT = HERE / "reels" / "marina" / "v2"
FFMPEG = os.path.expandvars(
    r"%LOCALAPPDATA%\Microsoft\WinGet\Packages\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe"
    r"\ffmpeg-9.1-full_build\bin\ffmpeg.exe"
)
LIME, WHITE, NAVY = (198, 244, 50), (255, 255, 255), (11, 18, 38)
NO_BADGE_FROM = 401.0  # result card and podium replace the HUD

# name: (segments, captions (from, to, white line, lime line), end card (white, lime))
REELS = {
    "1-p2-then-spin": (
        [(13, 39), (43.5, 57)],
        [(13, 17, "STARTING P9.", "NIGHT RACE."), (17, 23, "LIGHTS OUT.", "GO!"), (23, 33, "ONE BY ONE...", "PICKING THEM OFF"),
         (33, 39, "P2.", "ONLY THE LEADER LEFT"), (43.5, 47.5, "P2.", "CHASING HIM DOWN"), (47.5, 51, "AND THEN...", "OH NO"),
         (51, 57, "P2 TO P9.", "IN SECONDS")],
        ("COULD YOU", "HOLD P2?")),
    "2-safety-car": (
        [(224, 262)],
        [(224, 230, "P6.", "LOOKING GOOD"), (230, 240, "TOO MUCH.", "LOSING IT..."), (240, 242, "LAST.", "P10"),
         (242, 250, "VIRTUAL", "SAFETY CAR"), (250, 256, "TOO FAST = PENALTY.", "HOLD YOUR SPEED"),
         (256, 262, "GREEN FLAG.", "GO AGAIN")],
        ("WOULD YOU", "KEEP YOUR COOL?")),
    "3-comeback": (
        [(280, 299), (306, 336)],
        [(280, 286, "LAST LAP. P10.", "TIME TO FIGHT"), (286, 296, "THAT'S ONE.", "P9"), (296, 299, "THAT'S TWO.", "P8"),
         (306, 312, "NEXT TARGET:", "THE ORANGE CAR"), (312, 318, "SIDE BY SIDE...", "HOLD IT"),
         (318, 330, "STILL HUNTING", "330 KM/H"), (331, 336, "GOT HIM.", "P7")],
        ("YOUR TURN.", "CATCH THEM")),
    "4-the-finish": (
        [(378, 412)],
        [(378, 385, "FINAL CORNERS.", "ONE MORE PLACE?"), (385, 393, "THE LEADER", "HAS FINISHED"),
         (393, 398, "P7.", "DON'T LIFT"), (398, 401, "TO THE LINE...", ""), (401, 407, "FROM P9 TO P6.", "IN THE POINTS")],
        ("WHERE WOULD", "YOU FINISH?")),
    "5-night-drive": (
        [(318, 330), (343, 361)],
        [(318, 324, "NIGHT RACE.", "SOUND ON"), (324, 330, "SPARKS AT", "330 KM/H"), (343, 352, "UNDER THE", "LIGHTS"),
         (352, 361, "THIS IS IN", "YOUR BROWSER")],
        ("NO DOWNLOAD.", "DRIVE IT")),
    "6-into-the-fence": (
        [(108, 126)],
        [(108, 111, "P4.", "PODIUM IS CLOSE"), (111, 112.5, "TOO WIDE...", ""), (112.5, 116, "INTO THE", "FENCE"), (116, 119, "DEAD", "STOP"),
         (119, 126, "P4 TO P10.", "OUCH")],
        ("CAN YOU KEEP", "IT ON TRACK?")),
    "7-whole-race": (
        [(14, 22), (30, 36), (46, 55), (112, 120), (233, 244), (312, 319), (345, 351), (397, 412)],
        [(14, 22, "ONE RACE.", "STARTING P9"), (30, 36, "UP TO", "P2"), (46, 49, "AND THEN...", "SPIN"), (49, 55, "P2 TO P9.", "OUCH"),
         (112, 120, "OFF AGAIN.", "P10"), (233, 244, "SPUN AGAIN.", "SAFETY CAR"), (312, 319, "FIGHT BACK.", ""),
         (345, 351, "LAST LAP", ""), (397, 401, "TO THE LINE...", ""), (401, 412, "FINISHED", "P6")],
        ("ONE RACE.", "YOUR TURN")),
}
segments, captions, ending = REELS[NAME]
# A 2.5 s flash of the most dramatic moment before the story starts (added after reel 1's viewers left early).
HOOKS = {
    "2-safety-car": (233, "ONE MISTAKE...", "WATCH THIS"),
    "3-comeback": (313, "SIDE BY SIDE...", "CAN I PASS HIM?"),
    "4-the-finish": (398.5, "P7 OR P6?", "LAST CORNER"),
    "5-night-drive": (346.5, "THIS IS A", "BROWSER GAME"),
    "6-into-the-fence": (112, "THAT FENCE...", "CAME FROM NOWHERE"),
    "7-whole-race": (49.5, "ONE RACE.", "ALL OF IT WENT WRONG"),
}
if NAME == "2-safety-car":
    segments = [(228, 262)]  # less waiting before the spin
CODEC = ["-r", 30, "-c:v", "libx264", "-crf", 19, "-preset", "medium", "-pix_fmt", "yuv420p",
         "-c:a", "pcm_s16le", "-ar", 48000, "-ac", 2]
WORK.mkdir(parents=True, exist_ok=True)
OUT.mkdir(parents=True, exist_ok=True)


def run(*args):
    subprocess.run([FFMPEG, "-v", "error", "-y", *map(str, args)], check=True)


def layer(name, *lines):
    im = Image.new("RGBA", (1080, 1920))
    d = ImageDraw.Draw(im)
    for y, words, size, colour in lines:
        font = ImageFont.truetype(r"C:\Windows\Fonts\seguibli.ttf", size)
        while d.textlength(words, font=font) > 1010:
            font = ImageFont.truetype(r"C:\Windows\Fonts\seguibli.ttf", font.size - 4)
        d.text(((1080 - d.textlength(words, font=font)) / 2, y), words, font=font, fill=colour,
               stroke_width=6, stroke_fill=NAVY)
    path = WORK / f"{name}.png"
    im.save(path)
    return path


brand = layer("brand", (1825, "RUSHFORM  -  FREE IN YOUR BROWSER", 40, LIME))
parts, cuts = [], []
for start, stop in segments:
    cuts += ([(start, NO_BADGE_FROM), (NO_BADGE_FROM, stop)] if start < NO_BADGE_FROM < stop else [(start, stop)])
cuts = [(a, b, captions) for a, b in cuts]
if NAME in HOOKS:
    at, top, bottom = HOOKS[NAME]
    cuts.insert(0, (at, at + 2.5, [(at, at + 2.5, top, bottom)]))
for i, (start, stop, caps) in enumerate(cuts):
    length = stop - start
    inputs = ["-ss", start, "-t", length, "-i", RAW, "-i", brand]
    chain = ("[0:v]fps=30,split[a][b];[a]crop=980:1200:420:0,scale=1080:1322:flags=lanczos[game];"
             "[b]crop=146:105:1408:35,scale=236:170:flags=lanczos[badge];"
             f"color=c=0x0b1226:s=1080x1920:r=30:d={length}[bg];[bg][game]overlay=0:480[v0];[v0][1:v]overlay[v1]")
    last = "v1"
    if start < NO_BADGE_FROM:
        chain += f";[{last}][badge]overlay=422:300[v2]"
        last = "v2"
    else:
        chain += ";[badge]nullsink"
    index = 2
    for n, (a, b, top, bottom) in enumerate(caps):
        if b <= start or a >= stop:
            continue
        lines = [(75, top, 78, WHITE)] + ([(178, bottom, 80, LIME)] if bottom else [])
        inputs += ["-i", layer(f"cap{i}_{n}", *lines)]
        chain += f";[{last}][{index}:v]overlay=enable='between(t,{max(a - start, 0)},{b - start - 0.001})'[c{n}]"
        last, index = f"c{n}", index + 1
    chain += f";[0:a]apad,atrim=0:{length},afade=t=in:d=0.06,afade=t=out:st={length - 0.1}:d=0.1[au]"
    part = WORK / f"part{i}.mov"
    run(*inputs, "-filter_complex", chain, "-map", f"[{last}]", "-map", "[au]", "-t", length, *CODEC, part)
    parts.append(part)

end = WORK / "end.mov"
run("-i", HERE / "mascot" / "kart-loop.mp4",
    "-i", layer("end", (300, ending[0], 92, WHITE), (420, ending[1], 104, LIME),
                (1600, "PLAY FREE", 96, WHITE), (1725, "LINK IN BIO", 70, LIME)),
    "-f", "lavfi", "-t", 2.5, "-i", "anullsrc=r=48000:cl=stereo", "-filter_complex",
    "[0:v]scale=1080:1080,pad=1080:1920:0:500:color=0x0c1d32[bg];[bg][1:v]overlay[o]",
    "-map", "[o]", "-map", "2:a", "-t", 2.5, *CODEC, end)
parts.append(end)

(WORK / "list.txt").write_text("".join(f"file '{p.name}'\n" for p in parts), encoding="utf-8")
out = OUT / f"{NAME}.mp4"
run("-f", "concat", "-safe", 0, "-i", WORK / "list.txt", "-c:v", "copy", "-af", "loudnorm=I=-14:TP=-1.5:LRA=11",
    "-c:a", "aac", "-b:a", "192k", "-ar", 48000, "-movflags", "+faststart", out)
for p in parts:
    p.unlink()  # bulky intermediates made by this run
print(out)
