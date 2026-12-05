# Apex GP 2.0 — Rebuild Audit

**Date:** 2026-11-23
**Scope:** the complete legacy prototype (`legacy/`, formerly the project root, v0.1.0 + unreleased lap-timing fixes) against `TECHNICAL_ARCHITECTURE.md`, `DELIVERY_ROADMAP.md` and the project brief.
**Method:** every file read line by line; the prototype was served over HTTP and run in a built-in Chromium browser pane; the legacy vehicle model was driven headlessly from the page with scripted inputs at 120 Hz to obtain the numbers below.

> Honesty note: the browser pane is a real browser but not a representative player machine. Frame times below come from that pane (1024×768, DPR 1, AMD Radeon 860M iGPU through ANGLE/D3D11). They are a baseline, not a performance claim.

---

## 0. Inventory

| File | Lines | Role |
|---|---|---|
| `index.html` | 98 | HUD markup, inline CSS, import map pulling Three.js 0.160 from jsDelivr at runtime |
| `src/main.js` | 110 | Renderer, lights, input, game loop, camera, lap timing, gear "estimate" — everything orchestrated in one file |
| `src/physics.js` | 112 | Single-state "speed + lateral velocity + yaw rate" model and wall push-out |
| `src/track.js` | 158 | Hard-coded 12-point Catmull-Rom loop, road mesh, ~1,300 kerb/line meshes, barriers, scenery, signage, nearest-point query |
| `src/car.js` | 39 | Car built from boxes, a 4-sided cone, a sphere and a torus |
| `src/ui.js` | 17 | DOM HUD writes and time formatting |
| `launch.py` / `Play Apex GP.cmd` | — | Python static server + browser launcher (works, keep the idea) |
| `docs/*` | — | Product spec, technical plan, manual acceptance tests, changelog |

There is no build, no type checking, no lint, no automated test, no version control, no lockfile and no asset pipeline. Three.js is resolved from a CDN on every load, so the game does not run offline.

## 1. Observed runtime behaviour

* Loads without console errors. Car spawns under the start gantry in chase view; HUD renders.
* Legacy model measured from rest, dry asphalt, 120 Hz, flat ground:

| Scenario | Result | Comment |
|---|---|---|
| 0–100 km/h | 3.62 s | Plausible number, but produced by a hand-tuned acceleration constant, not torque/gearing/traction |
| Full throttle for 60 s | **188 km/h** | Config claims `maxSpeed: 94 m/s` (338 km/h). The car never gets near it because `speedFactor` and `drag` are unrelated fudge terms. 0–200 km/h never happens. |
| Braking 100→0 km/h | 23.9 m | Fixed deceleration constant; no lock-up, no tyre, no load |
| Braking 200→0 km/h | 82 m | Same |
| Full lock, 30 % throttle, 4 s at 15/25/40/60 m/s | 0.96 / 1.43 / 1.52 / 1.66 g; speed falls 60→40 m/s | Steering scrubs a third of the speed in 4 s; cornering g is low for a downforce car and grows only weakly with speed |
| Left vs right | Symmetric to 3 decimals | Good — one property worth keeping as a test |
| No input, 100 s | Stays exactly at origin | Good, but enforced by a hard snap (`speed=0`, damping hacks), not by physics |
| Timestep 1/30 vs 1/240 s | 0–100 differs by 0.008 s | Integration is reasonably step-insensitive for straight-line only |
| Frame time | median 33 ms, p95 50 ms (≈30 FPS) | ~1,500 draw calls with ~1,300 unique `BoxGeometry` instances; see §3 |

## 2. Architectural weaknesses

