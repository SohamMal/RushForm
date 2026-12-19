# Changelog

## Unreleased: every circuit has its own look

- Per-circuit sky, ground, trees, horizon and crowd (`src/render/track/themes.ts`).
- Landmarks for all 18 circuits (`venue.ts`, `monza.ts`); night, sunset and overcast skies (`skyDome.ts`).
- Boards and banners carry each circuit's own name. Visual only: physics and layouts unchanged.
- Browser tests skip the first-run guide; the unreachable duel test is marked skipped.

## v2.03 - Private multiplayer (local preview)

- Create a two-driver room, choose a circuit and lap count, and share the invite. Both drivers choose names and team liveries.
- Race ghost cars with floating rival names, live order and distance, a shared countdown, finish times, best laps, and rematches with swapped grid slots.
- The static package is supplied in `release/apex-gp-v2.03.zip`. Pairing uses the phone controller’s signaling service. To supply a TURN relay, set `VITE_RACE_ICE_ENDPOINT` before building to an HTTPS endpoint returning an `iceServers` array with short-lived credentials. The packaged build uses STUN.

## v2.02 — Direct mobile driving (local preview)

- Play on a touch phone in landscape. Choose left/right steering buttons or calibrated tilt before entering the paddock. Both layouts support simultaneous steering and touch pedals.
- Use Pause → Driving controls to switch steering or set the tilt centre. The first usable motion sample sets neutral. Sensor interruptions preserve that centre during the session.
- The standalone package is `release/apex-gp-v2.02.zip`. v2.01 remains the current released version.

## v2.01 — Cross-network phone controller (2026-12-08)
- **Phone pairing from any network** (`phone/rtc.js`, `src/input/hostedPhone.ts`, `phone/pad.js`, `phone/pad.html`):
  - Added public STUN servers (`RTC_CONFIG`) to WebRTC peer connections so desktop and phone no longer need to be on the same Wi-Fi.
  - Added 6-digit code + short link (`?code=XXXXXX`) pairing via PeerJS's public WebSocket signaling (`wss://0.peerjs.com/peerjs`), replacing manual SDP copy-paste as the primary flow while keeping manual `#offer=` pairing under a collapsible fallback.
  - Updated `pad.html` to accept either `?code=XXXXXX` links or manual 6-digit code entry on static hosts, while preserving `POST /pair` for the local LAN launcher.
- **Verification:** `npm run check` passed (typecheck, ESLint, 23 test files / 132 tests, production build). Live cross-network pairing on Netlify not yet tested.
- **Launch & Track Selection UX** (`src/ui/raceUi.ts`, `src/ui/trackMeta.ts`, `src/ui/trackChoice.ts`, `src/ui/hud.css`, `src/main.ts`):
  - Replaced the flat startup menu with a 3-step flow: **Launch screen** (`Enter Paddock`) → **Mode selection** (`Grand Prix`, `Championship`, `Practice`) → **Track selection**.
  - Tracks are now labelled by country (**Italy**, **Mexico**, **Great Britain**, **Bahrain**) with circuit subtitles, a 2D SVG circuit map generated from each track's centerline, difficulty rating + meter, length, and corner count.
  - Selecting a different track and clicking Start reloads onto that track and launches the chosen session automatically.
- **3D Lobby Showroom** (`src/render/lobbyView.ts`, `src/render/scene.ts`, `src/main.ts`):
  - Track, outdoor sky, and HUD car are hidden while in the lobby menus, and shown only when entering Qualifying, Race, or Practice.
  - Added a 3-car angled studio showroom with dark reflective floor, studio rim lighting, animated kinetic speed-streak backdrop shader, and slow camera drift.

## Graphics phase 5: car materials, first pass (2026-12-05)
- **Paint** (`car/materials.ts`): metalness 0.35 → 0.12, roughness 0.38 → 0.32, clear-coat roughness 0.05 → 0.04. The base is a dielectric colour under a hard clear coat, so the colour reads deeper and the coat carries the sharp reflections.
- **Tyres:** rubber 0x161719 → 0x1f2023, roughness 0.92 → 0.88. Slicks now read dark grey rather than black.
- **Reflection environment** (`scene.ts`, `outdoorEnvironment`): adds a dark uneven tree line with a few grandstands (pale roof edge) and a pale band of boards just below the horizon. Glossy paint now shows a dark-and-bright horizon line. The band is narrow, so the scene's ambient light barely changes.
- **Cost:** none per frame. The environment is baked once at load, and no shader or texture was added to the car. No A/B was run.
- **Effect is modest.** A check by eye on one close camera shows a small change: a horizon highlight on the sidepods, and greyer tyres. Real reflections of the actual surroundings would need a dynamic reflection probe or screen-space reflections. Both have a real per-frame cost and are not done.
- The car's shape is unchanged.

## Graphics phase 4: trackside detail refined (2026-12-05)
- **Big screens show the current track's name** (`track/trackside.ts`), taken from `track.def.name` with the "Circuit" suffix dropped and shrunk to fit. Before, every track showed "PARCO REALE". Checked on Ashby Fields; shipped in `release/apex-gp-2026-12-05-tracks-v2`.
- **Marshals:** two hi-vis orange figures on the platform of each marshal post, on the track side.
- **Flags:** four poles at each bridge approach (9.2 m, above the 4.6 m debris fence), with original two-colour flags. No national or team flags.
- **Bridges:** the first bridge has a solid dark-red painted fascia, so the two bridges look different at speed.
- **Fit with the new 1.25 m wall and 4.6 m canted fence:** checked, nothing changed. The bridge deck's underside is at 6.98 m (the fence top is 5.25 m), screens span 5–9 m, and the tyre stacks sit between lat B-0.78 and B, outside the paved run-off.
- **No new draw calls:** everything added goes into the existing instanced box mesh.
- **Cost**, ABBA on the 860M (Medium, 20-car race, `dynres=0`, TOGGLE=trackside), median frame p50 on vs off:
  - before the additions: 15.30 vs 15.15 ms (+0.15 ms);
  - after: 15.50 vs 15.25 ms (+0.25 ms).
  - Both are within the run-to-run noise, and well under the 1 ms phase budget.
  - Raw samples: `perf/ao-medium-default-trackside-baseline.json`, `-phase4.json`.
- **Not done:** screenshots into `docs/graphics/phase4/` from fixed cameras.

## Paved, painted run-off behind the kerbs (2026-12-05)
- **Owner-approved handling change.** Behind every kerb that has no gravel trap there is now a firm paved strip instead of grass, as in the F1 25 reference shots.
  - New surface `SurfaceId.Runoff = 5` in `sim/track/surface.ts`: grip 0.85 (road 1.0, grass 0.5), rolling resistance 0.014.
  - Where: `TrackModel.runoffMask` (kerb and no gravel), from the kerb's outer edge out to `runoffOuter`. That defaults to 5 m wider, set per track with the optional `pavedRunoff` (0 = off), and is capped to leave 1.5 m of grass at the barrier.
- **Track limits unchanged:** the strip counts as off track (`world.ts`, `race.ts onTrack`), so four wheels on it still invalidates the lap.
- **Effects and audio** treat it like the road: skid marks, smoke and tyre squeal, but no grass dust.
- **Visual:** `track/runoff.ts`, mesh `pavedRunoff`, one draw call, drawn from the same mask. Original canvas texture: a muted green paint band with worn edges, then grey dusty asphalt with tyre marks.
- **Cost**, ABBA on the 860M (Medium, 20-car race, `dynres=0`, TOGGLE=pavedRunoff): frame p50 15.45 vs 15.15 ms, render CPU 9.48 vs 9.77 ms. Within noise.
- **Known:**
  - Parco Reale has only two strips, because most of its kerbed corners are gravel traps.
  - AI cars that run wide now keep more grip, so the AI lap tables may shift slightly.
