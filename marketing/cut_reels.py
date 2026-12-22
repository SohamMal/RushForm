"""Story reels from the owner's own recordings (raw/human-*.mp4). Run: python cut_reels.py

Layout: a text band on top (one short line and the position), the game below with nothing added on it, and
the recording's own sound. Each reel opens on its most dramatic moment, then tells the story in order. A
gained position swaps over in the band with a sound, the fastest lap gets a freeze, and every reel ends on the
"play it" screen.
All times are seconds in the recording."""
import os
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageFont

import numpy as np

import sfx

HERE = Path(__file__).resolve().parent
OUT = HERE / "reels"
TEXT = HERE / "work" / "text"
OUT.mkdir(exist_ok=True)
TEXT.mkdir(parents=True, exist_ok=True)
FFMPEG = os.path.expandvars(
    r"%LOCALAPPDATA%\Microsoft\WinGet\Packages\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe"
    r"\ffmpeg-9.1-full_build\bin\ffmpeg.exe"
)
LIME, WHITE, NAVY = (198, 244, 50), (255, 255, 255), (11, 18, 36)
BAND = 460
# The start recording is cut off 60 px short, halfway through the engineer message.
GAME_HEIGHT = {"start": 1086, "overtake": 1200}
# (time, position) whenever the number on screen changes
POSITIONS = {
    "start": [(0, 20), (21.5, 19), (31.75, 20), (37.75, 19), (40.25, 18), (42.5, 17), (43.75, 18), (45, 17),
              (54, 16)],
    "overtake": [(0, 19), (5, 18), (20, 17), (46.5, 16), (55, 15), (66.75, 14),
                 (94.75, 13), (107.25, 12), (139.75, 11), (161, 10)],
}

PASSED = {
    "start": {21.5: "ARRAN", 37.75: "ARRAN", 40.25: "TSANG", 42.5: "QUINT", 45: "QUINT", 54: "NOVAK"},
    "overtake": {20: "QUINT", 46.5: "TSANG", 55: "ARRAN", 66.75: "LUND", 94.75: "DURET  PIT", 107.25: "NOVAK",
                 139.75: "WALCOTT", 161: "MARRIN"},
}
HOOKS = {"story-1-dead-last": 0, "story-2-last-lap": 0}  # cuts that are only a teaser: no swap there
FREEZE, END, REWIND = "freeze", "end", "rewind"

# name: (recording, [cuts], [(from, to, line)]): line times are in the recording and follow the cut they are in
REELS = {
    "story-1-dead-last": ("start", [(41.0, 43.5), (REWIND, (15.5, 41.0)), (15.5, 27.0), (36.0, 62.0)], [
        (0, 41.0, 43.5, "Twenty cars, one corner.\nWhat could go wrong?"),
        (2, 15.5, 19.4, "Starting dead last.\nLovely."),
        (2, 19.4, 22.4, "Okay, go go go!"),
        (3, 36.5, 41.0, "It's chaos in there."),
        (3, 41.5, 46.0, "Find a gap, find a gap..."),
        (3, 54.0, 58.5, "Four places.\nI'll take that."),
        (3, 58.8, 62.0, "Could you do better?")]),
    "story-2-last-lap": ("overtake", [(112.2, 114.4), (REWIND, (97.0, 112.2)), (97.0, 120.0), (136.0, 146.0), (154.0, 168.0), (183.5, 188.5)], [
        (0, 112.2, 114.4, "Mate, I nearly\nthrew this away."),
        (2, 97.0, 101.5, "Last lap.\nOnly ten cars score."),
        (2, 107.25, 110.5, "One down."),
        (2, 112.4, 116.0, "No no no,\nthat's grass!"),
        (2, 116.5, 120.0, "Okay. Still alive."),
        (3, 136.0, 139.75, "He's right there.\nSending it."),
        (3, 140.0, 144.0, "One more to go."),
        (4, 154.4, 159.0, "That's the last point,\nright there."),
        (4, 161.0, 165.0, "P10!"),
        (5, 183.5, 188.5, "P10. One point.\nI'm happy.")]),
    "story-3-the-hunt": ("overtake",
                         [(5.5, 6.4), (FREEZE, 6.4), (6.4, 9.5), (14.0, 22.0), (33.0, 48.0), (50.0, 57.0),
                          (61.0, 68.0), (84.0, 98.0)], [
        (0, 5.5, 6.4, "Wait..."),
        (2, 6.4, 9.5, "Fastest car out here,\nand I'm P18."),
        (3, 14.0, 18.0, "Right, let's go hunting."),
        (3, 20.0, 22.0, "That's one."),
        (4, 34.0, 40.0, "Reeling them in."),
        (4, 46.5, 48.0, "Two."),
        (5, 55.0, 57.0, "That's another one."),
        (6, 66.75, 68.0, "Four."),
        (7, 85.0, 90.0, "Don't lift. Don't lift."),
        (7, 94.75, 98.0, "One lap left.\nYou want to see this.")]),
}

