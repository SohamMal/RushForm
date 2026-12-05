# Milestone Status

Legend: ✅ met with evidence · ◐ partially met · ✗ not met · — not started

## M0: audit, TypeScript/Vite, lint/test/build, asset policy, baseline performance — ✅

| Criterion | Status | Evidence |
|---|---|---|
| Audit of the old project | ✅ | `docs/REBUILD_AUDIT.md` (legacy run in a real browser, physics measured headlessly) |
| TypeScript + Vite skeleton | ✅ | `package.json`, `vite.config.ts`, `tsconfig*.json` |
| Lint / test / build | ✅ | `npm run check` = typecheck (full + DOM-free sim) + ESLint + Vitest + production build, all green |
| Sim/render boundary enforced | ✅ | ESLint `no-restricted-imports`/globals on `src/sim/**`; `tsconfig.sim.json` compiles the sim with no DOM lib |
| Asset policy | ✅ | `docs/ASSET_POLICY.md`, `ASSET_CREDITS.md` |
| Baseline performance | ✅ | Legacy: median 33 ms / p95 50 ms frames on AMD Radeon 860M (browser pane, 1024×768). New build: see M1 |
| Migration plan | ✅ | `docs/REBUILD_AUDIT.md` §8 |

## M1: credible driving vertical slice: ✅ (closed by the owner 2026-12-05, handling accepted with known gaps)

| Criterion | Status | Evidence |
|---|---|---|
| One car | ✅ | AGP-26 parameters, `src/content/cars/agp26.json` (validated at load) |
| One test circuit | ✅ | Kestrel Park, 2,849 m, data-driven JSON, spatial-grid queries, kerbs/gravel/grass, barriers |
| Four-wheel physics v1 | ✅ | Per-wheel suspension/loads, transient brush tyres with combined slip, Ackermann, engine/clutch/gearbox/LSD, brakes + bias, aero, surfaces. `docs/VEHICLE_MODEL.md` |
| Physics test suite from the architecture doc | ✅ | 48 Vitest tests: stationary, acceleration/terminal speed, monotonic braking, symmetry, envelope, downforce, surfaces, long-run bounds, replay determinism, timestep sensitivity, corner-exit traction |
| Controls | ✅ | Keyboard (shaped) + gamepad (standard mapping); real key presses verified in headless Edge (Playwright) |
| Chase camera | ✅ | Plus cockpit and trackside cameras |
| Lap timing | ✅ | Gate/sector timing with sub-step interpolation, anti-reverse/rocking/cut rules, invalid laps, live delta (tested) |
| Telemetry | ✅ | 72 channels at 100 Hz (speed, rpm, gear, inputs, yaw rate, sideslip, per-wheel Fz/Fx/Fy/slip/usage/surface, aero, lap delta); live overlay (T); CSV export (X); headless scenario runner |
| Repeatable playable laps | ✅ | Scripted driver laps identical to the millisecond; digital-key bot laps cleanly; browser build drives with real key presses |
| Car feels coherent (accel, braking, turn-in, mid-corner, exit) | ✅ accepted with known gaps | Four human drives (keyboard, 2026-11-30 to 2026-12-05) drove the assist, brake-bias, tyre-stiffness and steering-assist changes (`docs/HANDLING_NOTES.md`). After drive 3 the owner said handling had "improved a lot" but was not yet like the F1 game. The steering-assist fix after drive 4 has not been driven. Owner closed M1 on 2026-12-05 and accepted the handling as it is. Known gaps carried forward: running wide at full throttle out of Lesmo 1; the braking assist braking through turn-in; steering-assist margins not re-driven |
| Track dressing (Parco Reale) | ✅ v0.1 (carried into M2) | v0.1 2026-12-03: kerb profiles, advert wall, catch fence, tyre walls, stands, pits, gantry, braking boards, trees (`src/render/track/`). Lighting and post-processing done the same day (cascaded shadows, outdoor reflections, motion blur, bloom, grade) |
| Final car model | ✅ | AGP-26 v0.1 authored in code (`src/render/car/`, `docs/CAR_MODEL.md`), 2022-era F1 proportions, original livery; front wing, rear wing and sidepods refined. Accepted by the owner 2026-12-03. Known gaps listed in `CAR_MODEL.md` |

