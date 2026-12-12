"""
Record the race engineer's clips offline with Kokoro (Apache-2.0 text-to-speech) and pack them for the game.

    python tools/voice/generate.py --models <dir with kokoro-v1.0.int8.onnx and voices-v1.0.bin> [--voice bm_george] [--speed 1.08]

Reads tools/voice/inventory.json (written by `VOICE_EXPORT=1 npx vitest run tests/engineerClips.test.ts`), records every clip,
trims the silence, evens out the loudness, encodes each as Ogg Opus with ffmpeg and packs them into
public/voice/engineer.bin with an index in public/voice/engineer.json. Needs: kokoro-onnx, soundfile, numpy, ffmpeg on PATH or --ffmpeg.
See tools/voice/README.md.
"""
import argparse, json, re, subprocess, sys, tempfile, pathlib
import numpy as np
import soundfile as sf
from kokoro_onnx import Kokoro

ROOT = pathlib.Path(__file__).resolve().parents[2]
SAY = {  # how to write what Kokoro would otherwise misread
    r"\bVSC\b": "V S C",
}
TARGET_RMS_DB, PEAK_DB, SILENCE_DB = -21.0, -2.0, -46.0

def db(x): return 20 * np.log10(max(x, 1e-9))

def post(samples: np.ndarray, sr: int) -> np.ndarray:
    # Trim leading/trailing silence, keeping a short pad so the clips can be joined closely.
    env = np.abs(samples)
    win = int(sr * 0.01)
    smooth = np.convolve(env, np.ones(win) / win, mode="same")
    live = np.where(smooth > 10 ** (SILENCE_DB / 20))[0]
    if len(live):
        a = max(0, live[0] - int(sr * 0.02)); b = min(len(samples), live[-1] + int(sr * 0.03))
        samples = samples[a:b]
    fade = int(sr * 0.008)
    samples = samples.copy()
    samples[:fade] *= np.linspace(0, 1, fade); samples[-fade:] *= np.linspace(1, 0, fade)
    rms = np.sqrt(np.mean(samples ** 2))
    gain = 10 ** ((TARGET_RMS_DB - db(rms)) / 20)
    peak = np.max(np.abs(samples * gain))
    gain = min(gain, 10 ** (PEAK_DB / 20) / max(peak / gain, 1e-9))
    return samples * gain

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--models", required=True)
    ap.add_argument("--voice", default="bm_george")
    ap.add_argument("--speed", type=float, default=1.08)
    ap.add_argument("--ffmpeg", default="ffmpeg")
    ap.add_argument("--only", default="", help="comma separated clip keys to record (for trying a voice)")
    a = ap.parse_args()
    inv = json.load(open(ROOT / "tools/voice/inventory.json", encoding="utf-8"))
    if a.only: inv = [c for c in inv if c["key"] in a.only.split(",")]
    models = pathlib.Path(a.models)
    kokoro = Kokoro(str(models / "kokoro-v1.0.int8.onnx"), str(models / "voices-v1.0.bin"))
    lang = "en-gb" if a.voice.startswith(("bm_", "bf_")) else "en-us"
    out = ROOT / "public/voice"; out.mkdir(parents=True, exist_ok=True)
    blob = bytearray(); index = {}
    with tempfile.TemporaryDirectory() as tmp:
        for i, clip in enumerate(inv):
            text = clip["text"]
            for pat, rep in SAY.items(): text = re.sub(pat, rep, text)
            samples, sr = kokoro.create(text, voice=a.voice, speed=a.speed, lang=lang)
            samples = post(np.asarray(samples, dtype=np.float32), sr)
            wav = pathlib.Path(tmp) / "c.wav"; opus = pathlib.Path(tmp) / "c.ogg"
            sf.write(str(wav), samples, sr)
            subprocess.run([a.ffmpeg, "-y", "-loglevel", "error", "-i", str(wav), "-ac", "1", "-c:a", "libopus", "-b:a", "32k", "-application", "voip", str(opus)], check=True)
            data = opus.read_bytes()
            index[clip["key"]] = [len(blob), len(data)]
            blob += data
            print(f"[{i + 1}/{len(inv)}] {clip['key']}  {len(samples) / sr:.2f}s  {len(data)} bytes", flush=True)
    (out / "engineer.bin").write_bytes(bytes(blob))
    (out / "engineer.json").write_text(json.dumps({"voice": a.voice, "clips": index}, separators=(",", ":")), encoding="utf-8")
    print(f"packed {len(index)} clips, {len(blob) / 1024:.0f} KB, voice {a.voice}")

if __name__ == "__main__":
    sys.exit(main())
