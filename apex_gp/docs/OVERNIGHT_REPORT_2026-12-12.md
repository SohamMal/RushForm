# Overnight report, 2026-12-12 (performance session)

Branch `perf/overnight-2026-12-12`, worktree `C:\Users\SOHAM\Downloads\apex_gp_perf`, cut from `feature/pit-lane` at 105c4e8.
Nothing was pushed or merged. The other session's uncommitted work in `apex_gp_pit` was not touched (this worktree has only what was committed).
Decision: the instructions did not name the branch, so I made `perf/overnight-2026-12-12` and a separate worktree; the folder I was started in
(`apex_gp_pit`) is the race-systems session's worktree with uncommitted edits, and committing there would have collided with it.

## The short version (plain language)

1. **The game is limited by the graphics chip, not the processor.** On the AMD 860M, one frame of a 20-car race takes about 16 ms of GPU time
   (measured with a GPU timer, not guessed). A 60 FPS frame is 16.7 ms, so the GPU is right at the limit: frames flip between 16 ms and 33 ms. That
   is the stutter. The cost is spread over many things, no single culprit: the track and scenery together are about a third, the other 19 cars and
   the shadow pass about 2 ms each, the five post-processing passes about 4 ms together.
2. **Why the game freezes for seconds when it starts, and hitches at three moments of every race.** Every new shader (graphics program) costs
   about 150 to 300 ms to compile on this machine, one after another. The game needs 54 of them for its first frame, so the first frame takes about 7 s in my tests
   (in headless Edge on this machine; a real window should be similar on the same hardware). Inside a race there is one more shader that first
   appears about 15 s after the start (about 190 ms). Three more hitches (at the race start, at the start lights, at lights out; 150 to 280 ms each)
   disappear completely when every on-screen overlay (HUD) is hidden, but I did not manage to pin them to one overlay. See task 2.
3. **One fix that is proven**: merging two full-screen graphics passes and removing a full-screen copy. The picture is unchanged (pixel diff
   within the run-to-run noise) and the GPU time per frame drops by 1.6 ms, in 3 out of 3 matched pairs. Details in task 3.
4. Things I tried that did **not** work are listed too (a shader "warm-up", hiding single overlays, removing backdrop blur). I reverted them.

## Setup notes

- New measuring tools (all in `apex_gp/e2e`, run only when their env variable is set, so the normal test run ignores them):
  `perf-breakdown.spec.ts` (task 1), `perf-hitch.spec.ts` + `perf-trace.spec.ts` + `perf-dom.spec.ts` (task 2), `perf-ab.spec.ts` (matched A/B of
  any query option, interleaved), `perf-shot.spec.ts` + `tools/image_diff.py` (picture check), `tools/trace_long_events.py` (Chrome trace reader).
  Shared helpers in `e2e/perfUtil.ts`. `PROF=1` makes the Playwright server build without minifying (readable function names in profiles).
- **GPU time** is measured with `EXT_disjoint_timer_query_webgl2` around `rig.render()` (patched in by the test only). It is the time the GPU
  spent on the whole render call. This is what the older baseline lacked ("GPU time is not measured").
- Frame timing noise seen in this session: p50 of the same configuration between page loads varied 16.1 to 17.2 ms (GPU ms 16.1 to 17.2), so a gain under
  about 1 ms is not provable with one pair. I only claim gains that held in every pair.

## Task 1: render cost breakdown (done)

Method: one 20-car race (8 laps, autopilot, 1920x1080, Medium, vsync and frame cap off, same as the baseline), each part is switched off at run time and
back on every 60 frames, 10 cycles per part, so both sides see the same stretches of the lap (my first version used 240-frame blocks and the lap position
alone changed results by several ms, so those runs were thrown away; the raw files `breakdown-race-r1.json` / `breakdown-practice-r1.json` are the old
design and should not be used). Two full race runs (`breakdown-race-i1.json`, `-i2.json`) and one practice run (`breakdown-practice-i1.json`).
"Saved" = median with the part on minus median with it off, so a bigger number means that part is more expensive. The table is sorted by GPU + CPU.