### Browser verification (what was actually run)
* Desktop browser pane (Chromium), dev server: boots with no console errors. Chase, cockpit and telemetry overlay checked visually by screenshot. The pane was hidden, so rAF was throttled there and **no frame-rate claim is made from it**.
* Playwright + system Microsoft Edge, headless, production build, 1280×720 Medium on an NVIDIA RTX 5050 Laptop GPU (D3D11): frame p50 16.7 ms / p95 16.8 ms (vsync-capped 60 FPS), 139 draw calls, ~159k triangles. Single short run, headless; not a representative-laptop claim.
* Track dressing v0.1 (2026-12-03), browser pane **visible**, dev server, Medium: 60 FPS (rAF-capped), ~200 draw calls. The figure is from a dev build in the pane, not a headless benchmark.
* Simulation cost: ~30 µs per 500 Hz step, i.e. ~0.25 ms per 60 FPS frame (measured in the browser).

## M2: high-quality car and circuit visuals: ◐ (started 2026-12-05)

Gate (DELIVERY_ROADMAP.md): asset provenance and a performance profile. Scope (TECHNICAL_ARCHITECTURE.md): car, circuit environment, materials, lighting, shadows, LODs and presets. Aim: stable 60 FPS at 1080p on Medium on a mid-range laptop, reported only from measurement.

| # | Criterion | Status | Notes / plan |
|---|---|---|---|
| 1 | Performance profile | ✅ harness / ◐ target | `e2e/perf.spec.ts` (`PERF=1`, `GPU=high`) and the one-variable/alternating sweep `e2e/perf-sweep.spec.ts` (`PERF_SWEEP=1`, `SWEEP=aa|dynres`). After the speed pass, FXAA on Medium and dynamic resolution, the 860M holds 63–64 FPS median on Medium in a 20-car race (clean A/B). Low runs at ~100, and the RTX 5050 Medium at ~109. Open: p95 frames ~33 ms (occasional stutter). Runs in `docs/perf/` |
| 2 | Car model | ✅ | AGP-26 v0.1, code-authored (ASSET_POLICY option (a)), accepted 2026-12-03 |
| 3 | Car LODs for opponents | ✅ | LOD1 (~15 %, from 22 m) and LOD2 (~3 %, wheels merged into the body, from 70 m), simplified at load with meshoptimizer. Each opponent also has one shadow-only proxy mesh. Matched run: LODs cut calls and triangles, but FPS only rose once the CPU work was cut too (speed pass) |
| 4 | Circuit surface materials | ✗ | Asphalt, grass, gravel and kerb textures are still marked **interim placeholder** in ASSET_CREDITS. Replace them with original detailed PBR (albedo, roughness, normal) |
| 5 | Circuit environment | ✅ v0.1 | Track dressing done in M1; revisit after #1 and #4 |
| 6 | Lighting, shadows, post | ✅ v1 | CSM, sky environment, bloom, motion blur, grade (2026-12-03) |
| 7 | Presets and resolution scaling | ✅ | Low/Medium/High; automatic first-launch preset; Medium uses FXAA; dynamic resolution on all presets (down to 70 %, `?dynres=0` off); developer overrides via `?spec=` |
| 8 | Production compression | ✗ | KTX2 / Meshopt or Draco, decided after #1. Most assets are generated in code, so this may come out as "not needed" |
| 9 | Asset provenance | ◐ | ASSET_CREDITS is complete for current assets; the interim rows go when #4 lands |

Order: 1 → 3 → 4 → 7 → 8 → 9, then a profile re-run to close the gate.

## M3 / M4: race systems and AI: ◐ (first version 2026-12-05, brought forward at the owner's request ahead of M2)

| Criterion | Status | Evidence |
|---|---|---|
| AI uses the same physics as the player | ✅ | Each AI car is a `Simulation` with the player's params, driven only by `DriverCommand`s (`tests/ai.test.ts`) |
| Racing line, planner, controller, racecraft, recovery | ✅ v0.1 | `docs/AI.md`; clean solo laps at every pace 0.72–1.03 |
| AI completes races, safe passes | ◐ | 10-car races finish with full classification and no barrier hits; 1–4 contacts > 3 m/s per 2-lap race, mostly lap-1 first chicane |
| Qualifying, grid, start, race, results, points | ✅ v0.1 | Grand Prix mode; AI qualifying times come from measured lap pace, not simulated sessions |
| Practice | ✅ | Free drive (existing) |
| Penalties, flags, pit lane, persistence of results | ✗ | Not started |
| Human race session | ✗ | Not yet played by the owner |

## M2, M5–M7: not started