1. **No module boundary between simulation and presentation.** `main.js` mixes renderer setup, input, physics stepping, camera, lap logic and HUD. `track.js` builds meshes *and* answers physics queries, and imports Three.js, so the track query cannot run headless. `ui.js` reaches into the DOM by id from game logic.
2. **Physics state lives in Three.js conventions.** Yaw about +Y, forward = −Z, `Vector3` everywhere. The brief requires an explicit physics frame (+X fwd, +Y left, +Z up) converted only at the presentation boundary.
3. **Variable timestep.** `dt = min(frameDelta, 0.04)` is split into substeps of ≤1/120 s, so the number and length of steps depends on frame rate. Results are not reproducible across machines, there is no render interpolation, and input is sampled per frame rather than per simulation step. Replays and deterministic tests are impossible.
4. **Mutable ad-hoc state.** Physics state is a plain object mutated by the step function, by `resolveWall`, and by `main.js` (off-road drag `state.speed *= 0.994…` applied per *frame*, outside the integrator).
5. **Gameplay logic in the render loop.** Lap timing, reset and camera mode are module-level `let`s in `main.js`; no game-state machine, no pause, no focus-loss handling beyond clearing keys.
6. **No data model.** Car parameters are a JS object literal; the track is 12 hard-coded points; nothing is versioned or validated; no setups.
7. **Runtime CDN dependency and no build.** No bundling, no tree-shaking, no lockfile — the exact code that runs is not pinned beyond the CDN URL.
8. **No tests, typecheck, lint, CI or VCS.** Acceptance tests are manual prose.
9. **Gear display is fiction.** `floor(speed/11)+1` — there is no gearbox.
10. **Nearest-point query is O(N) per call and called 2×substeps+1 times per frame** with no spatial index and no wraparound/parallel-section protection beyond brute force.

## 3. Physics limitations

The legacy model is an assisted one-body kinematic/bicycle hybrid. Specifically:

* **No wheels.** No wheel speeds, so no slip ratio, no wheelspin, no lock-up, no differential, no brake torque, no rolling radius.
* **No tyre model.** Lateral force is `capacity × tanh(stiffness × slipAngle)` per *axle*; longitudinal force is an acceleration constant clipped by an "available grip" heuristic; combined slip is `sqrt(1 − use²)` on hand-picked fractions (0.87, 0.77, 0.82−0.65×demand…).
* **No powertrain.** Acceleration = `maxPowerAccel × speedFactor`; no torque curve, RPM, gears, shift time, final drive or engine braking.
* **No suspension or real load transfer.** One filtered "longitudinal accel" term shifts a rear-load fraction; there is no lateral load transfer, no roll/pitch, no springs, dampers, anti-roll bars or ride height.
* **Aero is a fudge.** "Downforce" is `min(14, 0.0026 v²)` added to *g*; drag is `0.002 v²` per unit mass with no CdA, no air density, no aero balance. Cornering grip does not scale credibly with speed (measured 1.5→1.66 g from 40→60 m/s).
* **Mode switching at 5 m/s.** Below 5 m/s the model blends to a kinematic bicycle; above, a dynamic one. That discontinuity is a known source of odd low-speed feel.
* **Steering assist hidden in physics.** The steer limit `atan(wheelbase×grip/(v²+1))` is a driver aid baked into the vehicle model; physics and assist cannot be separated or switched off.
* **Surface model is binary** (`onRoad` boolean) and evaluated for the car's centre point only, not per wheel; off-road drag applied per frame in `main.js`.
* **Walls** are a positional push-out using an oriented footprint estimate plus velocity cancellation; no impulse, no angular response at the contact point.
* **Units are muddled.** Many "forces" are accelerations per unit mass; `mass: 790` is never used.
* **Flat world only.** Y is hard-coded to 0.12.

None of this is reusable as the target model. The brief is explicit that toy speed/yaw equations are not acceptable as the final model.

## 4. Graphics and asset limitations