| Part switched off | GPU ms saved (race, run 1 / run 2) | render CPU ms saved (race, run 1 / run 2) | frame p50 ms saved (mean of 2) | draw calls saved | triangles saved (M) | practice: GPU / CPU ms |
|---|---|---|---|---|---|---|
| all world geometry (track+scenery) | 3.41 / 4.54 | 6.84 / 6.38 | 9.2 | 224 | 3.00 | not valid (see below) |
| other cars (all but nearest) | 1.58 / 0.55 | 2.77 / 2.5 | 3.7 | 214 | 0.38 | n/a (no other cars) |
| shadow pass (map update) | 1.74 / 1.85 | 1.4 / 1.82 | 2.8 | 88 | 2.34 | 1.46 / 1.20 |
| trees + skyline + banks | 1.34 / 1.49 | 0.95 / 1.18 | 1.6 | 29 | 1.57 | 1.59 / 0.93 |
| post: colour grade | 0.78 / 1.4 | 0.39 / 1.22 | 1.5 | -19 | 0 | 0.41 / 0.17 |
| grandstands + backdrop + banners + terraces | 0.79 / 0.64 | 0.73 / 0.93 | 1.4 | 24 | 0.33 | 1.24 / 0.74 |
| post: motion blur | 0.95 / 1.27 | 0.13 / 0.3 | 0.8 | 10 | 0.02 | 0.59 / 0.42 |
| post: FXAA | 0.88 / 0.83 | 0.35 / 0.51 | 1.0 | -3 | 0 | 0.59 / 0.52 |
| post: bloom | 0.78 / 0.72 | 0.65 / 0.06 | 0.9 | 15 | 0.05 | 0.84 / 0.66 |
| track wear + skid marks | 0.76 / 0.53 | 0.08 / 0.78 | 1.4 | 29 | 0.03 | 0.60 / 0.97 |
| verge + paved runoff | 0.35 / 0.2 | 0.55 / 0.44 | 0.6 | -5 | 0.04 | 0.15 / 0.23 |
| racing line | 0.68 / 0.34 | 0.58 / -0.08 | 0.1 | -24 | -0.04 | -0.51 / -0.27 |
| tyre smoke + sparks | 0.5 / 0.07 | 0.24 / 0.36 | 0.8 | -48 | 0.03 | 0.49 / 0.05 |
| sky | 0.57 / 0.47 | 0.26 / -0.34 | 0.6 | -10 | -0.02 | 0.32 / 0.58 |
| trackside group | 0.09 / 0 | 0.22 / 0.42 | -0.1 | 12 | 0.09 | 0.01 / 0.61 |
| crowd + flags | 0.24 / 0.15 | 0.02 / 0.25 | 0.5 | 4 | 0.12 | 0.49 / -0.06 |
| post: heat haze | 0.14 / -0.05 | -0.01 / 0.48 | 0.2 | 11 | 0 | -0.43 / -0.08 |
| pit lane + pit box | -0.44 / 0.02 | -0.27 / -0.05 | -0.5 | 8 | 0 | -0.02 / -0.08 |
| ground AO + tree AO + contact shadows | 0.09 / -0.24 | 0.08 / -0.97 | -0.8 | -24 | 0.05 | 0.04 / 1.88 |
| HUD and DOM overlays (display:none) | 0.1 / -0.05 | -0.34 / -1.23 | -0.2 | -4 | 0 | 0.11 / -0.26 |