- **Tapered ends** (owner: "taper them"): `TrackModel.runoffEdge` holds a per-sample outer edge per side. It widens from the kerb edge to full width over `RUNOFF_TAPER` = 15 m at each end of a run (35 % of the run on short runs). Physics (`surfaceAt`) and the mesh both read it, so the grip boundary matches what you see. `runoff.ts` now builds its own ribbon from the samples instead of a fixed-width sweep. The paint band keeps its width; the asphalt part narrows. The ribbon has the same vertex count as before, so the cost was not re-measured.
- **More run-off on Parco Reale corners** (owner: "add more run-off on Parco Reale corners"):
  - Before, all seven corners had gravel on the outside straight from the kerb, and run-off only on the inside.
  - New optional track field `gravelApron` (m), set to 3 in `monza.json`; other tracks keep 0.
  - It lays the paved `runoff` surface from the track edge (behind the kerb where there is one) out to `TrackModel.gravelInner` = kerb edge + 3 m in front of every gravel trap. The gravel starts behind it, and the trap keeps about 13 m of depth.
  - Inside strips that run into an apron are not tapered at that end, so the two join.
  - The gravel mesh in `trackView.ts` now starts at `gravelInner`.
  - Cost, ABBA as above: frame p50 15.10 vs 14.90 ms, render CPU 9.52 vs 9.57 ms. Within noise.
  - Shots: `gravel-apron-turn1.jpg`, `gravel-apron-both-sides.jpg`.
- **Gravel apron on the other circuits too** (owner: "add the gravel apron to the other tracks too"):
  - `"gravelApron": 3` in `mexico.json`, `silverstone.json` and `sakhir.json`. The gravel now starts at 10.3 m (Valle Alto), 11.1 m (Ashby Fields) and 10.9 m (Sahra) from the centreline; the barrier is at 24 m.
  - Kestrel Park, the unit-test circuit (not in the menu), is left at 0 so the physics and AI test baselines don't move.
  - Checked in the game at one gravel corner per circuit, with no console errors.
  - Cost not re-measured: the perf A/B always runs on Parco Reale, and this is the same single run-off mesh, measured within noise there.
  - Shots: `gravel-apron-valle-alto.jpg`, `gravel-apron-ashby-fields.jpg`, `gravel-apron-sahra.jpg`. 131/131 tests pass.
- Shots: `docs/graphics/kerbs-grass/paved-runoff.jpg` (square ends), `paved-runoff-taper.jpg` (tapered). 131/131 tests pass (5 in `tests/runoff.test.ts`); the changed files typecheck and lint cleanly.

## Warmer grass, and a backdrop behind the stands (2026-12-05)
- **Grass:** `GRASS_TINT` in `track/verge.ts` changed from (1.10, 1.06, 0.86) to (1.24, 1.13, 0.76). It is lighter and yellower, closer to the reference's sun-bleached grass, and applies to the verge and the ground alike.
- **Backdrop** (owner: "nothing behind the stands"): `track/stands.ts` `buildBackdrop()`, group `standBackdrop`.
  - A belt of tall broadleaf crowns behind every stand, every 15–21 m. It reuses `broadleafCrown`/`treeMaterials` from `trees.ts`, unmodified. The crowns rise ~8–14 m above the stand top, because the nearer roof edge hides anything lower when seen from the track.
  - 2 m flags on 5 m poles every 16 m: on the roof's front edge for covered stands, and on the rear rail for open stands. They use the new shared `buildFlags()` in `crowd.ts`; the fans' flags use it too.
  - Floodlight masts (26 m or more) with a lamp head tilted towards the track, behind both ends of longer stands and every ~200 m.
  - Six instanced draws, no shadow casting.
- **Cost**, ABBA on the 860M (Medium, 20-car race, `dynres=0`, TOGGLE=standBackdrop):
  - First try, trees every 8–12 m: 18.90 vs 16.85 ms (+2 ms), mostly overdraw of the big leaf cards.
  - Thinned to every 15–21 m: **16.35 vs 16.20 ms (+0.15 ms)**. This is what shipped.
- **Known:** the crowns nearest the camera still show some pale leaf cards up close. They are deeper green now; tuning the leaf atlas would belong to `trees.ts`, which is the other graphics session's file.
- Shots: `docs/graphics/stands-crowd/backdrop-main-stand.jpg`, `backdrop-corner-stands.jpg`. 126/126 tests pass; the changed files typecheck and lint cleanly.

## Three more circuits, track picker, championship, credits screen (2026-12-05)

- **New circuits**: Valle Alto (`mexico`, 4.28 km), Ashby Fields (`silverstone`, 5.88 km) and Sahra International (`sakhir`, 5.39 km).
  - Real layouts from the TUMFTM racetrack-database (LGPL-3.0), shipped under original names. Imported with `tools/import_tumftm_track.mjs`.
  - Flat, like Parco Reale. Elevation is a separate later project, on the owner's choice.
  - Scenery (stands, crowd, trackside, trees) is built from each layout by the existing code.
  - `tools/pit-clash.ts` confirms the pit building stays clear of other track sections on all four circuits.
- **AI**: AI lap tables measured on each circuit with `tools/ai-lap.ts` (`TRACK=<id>`). No offs or wall hits at any pace from 0.72 to 1.03.
  - Above pace ~0.94 the AI gains little on the new layouts.
  - On Valle Alto at pace 1.03 there was one 25° slide, and that lap was slower.
- **Track picker** on the Grand Prix menu. Choosing a circuit reloads the page on it (`src/ui/trackChoice.ts`). `?track=<id>` selects one from the URL.
- **Championship**: the four circuits in order, with points carried over and standings after every round.
  - Rules are in `src/sim/race/championship.ts`, with tests in `tests/championship.test.ts`.
  - Progress is saved in the browser, so it survives the reload between rounds.
  - Standings tie-break: wins, then best finish.