* **Car:** 13 boxes, a 4-sided cone nose, a squashed sphere "cockpit", a half torus "halo", 8 cylinders for wheels/rims. Proportions are wrong (4.0 m front wing on a 1.05 m nose; 1.16 m-diameter wheels — about 60 % too large for a modern single-seater). No suspension arms, no floor, no rear wing endplates worth the name, no tyre sidewall detail, no interior. **Placeholder geometry; must not be the final car.**
* **Materials:** flat-colour `MeshStandardMaterial`s, no textures, no normal/roughness maps, no environment map — so metalness has nothing to reflect and the paint looks like plastic.
* **Lighting:** hemisphere + one directional with a single 2048² shadow map stretched over 340 m × 340 m ⇒ ~17 cm texels; blurry, aliased car shadows. No IBL, no sky model.
* **Track surface:** one untextured grey ribbon at constant width, no camber, no elevation, no UVs used, no asphalt detail, no runoff/gravel/tarmac distinction, no pit lane.
* **Kerbs/lines:** 840 kerb boxes + 420 line boxes, each its own `Mesh` *and* its own new `BoxGeometry` — the main reason for ~1,500 draw calls. Kerbs run around the entire lap rather than at corners.
* **Scenery:** cone trees, box grandstand, canvas-texture signboards; fog hides the horizon. No LODs, no instancing except barriers, no culling strategy, no quality presets.
* **Text/branding:** generic ("Grand Valley"). No licensing problems found — no team logos, real liveries or ripped assets. Fonts come from Google Fonts at runtime.
* **Performance:** ~30 FPS median on an RDNA3 iGPU at 1024×768 for a nearly empty scene. Draw-call count, per-mesh geometries and a full-scene shadow map dominate.

## 5. What to reuse

| Item | How |
|---|---|
| Product intent, controls list, legal guardrails (no logos/likenesses/ripped assets) | Carried into README and ASSET_CREDITS policy |
| One-click launcher idea (`Play Apex GP.cmd` → `launch.py`) | Kept; `launch.py` now serves the production build in `dist/` so players do not need Node |
| Lap-validation idea (lap only counts after ≈full circuit; reset restarts lap timer) | Re-implemented as gate/sector sequencing in the headless timing module, with unit tests |
| Manual acceptance checks (reverse over line, parked on line, reset timing) | Converted into automated timing tests |
| Symmetry and "stationary stays still" checks | Converted into physics tests (now without snap hacks) |
| HUD visual language (condensed type, lime accent, dark glass panels) | Re-implemented in the new HUD; fonts self-hosted later (M7) |
| Chase-camera framing values (distance grows with speed) | Starting point for the new spring camera |
| Legacy code itself | Frozen under `legacy/` as a reference; not imported by the new build |

## 6. What to redesign (replace)

* **Everything in `physics.js`** → four-wheel vehicle simulation (chassis, suspension, transient-slip brush tyres, steering geometry, powertrain, brakes, aero, surfaces) in `src/sim/`.
* **`main.js` loop** → fixed-step `SimulationLoop` (500 Hz) with accumulator, per-step input sampling and render interpolation.
* **`track.js`** → split into headless `TrackModel` (data-driven JSON definition, spline, sampled centreline, spatial grid, surface query, gates) and a presentation `TrackView`.
* **`car.js`** → `CarView` that consumes snapshots (wheel spin, steer, suspension travel, pitch/roll) and loads a GLB when available. M1 ships a clearly labelled *interim* procedural model with corrected proportions; the final car is an authored/licensed GLB in M2.
* **`ui.js`** → HUD + telemetry overlay reading snapshots only.
* **Lap timing** → headless `Timing` module with start/finish + sector gates crossed by segment intersection.
* **Build** → TypeScript + Vite + Vitest + ESLint + Playwright, npm lockfile, Three.js bundled (no CDN).

## 7. Target architecture (as implemented from M0)

```
apex_gp/
├── src/
│   ├── sim/                 # NO three.js, NO DOM — enforced by ESLint + a DOM-free tsconfig
│   │   ├── math/            # Vec2, spline, interpolation tables, seeded RNG
│   │   ├── vehicle/         # params, tyre (brush), suspension, powertrain, aero, Vehicle
│   │   ├── track/           # TrackModel, spatial grid, surface table
│   │   ├── timing/          # gates, sectors, laps
│   │   ├── telemetry/       # fixed-channel ring buffer + CSV export
│   │   ├── loop.ts          # fixed-step accumulator + interpolation alpha
│   │   └── world.ts         # Simulation = vehicle + track + timing + telemetry
│   ├── content/             # versioned JSON: cars, tracks (validated at load)
│   ├── render/              # three.js only: coordinate conversion, scene, car/track views, cameras
│   ├── ui/                  # DOM HUD, telemetry overlay
│   ├── input/               # keyboard/gamepad → typed DriverCommand
│   └── main.ts              # wiring
├── tests/                   # Vitest unit + scenario tests; Playwright smoke
├── tools/                   # headless scenario runner → telemetry CSV
└── docs/
```