def font(size):
    return ImageFont.truetype("seguibl.ttf", size)


def centred(draw, y, text, size, colour, x=540):
    draw.text((x, y), text, font=font(size), fill=colour, anchor="mm")


def swap_frames(folder, new, old, rival):
    """The standings rows changing places: YOU is pulled up past the rival."""
    folder.mkdir(parents=True, exist_ok=True)
    pit = rival.endswith("PIT")

    def row(draw, y, number, label, mine):
        draw.rounded_rectangle((230, y, 850, y + 64), 12, fill=LIME if mine else (38, 50, 78))
        draw.text((262, y + 32), str(number), font=font(38), fill=NAVY if mine else WHITE, anchor="lm")
        draw.text((350, y + 32), label, font=font(38), fill=NAVY if mine else WHITE, anchor="lm")

    for n in range(45):
        k = min(max((n - 3) / 8, 0), 1)
        k = k * k * (3 - 2 * k)
        over = 7 * max(0, 1 - abs(n - 12) / 3)  # a small kick as it locks in
        top, bottom = 312, 384
        image = Image.new("RGBA", (1080, BAND), (0, 0, 0, 0))
        draw = ImageDraw.Draw(image)
        done = n >= 11
        row(draw, top + (bottom - top) * k, old - 1 if not done else old, rival, False)
        mine_y = bottom - (bottom - top) * k - over
        row(draw, mine_y, new if done else old, "YOU", True)
        if done and not pit:
            draw.polygon([(800, mine_y + 18), (822, mine_y + 46), (778, mine_y + 46)], fill=NAVY)
        image.save(folder / f"{n:03d}.png")