- **Credits screen** on the main menu. Every build now ships:
  - `CREDITS.txt`;
  - `LICENSE-LGPL-3.0.txt` (from gnu.org, downloaded with the owner's OK);
  - `LICENSE-three.txt`.

  The 2026-12-05 hosted release does not have these yet.
- **Performance**: Medium, 20-car race, Radeon 860M, mean FPS: Parco Reale 48, Valle Alto 50, Ashby Fields 51, Sahra 50. The new circuits cost no more than Parco Reale.
  - A first Parco Reale run (33 FPS) overlapped other work on the machine and is left out.
  - Other sessions edited scenery files during these runs, so treat the numbers as approximate.
  - All are below the earlier 63 FPS because of the grandstands, crowd and scenery added since.
  - Data: `docs/perf/stutter-track-*.json`.

## Grandstand roof underside and fascia (2026-12-05)
- The owner saw the stand roof as "one flat sheet". `track/stands.ts` now gives the underside a canvas texture: corrugated sheeting ribs every 0.2 m, panel seams every 2.5 m and dark purlins every 1.6 m across. The tile is 10 m × 16 m, so the spacing is the same on every roof depth.
- The front fascia is deeper (1.5 m, was 0.8 m), dark steel with light trim lines and joints, so the roof edge no longer reads as a thin black line.
- Textures only: no new meshes or draw calls, so no FPS A/B was run.
- Shot: `docs/graphics/stands-crowd/roof-underside.jpg`. 126/126 tests pass; `stands.ts` typechecks and lints cleanly.

## Stand-front banners, taller trackside wall and debris fence (2026-12-05)
- `track/stands.ts`: a banner band covers the plain concrete front wall of every stand (0.4 m up to 2.85 m high). Each 12 m repeat is a black "#ParcoRealeGP" hashtag banner (like the reference's "#MexicoGP") followed by VOLTANO and APEX GP panels. Invented brands only. One draw call, mesh `standBanners`.
- `trackView.ts` barrier (visual only, the physics barrier line is unchanged):
  - The wall is 1.25 m instead of 1.05 m.
  - The debris fence goes up to 4.6 m (was 4.2 m), with a top section canted 0.55 m over the track.
  - The posts are bent to follow the canted top: one merged geometry, still one instanced draw.
- Cost, ABBA on the 860M (Medium, 20-car race, `dynres=0`, TOGGLE=standBanners):
  - Median frame 19.75 ms with the banners on, 18.80 ms with them off.
  - Render CPU 11.70 vs 11.50 ms.
  - A 1 ms difference from one textured strip is unlikely, and earlier runs on this shared machine swung by ±1 ms in both directions (verge: −1.1 ms). Treat it as at most ~1 ms; re-run if it matters.
  - The fence and posts were not A/B'd separately: a few hundred extra triangles, no new draw calls.
- 122/122 tests pass. `stands.ts` and `trackView.ts` typecheck and lint cleanly. Shots: `docs/graphics/stands-crowd/stand-banners.jpg`, `fence-canted-top.jpg`.

## Crowd tuned closer to the reference (2026-12-05)
- Problem (owner's screenshot `docs/graphics/stands-crowd/main-stand-before-tuning.jpg`): almost every fan had their arms up, and the colours were bright, evenly mixed "confetti"; the covered stands were as bright as the sun-lit ones.
- `track/crowd.ts`: the atlas is now column = shirt colour, row = pose, so the mix can be controlled. 85 % of fans are seated, 10 % have one arm up, and 5 % stand with both arms up. Only half of those bounce.
- The palette is muted: red, off-white, navy, black, grey and dark green, with a little orange and light blue.
- 55 % of fans take the dominant colour of their ~4 m × 3-row group, so colours form clumps.
- Fan flags were cut from 1.8 % to 1.2 % of fans.
- `track/stands.ts`: covered stands are shaded. Crowd brightness runs from 75 % at the front row to 45 % at the back. The seats under a roof use a darker material.
- Same instance counts and draw calls as before, so the cost is unchanged by construction. Not re-measured.
- Shots: `docs/graphics/stands-crowd/`. 122/122 tests pass; `crowd.ts` and `stands.ts` typecheck and lint cleanly. The full typecheck currently fails only in another session's new `e2e/terrace-view-local.spec.ts`.

## Frame stutter investigated, fix parked (2026-12-05)

The p95 frame of ~35 ms (Medium, 20-car race, Radeon 860M) has no single cause. Main-thread CPU per frame is ~15–19 ms: sim ~4.5 ms, render submit ~11–13 ms, the rest ~1.5 ms. That is right at the 16.7 ms budget, so a frame that runs over waits for the next tick.

| CPU time of the previous frame | Chance the next interval is > 25 ms |
| --- | ---: |
| under 15 ms | ~1 % |
| 15–16.7 ms | 8.5 % |
| 16.7–19 ms | 25 % |
| over 22 ms | 58 % |

- Half render scale (ABBA): p95 37–40 → 35 ms, so pixel cost is not the cause.
- Caveat: another session ran typecheck, lint, unit tests and a dev-server game tab at roughly 14:48. That may overlap the ABBA runs (14:48–14:54) and the second baseline run (A2) is slower than the first (A1). Interference would make the baseline look worse, which overstates the half-resolution gain, so the conclusion likely holds. Repeat the ABBA when the stutter work resumes. The spike-vs-CPU table pools race-1 (14:47, before the overlap) with A1 and A2. race-1 alone gives the same pattern: 1.6 % under 15 ms, 8.6 %, 26 %, 46 % at 19–22 ms, 74 % over 22 ms.
- Garbage collection (~3 per second) doubles the spike chance only near the budget.
- The fix is to cut ~3–4 ms of CPU per frame. Anything added to per-frame CPU (scenery, draw calls) makes the stutter more frequent.
- Parked by the owner. When resumed, start with a per-pass render breakdown (shadows / scene / post; measurement only). Then choose between:
  - updating the far shadow cascade every second frame (needs a look check);
  - running the sim in a Web Worker;
  - fewer allocations per frame.
- Tool: `PERF_STUTTER=1 npx playwright test e2e/perf-stutter.spec.ts`. Data: `docs/perf/stutter-*.json`.

## Grandstands, spectators and trackside scenery (2026-12-05)

The main stand has 22 rows under a canopy. The opposite stand has 14 covered rows, and the corner stands have 14 rows. The circuit has 55,352 instanced spectators. Bridges, marshal posts, flags, stacked corner tyres and three circuit-map screens use three instanced meshes. All artwork is generated in the game.

Chrome on the Radeon 860M, 1920 x 1080, Medium, fixed render scale, 20-car race. Twelve alternating samples per comparison. The runs measured visibility toggles in the new scene, so the numbers are not an old-release comparison. The crowd is part of the grandstand group.

| Visible group | Median frame time on | Off | Difference |
| --- | ---: | ---: | ---: |
| Grandstands including crowd | 16.20 ms | 15.30 ms | +0.90 ms |
| Crowd and fan flags alone | 17.60 ms | 16.70 ms | +0.90 ms |
| Trackside scenery | 17.05 ms | 16.30 ms | +0.75 ms |

Raw samples are in `docs/perf/graphics-860m-*.json`. The trackside run preceded a screen-face placement correction. Paired views in `docs/graphics/phase4/` use the dated release as the before image.

## Unreleased — trackside grass and kerbs, reference step 1 (2026-12-05)
- Compared with the F1 25 reference shots in `docs/graphics/reference/` (look only; nothing copied).
- **Trackside grass** (`src/render/track/verge.ts`, one mesh, one draw call, ~46k triangles): grass between the road edge and the barriers is no longer one flat green.
  - Mowing stripes 3.6 m wide run parallel to the track, alternating ±12 % in brightness.
  - Dry, yellower patches (~150 m scale) and smaller clumps, sampled in world space, so they don't visibly repeat.
  - A worn, dusty band in the first ~1.4 m next to the asphalt.
  - Done in the fragment shader from one 128² noise texture; it reuses the ground's lawn image.
  - Chained after the CSM shadow hook: CSM overwrites `onBeforeCompile`, which first dropped the patch silently.
  - Built in 5 m lateral bands, each clipped on its own, so the bands near the road survive inside tight corners.
  - Visual only: the physics surface is unchanged (grass).
- **Grass tint:** a warmer, lighter tint (`GRASS_TINT`) on both the verge and the ground plane, so they match at the wall.
- **Kerbs:** 1.5 m stripes instead of 1 m, matching the reference. The physics kerb ridges (0.5 m) are unchanged.
- Before/after shots are in `docs/graphics/kerbs-grass/`. Typecheck, lint and 122/122 tests pass.
- **Cost on the 860M** (`perf/ao-medium-default-verge.json`): Medium, 20-car race, 1080p, `dynres=0`, the verge shown and hidden in ABBA order. Median frame 24.4 ms with it, 25.5 ms without, so no measurable cost (the difference is within noise, and in the "wrong" direction). The machine was shared, so absolute FPS (~40) is lower than the clean 63; the A/B is balanced.

## Unreleased — dynamic resolution; Medium holds 60 on the 860M (2026-12-05)
- **Dynamic resolution** (`src/render/dynamicResolution.ts`, all presets):
  - When the median of the last 30 frames is slower than 17.5 ms (~57 FPS), the render resolution drops one 5 % step, down to 70 % at most.
  - It goes back up when the median is under 14.5 ms. At a vsync-capped 60 FPS, which hides headroom, it tries one step up every so often. A trial that turns out too slow is undone at once, and the wait before the next trial doubles (4 s up to 32 s).
  - At most one change per second, because each change reallocates the render targets.
  - The HUD shows the scale when below 100 % ("MEDIUM 85%"). `?dynres=0` turns it off; `__apex.dynamicScale` reads it.
  - 6 unit tests (`tests/dynamicResolution.test.ts`).
  - Checked in the browser: at 70 % the frame fills the screen, with no WebGL errors.
- **Clean A/B on the 860M**, Medium, 20-car race, 1080p (`docs/perf/sweep-medium-860m-dynres.json`), 3 alternating rounds. The browser tab was parked and no other session was building:
  - Off: 63 / 64 / 64 FPS.
  - On: 74 / 71 / 66 FPS, but the scale stayed at 100 % throughout, so these frames are identical to "off" and the difference is run-to-run noise.
  - The build already included the graphics-reference session's new trackside grass verge (~46k triangles, 1 draw call), plus Phase 2's contact shadows and ground AO.
  - **Medium now holds 60 FPS at the median on the 860M.** Dynamic resolution is the safety net for slower GPUs and heavier scenes.
- **Correction:** the 38 FPS Medium figure in the final profile below was taken while the machine was shared. My own Browser-pane tab was still running the game in the background (`renderer.setAnimationLoop(null)` does not stop the game's own rAF loop), and other sessions were working. Park the tab on a static file (`/favicon.svg`) before profiling.
- **Open:** the slowest 5 % of frames are ~33 ms (p95), about twice the median, with or without dynamic resolution. That reads as an occasional stutter, not a low frame rate. The cause is not identified yet: GC, sim catch-up steps and shadow-cascade updates are the candidates to check.

## Unreleased — graphics realism, phase 3: leafy trees (2026-12-05)
- **Broadleaf trees** (`src/render/track/trees.ts`):
  - The solid blob crowns, the most cartoon-like thing on screen, are replaced by 5–7 clumps of alpha-tested leaf cards around a small opaque core.
  - Each card faces out of the crown and carries the crown's outward normal, so the sun shades the crown as one rounded mass while the outline stays leafy and broken.
  - The leaf atlas is procedural (2 x 2 cells of leaf clusters, nearly neutral so the per-tree colour sets the hue). The cards cast leafy shadows from both sides.
  - About 400 triangles per tree, as before.
- **Conifers**: six drooping tiers with a procedural needle texture whose alpha breaks up the hem.
- Per-tree colours are lighter, because the leaf texture now multiplies them.
- **Cost**: still instanced (same draw calls). `e2e/perf-ao.spec.ts` with `TOGGLE=trees`, ABBA order, 20-car Medium race on the 860M:
  - With the render scale fixed (`&dynres=0`), all trees cost about 10 % of the frame time: new trees 14.95 vs 13.60 ms (+1.35 ms, ×1.10); old blob trees 26.30 vs 23.75 ms (+2.55 ms, ×1.11), the latter in a slower run of the shared machine.
  - New trees are therefore no more expensive than the old ones, so no distant simplified version was added.
  - A first pair of runs (+0.2 vs +0.85 ms) was invalid: dynamic resolution was already in and could change the render scale between the arms.
  - If more headroom is ever needed, simpler distant trees (or fewer of them) are the lever.
- Screenshots are in `docs/graphics/phase3/`. 122/122 tests pass.

## Unreleased — graphics realism, phase 2: ground contact and car contact shadows (2026-12-05)
- **Car contact shadows** (`src/render/contactShadows.ts`, wired in `src/main.ts`): a soft dark patch under each car's floor and around each tyre. Without it the cars looked like they floated above the track. All cars share one instanced, unlit, transparent quad (a single draw call), which lies flat on the ground and follows each car root's position and yaw.
- **Ground AO** (`src/render/track/groundAO.ts`):
  - Soft dark strips where the barrier walls (both faces), grandstands (front and back) and the pit building meet the ground: one swept mesh.
  - A soft blob under every tree: one instanced mesh.
  - Both are baked when the track loads and are unlit, so the shadow cascades never see them. A flat strip only faces upward when its profile runs outward, so `buildGroundAO` orders the profile points.
- **Cost**: 3 draw calls in total, nothing for the shadow passes.
  - `e2e/perf-ao.spec.ts`: a 20-car Medium race on the 860M, decals shown and hidden in ABBA order (12 samples). Median frame p50: 23.8 ms on, 24.2 ms off. Render CPU: 16.4 vs 16.7 ms. No measurable difference; frame times swing between 13 and 27 ms within the run.
  - A first run in plain on/off order suggested +3 ms, which was the race's own trend.
- On/off screenshots are in `docs/graphics/phase2/`. 116/116 tests pass.

## Unreleased — performance: profile, opponent LODs, auto preset, speed pass (2026-12-05)
Goal: the game will be hosted on the web, so it must hold 60 FPS at 1080p on Medium on an integrated laptop GPU (AMD Radeon 860M), with Low for weaker machines.
- **Performance profile** (`e2e/perf.spec.ts`, run with `PERF=1`, add `GPU=high` for the discrete GPU). Headless Edge, production build, 1920×1080, vsync and frame cap off. For each preset it measures practice and 10- and 20-car races, with opponents on the full model (`?lod=0`) and with LODs as a matched pair. Results: frame p50/p95/p99, CPU time split into sim and render, draw calls and triangles summed over every pass. Results go to `perf/profile-<gpu>.json`; kept runs are in `docs/perf/`.
- **Opponent LODs** (`src/render/car/carLod.ts`). They are simplified once at load from the player's car with meshoptimizer (MIT): LOD1 is ~15 % of the triangles (from 22 m), LOD2 ~3 % (from 70 m). LOD2's wheels are merged into the body, so a far car is 16 meshes instead of 45.
- **Automatic first-launch preset** (`src/ui/autoQuality.ts`). With no saved choice, the game starts on Medium and times frames behind the main menu. If the median is slower than ~55 FPS, it saves Low and reloads once. G still cycles presets.
- **Speed pass.** It started from the matched LOD run, which showed races were CPU-bound: ~30 ms of CPU per frame on the 860M (~15 ms sim, ~16 ms render submit). LODs alone cut draw calls but did not raise FPS. Changes:
  - **Track projection** (`TrackModel.project`): candidates are compared by distance only, with the full projection computed once for the winner. Grid cells that provably cannot beat the answer near last step's segment are skipped. The results are bit-identical to before: 0 mismatches on 300,000 random points, with and without hints.
  - **Barrier checks** (`world.ts`): the four body-corner projections are skipped when the car is too far from both barriers for any corner to reach one. A seeded 3-lap, 20-car race gives an identical classification to the millisecond with the skip on or off.
  - **Result for the sim:** 35.5 → ~12 µs per car per step, measured headless (`tools/sim-prof.ts`). For 20 cars at 60 FPS that is ~6 → ~2 ms per frame.
  - **Shadow casters.** Each opponent casts its shadow from one shadow-only mesh (LOD1 merged, on layer 1, which only the cascade shadow cameras see), not from ~45–65 parts drawn again in each of 3 cascades. The player car casts from a few merged meshes (body and each wheel, split by single- and double-sided material), with a pixel-identical shadow (0 pixels differ in a fixed-camera comparison).
  - **Material setup** (`SceneRig`): the cascaded-shadow material setup walks the scene only after an object was added, instead of every frame.
  - **Draw calls** in a 20-car grid view on Medium: 848 → 279 (shadow passes 671 → 91).
- **Measured on the 860M**, 20-car race, 1080p, p50 FPS:
  - Low: 65 → **108** (calls 205 → 175, sim 6.6 → 1.5 ms per frame).
  - Medium: ~30 → 23. Calls 1,258 → 379 and sim 14.8 → 5.7 ms, but the frame rate did not rise: Medium on this GPU is now GPU-bound (practice alone, 240 calls: 42 FPS). The next step is the pixel cost of Medium: render scale 1.5, 4× MSAA, bloom, motion blur and three 2048² shadow cascades.
  - RTX 5050, 20-car race with LODs (vs the matched LOD run before the speed pass): Low 30 → 137, Medium 20 → **110** (calls 1,225 → 308, sim 31 → 1.2 ms per frame), High 15 → 103. Medium practice 118 → 147.
  - Runs on this shared machine vary a lot from run to run, so final numbers come from repeated runs. This run: `docs/perf/speedpass-*-run1.json`.
- **Medium's GPU cost** (`e2e/perf-sweep.spec.ts`, one setting changed per run via the developer URL option `?spec=`, e.g. `?spec=msaa:0`). On the 860M in a 20-car race, 4× MSAA is the cost. Bloom, heat haze, motion blur, shadow-map size, shadow distance and render scale 0.8 each moved FPS within the run-to-run noise. Alternating runs on the fixed build (below), 3 rounds each:
  - 4× MSAA: 25 / 26 / 38 FPS.
  - FXAA: 69 / 59 / 68 FPS.
  - 2× MSAA: 37 / 46 / 45 FPS.
  - Integer instead of float depth did not help (measured).
  - **Medium now uses FXAA** (owner's decision, 2026-12-05). High keeps 4× MSAA.
- **Fixed: black frame on Medium/High with MSAA off.** The heat-haze pass sampled the scene depth texture while writing to the render target it was attached to: a WebGL feedback loop (INVALID_OPERATION). Without MSAA the scene now renders into its own target, and its colour is copied into the post chain; the MSAA path is unchanged. The first MSAA-off sweep numbers (59–101 FPS) were measured on that broken frame and are void.
- **Final profile** (`docs/perf/final-860m.json`, `final-high.json`, 1080p, p50 FPS, opponents with LODs), compared with the baseline before any of this work (`baseline-*.json`):

  | | 860M before | 860M after | RTX 5050 before | RTX 5050 after |
  |---|---|---|---|---|
  | Low, practice | 110 | 213 | 164 | 222 |
  | Low, 20-car race | 65 | **100** | 54 | 135 |
  | Medium, practice | 25 | **70** | 133 | 147 |
  | Medium, 10-car race | 17 | 39 | 71 | 137 |
  | Medium, 20-car race | 17 | **38** | 39 | **109** |
  | High, 20-car race | 15 | 36 | 38 | 93 |

  - **Low** holds well over 60 FPS on the 860M in a full race.
  - **Medium on the 860M is not yet a steady 60.** It ran at 38 FPS in this run, but 59–69 FPS in the alternating FXAA sweep an hour earlier under the same conditions. The 860M's numbers swing by up to 2× between runs on this shared machine (thermals, other load), so Medium there lies somewhere in 38–69 FPS. The automatic preset moves such machines to Low when Medium can't hold ~55 FPS.
  - **RTX 5050:** every preset is now above 90 FPS in a 20-car race.
- **Web hosting readiness:**
  - Without WebGL 2 the page now explains what to do (current browser, hardware acceleration, graphics driver) instead of staying blank. Other start-up errors show a readable message. `?simulate=nowebgl` shows the screen for testing.
  - Lost WebGL context (driver reset, GPU memory pressure): the game pauses and says so. When the browser restores the context, it re-renders the reflection environment, and three.js re-uploads the rest. Tested with `WEBGL_lose_context`: the same pixels before and after, and the game keeps running.
  - No source maps in production builds: `dist` is 1.1 MB, down from 5.2 MB. The JS download is about 290 KB gzipped.

## Unreleased — graphics realism, phase 1: colour, sky and ground (2026-12-05)
- Compared with reference screenshots of a current F1 game (look only, nothing copied), the main reasons the game looked "cartoon" were saturated colour and a deep blue sky, flat lighting, blob trees, plain ground and sparse trackside. A 5-phase plan was agreed, with every phase held to an FPS budget because the game will be hosted on the web. Phase 0 (AI-car LODs, automatic quality preset) is done by the AI/race work.
- **Sky** (`src/render/scene.ts`): turbidity 3.5 → 5, mie .004 → .006. After the existing exposure scale, the sky shader now lowers saturation by 15 %, lays a light haze veil over the dome, and fades the horizon into exactly the fog colour. Clouds are white instead of pink-tinted, and the zenith is no longer deep navy away from the sun.
- **Haze**: fog 300–2200 m → 60–2000 m, so the far end of a straight and the distant stands soften.
- **Colour grade** (`src/render/post/passes.ts`): saturation 1.1 → 0.94, contrast 1.06 → 1.1, warmer highlights.
- **Ground textures**, all procedural (new `src/render/proceduralNoise.ts`: wrapping fBm, world noise, normal map from height):
  - Asphalt: 1024 px; neutral-warm grey instead of bluish; blotches a few metres across; stones; worn and dirty edge lines; a grain normal map so the sun catches the surface.
  - Kerbs: worn paint, rubber on the track side, dust on the outside, a grain normal map.
  - Grass: olive instead of neon green; blade streaks and clumps; mowing stripes ±3 % (was ±6 %, sharp-edged).
  - Ground: a 60 m vertex-colour grid with drier and lusher areas a few hundred metres across hides the repeating tile.
- **Cost**:
  - GPU: one extra texture fetch on the road and the kerbs, and the ground plane goes from 2 to 45k triangles (it receives shadows but does not cast them).
  - Load: about 0.45 s of texture generation, measured on a heavily loaded machine (old ground textures: about 0.05 s). To be re-measured on a production build.
- Fixed-camera before/after screenshots are in `docs/graphics/before/` and `docs/graphics/phase1/`. 115/115 tests pass.

## Unreleased — AI drivers and Grand Prix mode (2026-12-05)
- **AI opponents on the same physics as the player** (`src/sim/ai/`). Each AI car is its own `Simulation` and only sends steer/throttle/brake commands. It drives the racing line with a planner and controller, races with a lane planner (follow, choose a passing side, leave a car's width) and recovers after a spin. See `docs/AI.md`.
- **Grand Prix mode** (`src/sim/race/`, `src/ui/raceUi.ts`). A main menu at boot sets race distance (3/5/10/20 laps), opponents (3/5/9/19), AI difficulty (Easy–Expert) and the grid (qualifying, back, random, pole). Then come qualifying (out lap + 3 timed laps), the grid and five start lights, the race with timing tower, position, lap and gaps, the chequered flag, and results with points and the fastest lap. Practice (free drive) is still in the menu, or open `?mode=practice`.
- 10 fictional teams with original liveries. Every AI car reuses the player car's geometry, and only the livery materials differ (`CarView` `template`/`livery` options; liveries parametrised in `src/render/car/materials.ts`).
- Car-to-car contact (`src/sim/race/contacts.ts`), with the same impulse model as the barriers.
- `Simulation.placeAt()` (grid slots, rejoin) and `TrackModel.fork()` (cars share track geometry and keep their own projection hints).
- Pause menu has Resume / Restart / Main menu. R in a race rejoins the track.
- Measured: solo AI laps 1:35.9 (Easy end) to 1:27.8 (Expert end), all clean. In 10-car 2-lap races, no barrier hits and 1–4 contacts above 3 m/s per race.
- Tools: `tools/ai-lap.ts`, `tools/ai-trace.ts`, `tools/ai-race.ts`. Tests: `tests/ai.test.ts` (11 new tests; 110 in total, all pass).

## Unreleased — steering assist follows the tyre (2026-12-05)
- The steering assist's lock limit now sits a fixed fraction below the front tyre's peak slip angle (`GripEstimate.peakSlip`, `src/input/keyboardShaper.ts`). Before, it was a fixed angle that suited only the old tyre.
  - On the old tyre the limits are unchanged.
  - On the new tyre: High 3.4 → 2.0°, Medium 5.7 → 3.4°, Low 9.2 → 5.4° over the angle the corner needs.
  - With the fixed Medium margin, the fronts could run past their peak and push wide on exit, as at Lesmo 1 in the fourth drive.
- Replays of the fourth drive: the second-chicane exit stays on track, and Lesmo 1 runs wide 0.9 s later. A 10-seed driver-model sweep showed no difference beyond its noise. Details in `docs/HANDLING_NOTES.md`.
- New tool: `tools/assist-margin-check.ts`. `tools/human-keys.ts` gains a `MARGIN_SWEEP=1` mode.

## Unreleased — sharper turn-in (2026-12-04)
- **Tyre cornering stiffness raised** (front 33 → 56, rear 40 → 68 per unit load; `src/content/cars/agp26.json`). The tyres used to reach peak grip only at 10–12° of slip angle, so turning in needed a lot of lock and the rear slid at similar angles. They now peak at about 5–6.5°. Peak grip is unchanged.
  - On the 41 corner entries of the third drive (same states, same keys): lateral g 0.3 s after the key press 1.80 → 2.19 g, and peak sideslip 4.6° → 2.3°.
  - Keyboard driver model, 10 seeds: spins 156 → 18, all 10 runs finish, median lap 124.6 → 108.0 s.
  - Faster keyboard steering and front-biased balance changes were tested and rejected: they made spins more frequent. Details in `docs/HANDLING_NOTES.md`.
- Tools: `tools/turnin-match.ts` (matched replays of recorded corner entries) and `tools/tyre-stiffness-check.ts`. `tools/human-keys.ts` gains `VARIANTS=1` and `TYRE_SWEEP=1` modes.
- Tests:
  - The drive-2 spin reproduction pins that build's tyre values.
  - The replay-fidelity probe now picks its event on a 10 ms boundary.
  - All 99 tests pass.

## Unreleased — gravel traps, racing line, TV pod camera (2026-12-04)
- **Gravel traps no longer trap the car** (third drive: the player could not drive out after stopping in the second-chicane gravel).
  - Cause: on gravel, traction control High cut the torque to 5–12 % (its slip-angle and yaw terms treated sliding on loose ground as a spin), and the 0.3 g of loose-surface drag applied at any speed.
  - Fix: on gravel and grass, traction control now only limits wheelspin; loose-surface drag falls to 40 % at walking pace, rising to full at 108 km/h (`looseResistance` in `src/sim/track/surface.ts`).
  - Flat-ground check (`tools/gravel-check.ts`), TC High, before → after:
    - From rest after 6 s: 57 → 75 km/h.
    - Full lock from 20 km/h after 4 s: 26 → 42 km/h.
    - Coasting in from 150 km/h, time to drop below 50 km/h: 5.3 → 5.6 s, so the trap still slows a fast car about as hard.
  - Tests: `tests/gravel.test.ts`.
- **Racing line** (L cycles off / corners only / full; saved between sessions; default full):
  - A chevron strip along the minimum-curvature line, drawn up to 400 m ahead.
  - Its colour depends on your current speed: a point turns red when, reaching it at this speed, you would have to brake hard for what follows; yellow means lift or brake lightly; green means keep going. The braking zone ahead goes red and turns green again once you have slowed enough.
  - Target speeds come from the line's own curvature (`racingLineCurvature`), with braking at 85 % of the car's limit to leave a margin.
  - At 320 km/h before the first chicane it turns yellow about 100 m ahead and red about 150 m ahead, where the autopilot starts braking.
  - Files: `src/render/racingLineView.ts`, `src/render/racingLineModel.ts`. Tests: `tests/racing_line_assist.test.ts`.
- **TV pod camera:** the broadcast view from on top of the airbox, behind and above the driver's helmet, rigidly mounted (moves with pitch, roll and heave, plus camera shake). C now cycles chase / TV pod / cockpit / trackside.
- All 99 tests pass.

## Unreleased — heat haze, rear light, camera shake (2026-12-04)
- **Exhaust heat haze** (`HeatHazePass` in `src/render/post/passes.ts`; Medium and High):
  - The air behind the exhaust shimmers, more on throttle and at high revs.
  - It is a screen-space plume from the exhaust outlet, about 1.1 m long and stretching with speed.
  - The depth buffer limits the distortion to what lies behind the plume.
  - The pass is skipped when the exhaust is off screen (cockpit view).
- **Rear light:** flashes at 4 Hz while the hybrid system would harvest (braking or lifting above 100 km/h), as on real cars; otherwise it glows faintly. Before, it was always fully lit.
- **Camera shake:**
  - Comes from kerbs (by number of wheels on a kerb and speed), suspension movement and a light buffet above 180 km/h.
  - Cockpit: up to about 0.7° of pitch. Chase: up to 5 cm.
  - Two mixed frequencies, so the shake is never regular.
- `exhaustOutlet()` in `src/render/car/agp26Model.ts` is shared by the model and the haze.
- All 91 tests pass.

## Unreleased — trees, horizon and TV cameras (2026-12-04)
- **Trees** (`src/render/track/trees.ts`):
  - Broadleaf crowns are now clusters of lumpy, smooth-shaded blobs, in three shapes, set low over thicker trunks.
  - Conifers are four jagged tiers, in two shapes.
  - Vertex colours give each crown shade underneath and inside, lighter tops and leaf-clump variation; each tree still gets its own tint and size.
  - Cost measured in the browser pane: 60 FPS with the new crowns, 61 with them hidden.
- **Horizon:**
  - The ground plane grows from 3 km to 9 km, so its edge no longer shows as a pale band.
  - Two rings of distant woodland silhouettes now sit beyond the circuit (`forestSkyline`); the fog turns them into a hazy treeline.
- **TV cameras** moved up from 6 m to 9.5 m, above the 4.2 m catch fence. The fence no longer fills the lower half of the trackside view.
- Tests: `tests/trees.test.ts`. All 91 tests pass.

## Unreleased — cockpit view and chase camera (2026-12-04)
- **Cockpit camera fixed:** the eye was 0.31 m behind the driver's helmet, so the view was a black helmet. It now sits inside the helmet, just behind the visor (`driverEye()` in `src/render/car/agp26Model.ts`), looking out past the halo at the front tyres.
- **Steering wheel** (`src/render/car/steeringWheel.ts`), original design:
  - Carbon wheel with grips; it turns with the steering input (about ±95° at full lock).
  - 15 shift lights (green, red, blue) fill from 75 % of the limiter and flash blue at the limiter.
  - A display shows gear and speed.
- **Chase camera:**
  - It smoothed its world position, which made it trail the car by speed × 0.16 s (about 14 m extra at 320 km/h), so the car shrank into the distance on straights.
  - It now smooths its offset from the car: 6.5 m behind at 36 km/h and 8.9 m at 320 km/h. Slides still show, because the heading still lags the car's yaw.
- Tests: `tests/cameras.test.ts`. All 89 tests pass.

## Unreleased — sound, track wear and car effects (2026-12-04)
- **Sound, all synthesised in code (no recordings):**
  - Engine: a V6 synthesised sample by sample in an AudioWorklet (`src/audio/engineSynth.ts`). It fires 3 times per revolution (500 Hz at 10,000 rpm), with per-cylinder variation, exhaust and intake resonances, more rasp under load, and pops on the overrun. It dips during the ignition cut of a gear shift and has turbo and ERS whine.
  - Tyre squeal starts past the friction peak and is higher-pitched when a wheel locks. Also: kerb rumble at the 0.5 m ridge spacing, grass and gravel noise, wind that grows with speed², a gear-shift clack and an impact thump.
  - The mix follows the camera: chase; cockpit (helmet-muffled engine, more wind); trackside (quieter and duller with distance, Doppler pitch shift, stereo pan).
  - Controls: **M** mute, **−** / **=** volume; the setting is saved. Sound starts on the first key or click (browser rule).
- **Track wear:**
  - A rubbered racing line along a minimum-curvature line (`src/sim/track/racingLine.ts`), darker in corners and braking zones.
  - Black lock-up streaks into every heavy braking zone (found from the track's curvature).
  - Patched and faded asphalt repairs.
- **Live car effects** (`src/render/effects.ts`, rules in `effectsModel.ts`):
  - Tyre marks on the road when a wheel locks, spins or slides past the limit.
  - Lock-up and wheelspin smoke.
  - Dust from grass and gravel.
  - Orange spark streaks from the floor when the suspension reaches its bump stops above 150 km/h. This happens on the fast straights at Parco Reale.
  - Particle count scales with the quality preset.
- Tests: `tests/audio.test.ts` (engine spectrum, load, gear-shift cut, worklet copy, sound rules), `tests/racing_line.test.ts`, `tests/effects.test.ts`. All 87 tests pass.

## Unreleased — keyboard steering at speed, brake bias, replay tooling (2026-12-04)
- Player telemetry (keyboard, steering assist off, ABS low; 4 Monza laps, best 88.5 s) had 17 slides over 8°. 15 began with a wheel on the grass. Key presses from centre above 200 km/h lasted a median 0.10 s (10th–90th percentile 0.06–0.32 s). The old turn-in rate was ~1.2/s (~24°/s of front-wheel angle), so a 0.10 s press gave ~2.7°. The Curva Grande turn-in was a 0.19 s press: 4.4° and 4.8 g where the corner needed ~2.2 g.
- **Keyboard steering:** turn-in is now capped so that holding the key for 0.4 s (0.5 s at 250 km/h) reaches the angle the tyres can use at that speed. This applies at every assist level, Off included; low-speed turn-in is unchanged. Matched closed-loop runs from 84 recorded states (same state, bias and assists for both shapers; `tools/shaper-match.ts`): grass departures fell from 16 to 5, 27 to 14 and 63 to 20 for three driver reaction and tap settings, spins from 7 to 1, 7 to 2 and 13 to 5. Mean peak lateral acceleration stayed at 2.5–3.0 g. In Curva Grande alone both shapers did equally well. Replaying the player's own key presses open-loop, both shapers leave the track at s ≈ 1390: the old one on the inside and the new one on the outside, because the same presses now give less lock.
- **Brake bias 57 % → 60 % front.** Robustness replays of the player's trail-braking spin (25 perturbed runs per bias, `tools/bias-robust.ts`): with ABS Low, 57 % spins in 20 of 25 runs, while 54 %, 60 % and 62 % spin in none. With ABS Medium no bias spins. The spinning wheel sequence (`tools/bias-trace.ts`): the unloaded inside rear (~1.2 kN) is past its friction peak at every bias. At 57 % it still has a large braking slip when the brake is released, just after an auto downshift to 3rd, so the outside rear saturates and the car spins. Why the bad band sits near 57 % is not yet established; it is not "the rears lock first", since at 54 % they do and the car recovers.
- **Telemetry** now records assist levels, auto-shift, brake bias, input device and the raw key bitmask on every row.
- **Replay fidelity** (`tools/simSnapshot.ts`, `tools/replay-fidelity.ts`, `tests/replay_fidelity.test.ts`): a complete snapshot plus per-tick commands reproduces a run exactly. The CSV-row restore used for player incidents stays within 5 mm and 0.01° over 2 s, even mid-ABS. Replaying from raw keys also needs the shaper's state at the boundary.
- New tests: `tests/player_monza.test.ts`, `tests/replay_fidelity.test.ts` and a keyboard turn-in check. All 68 tests pass.

## Unreleased — F1-level grip calibration after the first human drive (2026-12-04)
- Player telemetry (3 Monza laps on keyboard) showed ABS was **off**, so the fronts were locked in nearly every braking zone. The steering assist capped lock at 23 % at speed, and the car had about 60 % of F1 cornering grip and braking. Analysis tool: `tools/replay-abs.ts`.
- Tyres, aero and brakes recalibrated to F1-level figures: about 2 g at 70 km/h and 4.5 g at 250 km/h of cornering, 200→0 km/h in 59 m, and 5.3 g at the start of a stop from 325 km/h without locking. The Monza test lap drops from 115.9 s to 96.8 s. Details are in `docs/HANDLING_NOTES.md`.
- The keyboard steering assist, braking assist and test driver now take the car's grip from its own data (`src/sim/gripEstimate.ts`) instead of fixed old numbers.
- The safe-speed profile uses curvature averaged over 25 m; survey noise was making corners look 2–3× tighter.
- New in-game hint for keyboard lock-ups with ABS off.
- Tests: the braking-assist regression runs on the car the fixture lap was recorded on, and the Kestrel lap floor is now 45 s. All 62 tests pass.

## Unreleased — 740 kW power unit and 8-speed gearbox (2026-12-03)
- Engine raised from ~470 kW to ~740 kW (680 N·m peak, flat power 11,000–12,500 rpm). The gearbox goes from 6 to 8 gears, geared for ~360 km/h. Shifts are faster (40/60 ms) and clutch capacity is now 950 N·m.
- Results: 0–200 km/h 5.2 s (was 6.0), 0–300 km/h 9.8 s (was 20.1), terminal speed 351 km/h (was 305), Monza test lap 115.9 s (was 120.1). Braking and cornering are unchanged. See `docs/HANDLING_NOTES.md`.
- Traction control retuned so Medium/High still contain the player's recorded spins with the extra torque.
- Keyboard steering turn-in rate is now matched to self-centring at speed (it drifted wide in fast sweepers). The test driver gained a cross-track term.
- `tests/vehicle.test.ts` top-speed band moved from 250–340 km/h to 330–370 km/h. All 62 tests pass.

## Unreleased — lighting and post-processing (2026-12-03)
- **Sun shadows over the whole view** (Medium: 3 cascades to 220 m; High: 4 cascades to 420 m) using three.js cascaded shadow maps, with a tight first cascade for a crisp car shadow. Stands, trees, walls and the gantry now cast shadows, not just the car.
- **Outdoor reflections:** the indoor "room" environment is replaced by a sky dome (blue zenith, hazy horizon, grass below, sun disc), so the paint reflects sky and ground and catches a sun glint.
- **Sky:** the stock sky shader was 5–10× brighter than a sunlit white surface, which washed out the picture under tone mapping. It is now scaled to sit just above sunlit white, with light clouds. Fog uses the same haze colour so distant scenery fades into the horizon.
- **Post chain:** HDR half-float buffer with 4× MSAA, camera motion blur, subtle bloom on highlights only, ACES tone mapping, then a colour grade (contrast, saturation, warm highlights / cool shadows, vignette, dither against sky banding). Low uses FXAA and no blur, bloom or shadows.
- **Motion blur** is rebuilt from depth and last frame's camera, with a fixed 1/90 s shutter, so it doesn't change with frame rate. The player car stays sharp, and blur skips nearer objects, so the car doesn't smear into the background. It resets on camera switches and resets.
- GPU time on the integrated AMD Radeon 860M (browser pane, 753×1022 at 1.25× pixel ratio, Medium): about 11 ms per frame in total; bloom ≈1.6 ms, motion blur ≈1.6 ms, shadow cascades ≈1.8 ms.
- Debug: `__apex.rig` (composer and passes) and `__apex.lookFrom`.

## Unreleased — Parco Reale track dressing v0.1 (2026-12-03)
- New `src/render/track/` modules: `sweep.ts` (sweeps a cross-section along the circuit so walls, fences, stands and buildings follow curves and the physics barrier line exactly), `scenery.ts` (stands, pits, gantry, boards, trees) and `trackTextures.ts` (all canvas textures, invented brands only).
- Kerbs: raised, rounded red/white profile (5 cm) over the physics kerb width.
- Barriers: concrete wall with advert boards at the physics barrier offset, 3 m catch fence with posts, and a tyre-wall facing where a gravel trap meets the wall. Inside tight corners the offset line folds over itself; those pieces are now clipped instead of drawn as scribbles.
- Main straight: pit lane and a two-storey pit building with ten garages on the right before the line; main grandstand opposite; start gantry spanning the track and pit wall with five red-light pods (unlit for now).
- Grandstands behind every gravel trap, curved to follow the corner and kept clear of the circuit. Crowd drawn at real seat scale (0.5 m per seat).
- 150/100/50 m braking boards before the six heavy braking zones (outside of the corner). About 1,500 parkland trees (broadleaf and conifer, varied tint) kept out of the structures. Mown-stripe lawn.
- No physics change: every visual surface sits on the physics masks and offsets. 60 FPS in the dev preview; 62/62 tests pass.
- Dev hook `__apex.lookFrom(pos, target)` for inspection camera shots.

## Unreleased — fix: braking while turning (2026-12-03)
- Player report: "I cannot brake and turn at the same time." Cause: ABS Medium and High limited each tyre's *total* combined grip use, so cornering alone triggered them, and they cut brake torque to 10 % (seen in-game: three wheels at 10 % brake while turning).
- Fix: ABS now limits only the braking share of grip, √(φ² − φy²), with a guaranteed floor (0.4 High, 0.5 Medium). Lock-up protection is unchanged. At 200 km/h with steering, braking went from 1.29 g to 1.78 g on High and from 1.50 g to 1.88 g on Medium, with about 2 g of cornering kept.
- `tests/trail_brake.test.ts` (3 tests) and `tools/probe-trail-brake.ts` (per-level table). All 62 tests pass, including the earlier assist regression replays.

## Unreleased — AGP-26 car model v0.1 (2026-12-03)
- New code-authored car (`src/render/car/`, `docs/CAR_MODEL.md`) with 2022-era F1 proportions and an original navy/lime "Apex GP" livery. It replaces the interim procedural car: about 135k triangles, with body parts merged per material.
- Car source decision changed to option (a), authored in-house (`ASSET_POLICY.md`), after the downloaded Sketchfab model turned out to be a relabelled Ferrari with game-style texture names.
- Front wing refined: mainplane plus three slotted flaps (each leading edge tucked over the previous trailing edge), inboard flaps sweeping up to the nose, every element rolling up into a taller swept endplate with a footplate, and "APEX GP" endplate decals. Duplicate race numbers on the nose sides removed.
- Fixed: mirrored left-side parts (sidepods) showed the livery text backwards; `mirrorZ` now mirrors the texture's ring coordinate too.
- Rear wing refined: spoon-shaped mainplane, deepest at the centre, whose tips roll down into integrated endplates; slotted DRS flap just above and ahead of the mainplane trailing edge, ending against the endplates; streamlined DRS actuator fairing instead of the black pod; "APEX GP" endplate decals; pylon re-fitted. The wing sits 8 cm further forward, so the rear overhang is unchanged.
- Sidepods refined: letterbox inlet with a lip and a recessed dark duct, deeper undercut beneath it, high wide top that meets the chassis shoulder, a downwash ramp with six cooling louvres, and a tighter coke-bottle taper ahead of the rear tyres.
- Car is about 132k triangles.
- In-game label now reads "AGP-26 CAR MODEL v0.1 · work in progress". Dev-only `showroom.html` for inspecting the car.

## Unreleased — 2022-era F1 car proportions (2026-12-03)
- Sketchfab "Formula 1 2022 Car" was chosen for M2, then rejected on inspection: the file is a Ferrari model with game-style texture names. The M2 car source is open again. See `docs/ASSET_POLICY.md`.
- `agp26.json` now uses 2022-era F1 dimensions so the sim matches that model: wheelbase 3.10 → 3.60 m, tyre radius 0.330/0.340 → 0.360 m (18-inch wheels), body 5.10 × 1.90 → 5.60 × 2.00 m. Scaled with them: final drive 3.25 → 3.44 (same road speed per rpm), brake torque 9000 → 9700 N·m (same braking force), wheel inertia 1.0/1.3 → 1.2/1.45, yaw/pitch inertia 1000/900 → 1300/1200 kg·m². Power, mass, grip and aero are unchanged.
- All 59 tests pass unchanged. Monza scenario run: 0–100 km/h 2.58 s, vmax 300 km/h, test-driver flying lap 120.1 s, no wall hits.

## Unreleased — real circuit: Monza layout (2026-12-03)
- The game's default track is now the real **Monza** layout, shipped as "Parco Reale Grand Prix Circuit". Geometry comes from TUMFTM racetrack-database (LGPL-3.0), 5.78 km (real circuit: 5.793 km), flat, 12 m wide, with gravel placed on the outside of corners from curvature. Credited in `ASSET_CREDITS.md`.
- Asset policy: real layouts are allowed under original names; no circuit branding (owner decision).
- `tools/import_tumftm_track.mjs` converts any TUMFTM track CSV, ready for more circuits.
- `src/sim/factory.ts` has a track registry (`loadTrack`, `createDefaultSimulation(..., trackId)`). Automated tests stay on Kestrel Park via `createTestSimulation`/`testTrack`; `tests/monza.test.ts` checks length and that the test driver laps Monza cleanly (flying lap about 120 s).

## Unreleased — driving assists (2026-12-03)
- Assist levels Off/Low/Medium/High for braking assist, ABS, traction control and steering assist; Auto/Manual gearbox; Easy / Medium / Pro presets; in-game menu (O); settings saved in the browser; HUD shows levels and highlights an active assist. See `docs/ASSISTS.md`.
- New **braking assist**: automatic braking for corners from a safe-speed profile (driver aid, never steers).
- Traction control now limits driven-tyre combined grip use (not just wheelspin), has a stability term on High, and trims positive torque only (it no longer causes engine braking).
- ABS Medium/High also limit combined grip use while braking.
- Removed the keyboard 30 % trail-brake cap (it prevented slowing on corner entry); ABS levels do this job.
- Fixed by evidence: the player's three full-throttle spins and the 242 km/h T1 entry from the 2026-11-30 lap are regression tests (`tests/assists.test.ts`, fixture in `tests/fixtures/`).
- Tools: `tools/replay-telemetry.ts` replays exported telemetry against the current build.
- Default is now the Easy preset.

## 2.0.0-m1 — 2026-11-23

Rebuild of the engineering foundation. The legacy prototype is frozen in `legacy/`.

### M0
- Audit of the legacy prototype (`docs/REBUILD_AUDIT.md`): architecture, physics, graphics, performance, reuse/redesign, migration plan, risks.
- TypeScript 6 + Vite 8 + three.js 0.187 project. Vitest, ESLint (flat config, typescript-eslint), Playwright (system Edge).
- Architecture boundary enforced: `src/sim/**` may not import three.js or presentation code, or use DOM globals or `Math.random` (lint); the sim also compiles under a DOM-free tsconfig.
- `npm run check` runs typecheck, lint, tests and production build.
- Asset policy and credits.

### M1
- **Simulation core (headless, deterministic, 500 Hz fixed step):**
  - four-wheel vehicle: sprung heave/pitch/roll, per-wheel spring/damper/bump stop, anti-roll bars, geometric + elastic load transfer;
  - transient-slip brush tyres with combined-slip ellipse and load sensitivity; Ackermann steering;
  - torque-curve engine, auto clutch, 6-speed gearbox with shift times, LSD, brakes with bias;
  - aero drag/downforce with balance; surface-dependent grip, rolling resistance and roughness; barrier impulses.
- **Driver aids** (ABS, TC, auto gearbox) that modulate torque/inputs only.
- **Track:** data-driven `TrackDefinition` JSON, closed centripetal Catmull-Rom centreline, uniform-grid spatial index with continuity hints, surface classification (asphalt / kerb / grass / gravel). Original 2.85 km Kestrel Park test circuit.
- **Timing:** start/finish + 2 sector gates, sub-step crossing interpolation, reverse/rocking/cut protection, invalid laps, best-lap live delta.
- **Telemetry:** 72-channel ring buffer at 100 Hz, CSV export, live overlay (friction ellipses, g-g, strip charts).
- **Presentation:**
  - three.js scene with sky, neutral IBL and a car-following shadow;
  - interim procedural car at true dimensions (sprung body pitch/roll, steered and spinning wheels), labelled interim;
  - track built from the physics data;
  - chase / cockpit / trackside cameras; Low / Medium / High presets.
- **Input:** keyboard shaping (ramps, speed-dependent steering rate and self-centring, steering assist, trail-brake limiter), gamepad with deadzone/curve, pause on focus loss.
- **Tests:** 48 unit/scenario tests, including scripted-driver and digital-key-driver laps; Playwright smoke test with real key presses.
- **Tools:** `npm run scenarios` (repeatable manoeuvres → telemetry CSV + summary), `tools/check-track.ts`, `tools/keyboard-sweep.ts`.
- `launch.py` / `Play Apex GP.cmd` now serve the production build (`dist/`).

### Fixed during M1 (found by tests)
- Timing: reversing back over the start line and then crossing forward could complete a lap (rewind logic).
- Chase camera diverged to NaN on long frames (explicit spring) → replaced by an unconditionally stable critically-damped smoother.
- Glossy materials blown out by a PMREM of the HDR sky → neutral RoomEnvironment IBL.