How to read it: anything under about 0.5 ms is inside the noise (negative numbers are noise). Rows overlap (trackside group is inside the stands/trees
numbers; "all world" is the sum of the track and scenery and more). Practice: "all world geometry" there is invalid (its CPU saving of 17 ms is larger than the
whole frame; in practice the player's car is a top-level object and got hidden too); the other practice numbers are single runs.

Page-load variants (one load each, race, `breakdown-spec-race-spec.json`), to show what the quality knobs buy. The unchanged preset was loaded three times:
GPU 16.39 / 17.21 / 16.10 ms, frame p50 18.1 / 20.8 / 18.4 ms.

| Variant | GPU ms | render CPU ms | frame p50 ms | draw calls |
|---|---|---|---|---|
| preset (3 loads) | 16.1 to 17.2 | 11.3 to 12.1 | 18.1 to 20.8 | 394 to 429 |
| no sun shadows at all (`cascades:0`) | 13.16 | 8.96 | 15.2 | 317 |
| shadow map 1024 instead of 2048 | 15.29 | 10.25 | 16.5 | 389 |
| render scale 0.75 | 13.37 | 9.93 | 17.5 | 415 |
| render scale 0.5 | 11.23 | 9.53 | 16.2 | 420 |
| no car LODs (`lod=0`) | 21.07 | 14.49 | 23.7 | 1841 |
| bloom and haze off | 14.13 | 10.18 | 15.7 | 402 |
| motion blur off | 14.73 | 10.47 | 16.5 | 354 |

What this says:
- Halving the number of pixels (scale 0.5, a quarter of the pixels) only saves about 5 ms of 16. About 11 ms is **per-vertex / per-draw / fixed** cost, not pixel cost.
  3.8 million triangles go through the GPU every frame (including the three shadow cascades); 3.0 M of those are track and scenery.
- The long track meshes (road, walls, fences, kerbs, gravel, tyre walls, fence posts) are each ONE mesh for the whole lap, and the 1500 trees are 6 instanced meshes spread over the
  whole lap, so the camera can never cull any of them: all are drawn, and drawn again in each shadow cascade, every frame. Splitting them into chunks of track would let the GPU skip
  what is behind the camera. This is the largest likely saving (up to about 3 to 4 ms GPU) but the track meshes are built in `trackView.ts`, which I was told not to touch
  (other terrain work is under way there). **Owner decision: allow a chunked build once that terrain work is merged.** The trees (`scenery.ts`) are mine to change; see task 3, not done yet.
- The other 19 cars cost 2.5 to 2.8 ms of CPU in `render()` and 0.5 to 1.6 ms GPU, from about 215 draw calls (about 11 per car).
- Post-processing (blur, bloom, grade, FXAA, haze, output) is about 3.5 to 4 ms of GPU together, on simple full-screen shaders: this machine is bandwidth-limited there.

## Task 2: hitch hunt (partly done: three of the four causes found, one not isolated)

Tools: Chrome CPU profile through CDP (`perf-hitch.spec.ts`, 250 us sampling, unminified build with `PROF=1`), long-animation-frame and long-task observers, a per-frame record of
the number of GPU programs, a full Chrome trace (`perf-trace.spec.ts`, read with `tools/trace_long_events.py`). Raw: `perf/hitch-*.json`.

**Finding A, proven: the first frame takes about 7.4 s because of shader compiles.** The profile of that frame puts 6.9 s of 7.2 s in three.js `onFirstUse`
(waiting for the program link), and the Chrome trace shows the GPU process busy with `D3DCompile` jobs of 180 to 300 ms each, back to back, one pixel shader each (13 of them above 40 ms in the 3 s I traced; the 54 programs in all).
three.js's program count goes 0 to 54 in that frame. This is also load time (task 5).

**Finding B, correlated, not yet proven to disappear: one more shader appears mid-race.** In every run the program count goes 54 to 56 at the race start (AI cars appear, two shadow "depth" variants) and 56 to 57 at
about 15 s after the start, with a hitch of 150 to 200 ms on exactly that frame (the new program is a `depth` variant, i.e. the shadow pass drawing something for the first time). I tried a fix: a `SceneRig.warmUp()` that draws every object once, visible and
not culled, when the race is created. It raised the program count from 57 to 87-90 (so the hitch frames themselves still occurred in 2 of 3 runs) and made the race start itself take about 4 s of compile
time in the trace. **Net: worse. Reverted, not committed.** A better route is to avoid creating the variants (use the same depth material for all shadow casters) or to compile in parallel with `compileAsync` behind
the existing start screen; not done.

**Finding C, proven by elimination but not isolated: three hitches per race are caused by something on the DOM overlay.** Three hitches (about 200 to 280 ms at +0.2 s after the race is created, 150 to 300 ms at +2.2 s
when the start lights show, 130 to 200 ms at +9 s, lights out) happened in every control run (3 of 3 runs with the frame limit removed, 3 of 3 with normal 60 Hz pacing). With every DOM overlay set to
`display:none` from the race start they were gone in 3 of 3 runs in both modes (apart from the late shader hitch of finding B, and 2 of 3 runs of the +0.2 s one under normal pacing).
The profile shows the main thread blocked inside `gl.uniformMatrix4fv` (260 ms and 140 ms): it is waiting for the GPU process, which in the trace is busy with `RendererRasterWorker` / `DoEndRasterCHROMIUM::Flush` jobs of 197 and 286 ms at the same moments (the compositor drawing the page).
Things I tried to isolate it, all inconclusive or negative: hiding single panel groups (tower, circuit map, pit radio and radar, top/bottom HUD, start lights: each still left at least one of the hitches);
removing every `backdrop-filter` (no change); painting the overlays invisibly in advance (no change). I did not find the cause. **Lead for the owner/next session:** the hitches happen when the page first gets many new painted elements at
once; a bisect that removes elements one at a time during a live race (`HIDE_DOM` / `STYLE` in `perf-hitch.spec.ts`) in 3-run groups would find it. Reproduce:
`PERF_HITCH=1 VSYNC=1 LABEL=x QUERY='&warm=0' npx playwright test e2e/perf-hitch.spec.ts` and compare with `HIDE_DOM=1`.

**The "frame bursts of 10 to 20 slow frames"** from the baseline: not reproduced in any of my ~30 race runs. Not explained.

**A caveat about the test harness.** With `--disable-gpu-vsync --disable-frame-rate-limit` the game renders faster than the GPU can finish, so the GPU queue becomes deep and any call that has to wait for the GPU (uploads, compositor raster)
takes as long as the queue. The hitches in finding C remained under normal pacing (VSYNC=1), so they are real, but the harness numbers for frame p95/p99 are not what a player sees.

## Task 3: fixes (in progress; one proven so far)

### 3.1 Fewer full-screen passes (proven, committed)

What changed: (a) the scene used to be drawn into its own buffer and then **copied** (a full-screen half-float copy) into the post chain; motion blur now reads the scene buffer directly
(`skipSceneCopy`); (b) tone mapping (`OutputPass`) and the colour grade were two full-screen passes; they are now one shader (`fuseOutputGrade`, in `GradePass`). Both are on by default and
can be switched off for a comparison with `?spec=fuseOutputGrade:0,skipSceneCopy:0`. Files: `src/render/scene.ts`, `src/render/post/passes.ts`.

Picture check (1280x720 practice view, paused on the grid, `docs/perf/shots/post-legacy.png`, `post-fused.png`, `post-legacy-2.png`): legacy vs legacy (two runs of the old chain)
differ in 0.435 % of pixels, mean difference 0.050 of 255 (animated clouds and dither); new vs legacy differ in 0.507 % of pixels, mean 0.082. So the new picture is the same within run-to-run noise.
(My first version of the fused shader was wrong (a duplicate-function shader error gave a black screen); the screenshot check caught it before any timing.)

Matched A/B in a 20-car race, 3 loads each, interleaved, same build (`perf-ab.spec.ts`, raw: `perf/ab-post-fuse.json`, `perf/ab-post-fuse-split.json`):

| Variant (medians of 3 loads) | GPU ms | frame p50 ms | frame p95 ms | render CPU ms |
|---|---|---|---|---|
| old chain | 15.51 | 16.9 | 34.8 | 11.10 |
| both changes | 13.90 | 15.4 | 32.9 | 10.33 |
| old chain (second run) | 15.45 | 17.3 | 34.0 | 10.85 |
| fused output+grade only | 14.50 | 16.2 | 34.2 | 10.67 |
| no scene copy only | 14.48 | 16.1 | 33.9 | 10.63 |

Per load, old chain GPU 15.04 / 15.51 / 15.65 and 15.45 / 15.52 / 15.23; both changes 13.91 / 13.28 / 13.90. Every new load is faster than every old load. Gain: **about 1.6 ms of GPU time per frame (10 %)**, about 1 ms
from each change. The p95 (33 to 35 ms) barely moves: the frames over the 16.7 ms budget are still over, so this alone does not remove the 16/33 ms alternation; it moves the median under the budget.
The frame p50 gain (1.5 ms) is below the 2 ms noise floor stated in the brief; the GPU-timer number is what carries the claim.

### 3.2 Tried and reverted (no gain inside the noise; code not committed, raw numbers kept in `perf/`)

| Idea | Matched A/B (20-car race, 3 to 4 loads each) | Result |
|---|---|---|
| Split the 1500 trees into map cells so the camera and the shadow cascades can skip cells (identical picture), cell 120 / 250 / 500 m, `perf/ab-trees-cells.json` | legacy GPU 13.48 / frame p50 15.1; 120 m: 14.64 / 19.2 (worse, 750 draw calls); 250 m: 13.19 / 15.4; 500 m: 13.29 / 15.1 | No gain (0.2 to 0.3 ms GPU, inside the spread of 0.7). The trees' cost is not in the triangles that culling could skip. Reverted. |
| Hang the unused car detail levels outside the scene graph (so their matrices are not recomputed; identical picture), `perf/ab-lod-detach2.json` | off: GPU 13.75 / render CPU 10.04 / p50 15.8; on: 13.95 / 10.10 / 15.5 | No gain. (First version doubled the draw calls because the parts of the detached levels still cast shadows: found by the A/B, fixed, but the fixed version is neutral.) Reverted. |
| `SceneRig.warmUp()` (draw everything once at race creation to compile shader variants early) | see task 2, finding B | Programs 57 to 87-90, the race start then takes about 4 s to compile; hitches remained. Reverted. |

The steady-state CPU profile of a race (`perf/profile-race-1.json`, 10 s, unminified build, `e2e/perf-profile.spec.ts`) says where the main thread goes (percent of all samples):
`rig.render` 58 % (of which three.js `setProgram` + uniform upload 23 %, shadow-map render 8 %, `updateMatrixWorld` 11 %), the simulation 22.5 % (of which `TrackModel.project` + `sample` about 12 %), the rest is the HUD and glue.
`TrackModel.project` (src/sim/track/trackModel.ts) is the single hottest function of the whole game. It is already optimised with a hint bound; a faster version has to return bit-identical results because the 500 Hz sim is deterministic, so I did not touch it overnight. Candidate for a day-time session with a golden replay test.

### What would still help most (needs the owner's go-ahead, not done)

1. **Chunk the track meshes** (road, wall, fence, kerb, gravel, tyre wall, fence posts, grass) by arc length in `trackView.ts` / `sweep.ts` so the camera and shadow cascades can skip what is behind them. It is the largest likely saving (3.0 M of the 3.8 M triangles per frame belong to the world, and none of them can be culled today). Blocked on the rule "do not touch `trackView.ts`" while there is other terrain work there.
2. **Fewer shader programs** (54 at start; about 190 ms each to compile here). Reusing the same depth material for all shadow casters, and a single car material path without clear coat for AI cars, would cut start-up and remove the mid-race compile. It changes shaders, so it needs the screenshot check and the owner's eye.
3. **Find the overlay that causes the three race-start hitches** (task 2, finding C).

## Task 4: determinism audit (done)

Result in one line: **the simulation is deterministic and does not depend on the frame rate; I found nothing that breaks that.** Proof is a new test file, `tests/determinism.test.ts` (7 tests, 13 s, exact comparisons, no tolerances):

- the same scripted driver twice gives the identical vehicle state after 3 s (13 values, including wheel speeds);
- the state after exactly N steps is identical when the steps are delivered by the fixed-step loop at 30, 60, 75, 144, 240 fps and with a random 4 to 40 ms jitter;
- a frame over the cap (background tab) drops time but every step is still exactly 1/500 s;
- a 6-car race (incidents high, penalties strict) from seed 7 run twice gives an identical fingerprint of every car's x, y, yaw, speed, distance, laps, penalties, order, flag and clock after 14 s;
- seed 8 gives a different one (so the test can fail);
- the same race driven through the loop at 30 fps, 144 fps and jittered frames gives the same fingerprint as stepping directly.

What the audit looked at (searched all of `src` for `Math.random`, `Date.now`, `performance.now`, `setTimeout`, `requestAnimationFrame`):

- `src/sim`: none of them (the lint rule `no-restricted-globals` / `Math.random` ban in `eslint.config.js` already enforces it). Maps and sets are used with insertion order, which is deterministic when the insertions are.
- `Math.random` remains in audio only (`audioEngine.ts:201`, `radioVoice.ts:76,110`: random start offsets of noise buffers; cosmetic, and `radioVoice.ts` is a forbidden file) and **`src/render/rain.ts`: fixed** (rain streak layout now uses the seeded `Rng`, so rain looks the same each session and screenshots can be compared; test included).
- `Date.now()` in `input/phone.ts` and `input/hostedPhone.ts` only checks how old the last phone packet is (300 ms), it does not enter the simulation timeline except through which input value is sampled; that is inherent to a live controller and cannot be replayed from wall time. Fine.
- `performance.now()` in `render/scene.ts` (timing only), `render/track/crowd.ts:222` (crowd animation clock, picture only), `radioVoice.ts:153` (audio timing; forbidden file).
- The replay/ghost path (`render/practiceGhost.ts`) records by simulated lap time, not wall time.

Findings in files I may not edit (for the race-systems session):
- `tests/incidents.test.ts` line 36 writes a debug file to a fixed path under `C:/Users/SOHAM/AppData/Local/Temp/inc.txt`. On any other machine or after that folder is cleaned the test throws `ENOENT`. It should be removed or written to `os.tmpdir()`. (It passed here because that folder exists.)

Commit: "Determinism tests ... rain seeded".

## Task 5: load time and bundle size

**Plain version.** The 900 kB bundle warning is not what makes the game slow to start. Downloading and parsing the code is about 0.13 s of a 3.5 s start. Splitting the bundle would save at most about 0.1 s, so I did not split it (it also adds risk for little gain). What does take time is building the world at start-up: the track geometry (about 1.8 s) and the car level-of-detail models (about 0.4 s), then the first frame's shader compile (about 1.3 s). I made the car LOD build faster with a drop-in vertex welder that gives identical output. The game is ready 0.7 s sooner.

**Measure.** `e2e/perf-load.spec.ts` (`PERF_LOAD=1 LABEL=x RUNS=5`), fresh browser context per run, headless Edge, Medium, dynres off. "ready" = `window.__apex` exists. The first run of each batch is a cold-start outlier (about 4.2 s) in both arms, so I report the median of 5.

| | ready (ms), 5 runs | median |
|---|---|---|
| before (three's `mergeVertices`) | 4222, 3507, 3446, 3468, 3409 | 3468 |
| after (`weldVertices`) | 3488, 2818, 2755, 2725, 2757 | 2757 |

Every after-run is faster than every before-run. Raw: `perf/load-before-weld.json`, `perf/load-after-weld.json`.

**Where start-up goes (marks in main.ts, temporary, not committed; 3 runs agree).** JS start at about 150 ms, simulation 36 ms, SceneRig 60 ms, **TrackView 1780 ms**, car 330 ms, the rest under 100 ms, then about 1.3 s of shader compile on the first frame. CPU profile of the load (`e2e/perf-loadprof.spec.ts`): three's `mergeVertices` in the car LOD build 500 ms self (unminified profile), `segDist2` called from `buildEmbankments` 245 ms and `buildTrees` 134 ms, `onFirstUse` (program uniforms) 279 ms.

**Change.** `src/render/car/weld.ts` (`weldVertices`): same quantisation, same vertex order and index as three's `mergeVertices`, but numeric hashing instead of a string per vertex. `carLod.ts` uses it. `tests/weld.test.ts` checks index and every attribute are identical to three's on 6 cases (indexed and not, 3 tolerances). Falls back to three's version for interleaved, normalised or morph attributes. Picture: the LOD geometry is identical, so no screenshot change is expected (not separately screenshotted).

**Not done, for the owner.** The biggest remaining start-up cost, TrackView (1.8 s: embankments and trees call the track projection per point), sits in `trackView.ts` / `terrain.ts`, which I was told not to touch because they are being edited elsewhere. A daytime session could cache or spatially index those queries.

## Commits on `perf/overnight-2026-12-12` (cut from 105c4e8; nothing pushed or merged)

- 53d0997 Perf tooling: render cost breakdown, hitch hunt, GPU-timed A/B, picture diff; hitch/shader findings; qualifying and career design docs
- 8833b42 Post chain: no full-screen scene copy, tone mapping and colour grade in one pass (-1.6 ms GPU per frame, same picture)
- b13f77e Perf: CPU profile spec, tree-cell and LOD-detach experiments (no gain, reverted), report
- 62431fe Determinism tests (frame-rate independence, same seed twice, race from a seed); seeded rain layout
- a0bfcfb Faster start-up: car LOD vertex welding (ready 3.47 s to 2.76 s median), load-time specs, report

## Open-ended list: not started

Mobile emulation with CPU throttle, 20-lap memory trend, input latency, audio CPU cost and more tests for untested modules were not reached. Each is still open; the tooling in `e2e/perf*.spec.ts` is ready for them.