**Coordinates.** Physics world: +X east, +Y north, +Z up. Body: +X forward, +Y left, +Z up; yaw counter-clockwise from +X. Render conversion happens in exactly one function (`render/coords.ts`): three(x, y, z) = (X, Z, −Y).

## 8. Migration plan

| Step | Milestone | Deliverable | Exit criteria |
|---|---|---|---|
| 1 | M0 | Freeze legacy under `legacy/`; npm + TS + Vite + Vitest + ESLint + Playwright; boundary lint rules; CI script `npm run check` | `typecheck`, `lint`, `test`, `build` all green |
| 2 | M0 | `ASSET_CREDITS.md` + asset policy; baseline performance (this document); CHANGELOG/README | Docs present |
| 3 | M1 | Math, track model + spatial index, timing — headless, tested | Unit tests incl. wraparound and reverse-over-line |
| 4 | M1 | Four-wheel vehicle v1: chassis 3-DOF planar + sprung heave/pitch/roll, per-wheel spring-damper + bump stops + ARBs, transient-slip brush tyres with combined-slip ellipse and load sensitivity, Ackermann steering, torque curve/gears/shift delay/auto-clutch/LSD, brake torque + bias, drag/downforce with balance, per-wheel surface grip | Physics test suite in the brief passes |
| 5 | M1 | Fixed-step loop + interpolation; keyboard/gamepad commands; chase + cockpit camera; HUD; telemetry overlay + CSV; interim car view; test circuit view | Repeatable playable laps in a browser; Playwright smoke passes |
| 6 | M1 | Handling review: acceleration, braking, turn-in, mid-corner, exit; tuning log | Tuning log in `docs/HANDLING_NOTES.md` |
| 7 | M2 | **Car asset decision** (see risks), GLB pipeline, PBR, IBL, cascaded/tight shadows, authored track surface/kerbs/runoff, instancing, LOD, presets, perf profile | Asset provenance + measured profile |
| 8+ | M3–M7 | As roadmap | As roadmap |

## 9. Risks and open decisions

1. **Final car model (blocking for M2).** A high-quality GLB cannot be produced credibly by procedural code. Options: (a) author an original car in Blender (artist time), (b) license a CC0/CC-BY open-wheel model with verifiable provenance, (c) commission one. Needs the owner's decision before M2. M1 uses a labelled interim model.
2. **Calibration data.** No measured vehicle data exists. Parameters are plausible order-of-magnitude values for a ~800 kg, ~470 kW, downforce single-seater; they are documented as uncalibrated. The model is "physically structured", not "validated".
3. **Keyboard vs. simulation.** Digital steering on a car with ~1.5–3 g of grip is hard to drive. Input shaping (rate limits, speed-dependent steering scale, optional slip-angle limiter) lives in the input layer and can be disabled; it never alters vehicle physics.
4. **Low-speed tyre singularities.** Mitigated with relaxation-length (transient) slip and low-speed damping; must stay covered by tests (stationary, creeping, parking).
5. **Performance budget.** 500 Hz physics for one car costs well under 1 ms/frame in JS; AI cars in M4 multiply that. Keep hot loops allocation-free; profile before M4.
6. **Browser variance.** WebGL2 baseline; no WebGPU until a tested fallback exists.
7. **Environment.** Node.js was not installed on the dev machine; installed Node 26 LTS via winget for this rebuild.

## 10. Progress against this plan
Steps 1–5 (M0 and the M1 engineering work) are implemented. Step 6 (human handling review) is open. Live status and evidence: `docs/MILESTONES.md`; measured handling baseline: `docs/HANDLING_NOTES.md`.
