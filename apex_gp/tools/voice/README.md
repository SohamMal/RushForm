# Engineer voice recordings

The race engineer is played from recorded clips (`src/audio/engineerClips.ts`), not browser speech. The clips are made offline
with [Kokoro](https://github.com/thewh1teagle/kokoro-onnx) (Apache-2.0 model and code) and shipped as `public/voice/engineer.bin`
(packed Ogg Opus, about 0.5 MB) with an index `public/voice/engineer.json`. A line the clips cannot build falls back to the
browser's speech synthesis, so the game still talks if the files are missing.

## How a line is said
Written lines mark what changes in braces: `Box on lap {five} for {hards}`. Fixed pieces are recorded sentence pieces; the
braced words (numbers, tyres, driver surnames, penalty reasons) are recorded once each and reused. A new line with the same
words needs no new recording; a new word or sentence needs the steps below.

## Re-recording (new line, new word, or a different voice)
1. `VOICE_EXPORT=1 npx vitest run tests/engineerClips.test.ts` writes `tools/voice/inventory.json` (everything the catalogue can say).
2. Set up once: `python -m venv v && v\Scripts\pip install kokoro-onnx soundfile numpy`; download `kokoro-v1.0.int8.onnx` and
   `voices-v1.0.bin` from the kokoro-onnx release `model-files-v1.0` (about 115 MB, not kept in the repo).
3. `python tools/voice/generate.py --models <model dir> --voice bm_george --ffmpeg <path to ffmpeg>`
   Voices: British male `bm_george` `bm_lewis` `bm_daniel` `bm_fable`; American male `am_michael` `am_adam` `am_eric` `am_liam` `am_onyx`.
   `--speed 1.08` is the pace; `--only key1,key2` records just those clips.
4. `npx vitest run tests/engineerClips.test.ts` checks every line in the catalogue has its clips.

The radio sound (band limit, drive, compression, squelch and static) is applied at playback, not baked into the clips.