def freeze_frames(folder, source, moment, height):
    folder.mkdir(parents=True, exist_ok=True)
    still = folder / "still.png"
    subprocess.run([FFMPEG, "-v", "error", "-y", "-ss", str(moment), "-i", str(source), "-frames:v", "1",
                    str(still)], check=True)
    shot = Image.open(still).convert("RGB")
    width = round(height * 540 / (1920 - BAND)) * 2
    left = (shot.width - width) // 2
    game = shot.crop((left, 0, left + width, height)).resize((1080, 1920 - BAND), Image.LANCZOS)
    game = ImageEnhance.Brightness(game.filter(ImageFilter.GaussianBlur(7))).enhance(0.4)
    base = Image.new("RGB", (1080, 1920), NAVY)
    base.paste(game, (0, BAND))

    card = Image.new("RGBA", (960, 560), (0, 0, 0, 0))
    draw = ImageDraw.Draw(card)
    draw.rounded_rectangle((0, 0, 959, 559), 36, fill=(147, 41, 196))
    centred(draw, 110, "FASTEST LAP", 100, WHITE, 480)
    centred(draw, 275, "1:26.158", 170, WHITE, 480)
    centred(draw, 455, "...and still P18", 64, LIME, 480)
    for n in range(102):
        k = n - 40  # frames since the slam
        if k < 0:
            grow = 1 + 0.1 * (n / 40) ** 2 + (0.025 if n in (22, 23, 32, 33) else 0)
            big = base.crop((0, BAND, 1080, 1920))
            big = big.resize((round(1080 * grow), round((1920 - BAND) * grow)), Image.BILINEAR)
            frame = base.copy()
            left, top = (big.width - 1080) // 2, (big.height - (1920 - BAND)) // 2
            frame.paste(big.crop((left, top, left + 1080, top + 1920 - BAND)), (0, BAND))
        else:
            scale = 1 + 0.45 * max(0, 1 - k / 6) ** 2
            big = card.resize((round(960 * scale), round(560 * scale)), Image.LANCZOS)
            shake = (0, 22, -18, 12, -7, 3)[k - 6] if 6 <= k <= 11 else 0
            frame = base.copy()
            frame.paste(big, (540 - big.width // 2 + shake, 900 - big.height // 2), big)
            if k == 6:
                frame = Image.blend(frame, Image.new("RGB", frame.size, WHITE), 0.6)
        frame.save(folder / f"{n:03d}.png")


def rewind_frames(folder, source, span, height):
    """The footage between the story's start and the hook, run backwards like a tape."""
    folder.mkdir(parents=True, exist_ok=True)
    start, end = span
    count = 39
    subprocess.run([FFMPEG, "-v", "error", "-y", "-ss", str(start), "-t", str(end - start), "-i", str(source), "-vf",
                    f"fps={count / (end - start):.5f},crop=w='trunc({height}*540/{1920 - BAND})*2':h={height}:"
                    f"x=(iw-ow)/2:y=0,scale=1080:{1920 - BAND}", "-frames:v", str(count), str(folder / "raw%03d.png")],
                   check=True)
    shots = sorted(folder.glob("raw*.png"))
    rng = np.random.default_rng(3)
    lines = np.ones((1920 - BAND, 1, 1))
    lines[::4] = lines[1::4] = 0.72
    for n, shot in enumerate(reversed(shots)):
        a = np.asarray(Image.open(shot).convert("RGB")).astype(float)
        a[:, :, 0] = np.roll(a[:, :, 0], 14, axis=1)  # colour fringes
        a[:, :, 2] = np.roll(a[:, :, 2], -14, axis=1)
        a = a * lines + rng.normal(0, 9, a.shape[:2])[:, :, None]
        for _ in range(3):  # torn tracking bands
            y, h = int(rng.integers(0, a.shape[0] - 90)), int(rng.integers(14, 80))
            a[y:y + h] = np.roll(a[y:y + h], int(rng.integers(-90, 90)), axis=1) * 1.15 + 14
        frame = Image.new("RGB", (1080, 1920), NAVY)
        frame.paste(Image.fromarray(a.clip(0, 255).astype(np.uint8)), (0, BAND))
        draw = ImageDraw.Draw(frame)
        for x in (215, 290):  # the two arrows of a rewind button
            draw.polygon([(x, 250), (x + 72, 200), (x + 72, 300)], fill=LIME if n % 8 < 5 else WHITE)
        centred(draw, 250, "REWIND", 100, WHITE, 640)
        frame.save(folder / f"{n:03d}.png")


def end_frames(folder):
    folder.mkdir(parents=True, exist_ok=True)
    avatar = Image.open(HERE / "avatar-pointing.png").convert("RGBA")
    avatar = avatar.resize((760, round(760 * avatar.height / avatar.width)), Image.LANCZOS)
    for n in range(105):
        frame = Image.new("RGB", (1080, 1920), NAVY)
        rise = round(120 * max(0, 1 - n / 10) ** 2)
        bob = round(8 * __import__("math").sin(n / 9))
        frame.paste(avatar, (160, 270 + rise + bob), avatar)
        draw = ImageDraw.Draw(frame)
        centred(draw, 1150, "Play RUSHFORM", 100, WHITE)
        draw.rounded_rectangle((250, 1240, 830, 1370), 65, fill=LIME)
        centred(draw, 1305, "LINK IN BIO", 70, NAVY)
        centred(draw, 1460, "Feedback welcome.", 56, WHITE)
        centred(draw, 1535, "Tell me what to fix.", 56, WHITE)
        frame.save(folder / f"{n:03d}.png")


def cutout():
    avatar = Image.open(HERE / "avatar-pointing.png").convert("RGBA")
    return avatar.crop(avatar.getbbox())


def speech_image(path, text):
    image = Image.new("RGBA", (1080, BAND), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    draw.ellipse((34, 78, 266, 310), fill=(38, 50, 78), outline=LIME, width=8)
    avatar = cutout()
    avatar = avatar.resize((270, round(270 * avatar.height / avatar.width)), Image.LANCZOS)
    head = avatar.crop((30, 0, 242, 212))
    ring = Image.new("L", head.size, 0)
    ImageDraw.Draw(ring).ellipse((0, 0, 211, 211), fill=255)
    image.paste(head, (44, 88), Image.composite(head.getchannel("A"), ring, ring))
    draw.rounded_rectangle((315, 92, 1048, 296), 38, fill=WHITE)
    draw.polygon([(320, 172), (278, 204), (320, 222)], fill=WHITE)
    size = 62
    while True:
        box = draw.multiline_textbbox((0, 0), text, font=font(size), spacing=6)
        if box[2] - box[0] <= 670 and box[3] - box[1] <= 180:
            break
        size -= 2
    draw.multiline_text((681, 194), text, font=font(size), fill=NAVY, anchor="mm", align="center", spacing=6)
    image.save(path)


def band_image(path, text, size, colour, y):
    image = Image.new("RGBA", (1080, BAND), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    font = ImageFont.truetype("seguibl.ttf", size)
    while draw.textlength(text, font=font) > 1000:
        size -= 2
        font = ImageFont.truetype("seguibl.ttf", size)
    draw.text((540, y), text, font=font, fill=colour, anchor="mm")
    image.save(path)


sfx.write(TEXT)
end_frames(TEXT / "end")
for name, (rec, cuts, lines) in REELS.items():
    height = GAME_HEIGHT[rec]
    source = HERE / "raw" / f"human-{rec}.mp4"
    args, graph, offsets, total, sounds, inputs = [], "", [], 0.0, [], 0
    for i, (start, end) in enumerate(cuts + [(END, None)]):
        if start in (FREEZE, END, REWIND):
            if start == FREEZE:
                folder, length = TEXT / f"{name}-freeze", 3.4
                freeze_frames(folder, source, end, height)
                engine = subprocess.run([FFMPEG, "-v", "error", "-ss", str(end), "-t", "1", "-i", str(source), "-ac",
                                         "1", "-ar", str(sfx.SR), "-f", "f32le", "-"], check=True,
                                        capture_output=True).stdout
                sfx.save(TEXT / "fastest.wav", sfx.fastest_moment(np.frombuffer(engine, "<f4")), 0.89)
                sounds.append(("fastest", total))
            elif start == REWIND:
                folder, length = TEXT / f"{name}-rewind", 1.3
                rewind_frames(folder, source, end, height)
                sounds.append(("rewind", total))
            else:
                folder, length = TEXT / "end", 3.5
                sounds.append(("end", total + 0.2))
            offsets.append(0.0)
            args += ["-framerate", "30", "-i", str(folder / "%03d.png"),
                     "-f", "lavfi", "-t", str(length), "-i", "anullsrc=r=48000:cl=stereo"]
            graph += f"[{inputs}:v]format=yuv420p,setsar=1[v{i}];[{inputs + 1}:a]anull[a{i}];"
            inputs += 2
        else:
            length = end - start
            offsets.append(total - start)
            args += ["-ss", str(start), "-t", f"{length:.3f}", "-i", str(source)]
            graph += (f"[{inputs}:v]fps=30,setpts=PTS-STARTPTS,"
                      f"crop=w='trunc({height}*540/{1920 - BAND})*2':h={height}:x=(iw-ow)/2:y=0,"
                      f"scale=1080:{1920 - BAND}:flags=lanczos,pad=1080:1920:0:{BAND}:color=0x0B1224,"
                      f"format=yuv420p,setsar=1[v{i}];")
            # even out the game sound here, so the effects added later keep their own level
            graph += (f"[{inputs}:a]asetpts=PTS-STARTPTS,aformat=sample_rates=48000:channel_layouts=stereo,"
                      f"volume=-2dB,afade=t=in:d=0.05,afade=t=out:st={length - 0.08:.3f}:d=0.08[a{i}];")
            inputs += 1
        total += length
    graph += "".join(f"[v{i}][a{i}]" for i in range(len(cuts) + 1))
    graph += f"concat=n={len(cuts) + 1}:v=1:a=1[joined][game];"

    table = POSITIONS[rec]
    swaps, spans = [], {}
    for i, (start, end) in enumerate(cuts):
        if start in (FREEZE, REWIND):
            continue
        for n, (t, pos) in enumerate(table):
            if start <= t < end and t in PASSED[rec] and HOOKS.get(name) != i:
                swaps.append((t + offsets[i], pos, table[n - 1][1], PASSED[rec][t]))
    for i, (start, end) in enumerate(cuts):
        if start in (FREEZE, REWIND):
            continue
        for n, (t, pos) in enumerate(table):
            t_next = table[n + 1][0] if n + 1 < len(table) else 1e9
            t0, t1 = max(t, start) + offsets[i], min(t_next, end) + offsets[i]
            pieces = [(t0, t1)] if t0 < t1 else []
            for s0, *_ in swaps:  # the big number steps aside while the rows swap
                pieces = [p for a, b in pieces for p in ((a, min(b, s0)), (max(a, s0 + 1.5), b)) if p[0] < p[1]]
            spans.setdefault(pos, []).extend(pieces)

    overlays = []  # (image, [(from, to)]) in reel time
    for n, (cut, t0, t1, text) in enumerate(lines):
        image = TEXT / f"{name}-line{n}.png"
        speech_image(image, text)
        overlays.append((image, [(t0 + offsets[cut], t1 + offsets[cut])]))
    for pos, times in spans.items():
        if times:
            image = TEXT / f"pos{pos}.png"
            band_image(image, f"P{pos} / 20", 70, LIME, 375)
            overlays.append((image, times))

    last = "joined"
    for n, (image, times) in enumerate(overlays):
        when = "+".join(f"gte(t,{a:.3f})*lt(t,{b:.3f})" for a, b in times)
        args += ["-i", str(image)]
        graph += f"[{last}][{inputs}:v]overlay=0:0:enable='{when}'[c{n}];"
        last = f"c{n}"
        inputs += 1
    for n, (start, new, old, rival) in enumerate(swaps):
        folder = TEXT / f"{name}-swap{n}"
        swap_frames(folder, new, old, rival)
        args += ["-framerate", "30", "-i", str(folder / "%03d.png")]
        graph += (f"[{inputs}:v]setpts=PTS+{start:.3f}/TB[sw{n}];[{last}][sw{n}]overlay=0:0:eof_action=pass:"
                  f"enable='gte(t,{start:.3f})*lt(t,{start + 1.5:.3f})'[w{n}];")
        last = f"w{n}"
        inputs += 1
        sounds.append(("swap", start))

    mix = "[game]"
    for n, (sound, start) in enumerate(sounds):
        args += ["-i", str(TEXT / f"{sound}.wav")]
        graph += (f"[{inputs}:a]aformat=sample_rates=48000:channel_layouts=stereo,"
                  f"adelay={round(start * 1000)}:all=1[fx{n}];")
        mix += f"[fx{n}]"
        inputs += 1
    graph += f"{mix}amix=inputs={len(sounds) + 1}:duration=first:normalize=0,alimiter=limit=0.89:level=false[a]"

    out = OUT / f"{name}.mp4"
    subprocess.run([FFMPEG, "-v", "error", "-y", *args, "-filter_complex", graph, "-map", f"[{last}]",
                    "-map", "[a]", "-c:v", "libx264", "-crf", "20", "-preset", "medium", "-pix_fmt", "yuv420p",
                    "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-movflags", "+faststart", str(out)], check=True)
    print(out.name, round(total, 1), "s", len(swaps), "swaps", round(out.stat().st_size / 1e6, 1), "MB")
