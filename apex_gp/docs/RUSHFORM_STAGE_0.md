# RUSHFORM — Stage 0, 9 December 2026

Netlify builds apex_gp (2.0.3). Development target apex_gp/v3 (3.0.0-preview.1) has separate sources. Both production builds pass. Parent unit suite passes 132/132. V3 typecheck passes. Parent tests alone cannot certify v3.

## Normal physics reference

The existing tools/run-scenarios.ts was executed against v3/src at 500 Hz. Traction-controlled 0–100 km/h took 2.27 s and 0–200 took 4.45 s. From 108 km/h braking distances in metres were asphalt 24.2, kerb 26.5, grass 41.5, gravel 48.7 and wet asphalt 33.4. Default-track assisted laps took 99.266, 96.374 and 96.374 s, with zero wall hits. Repeat with identical car, track, commands, timestep and assists after each stage.

## Incremental design

1. Change player-facing launcher and HUD branding independently of stored preferences, URLs and network identifiers.
2. Add a franchise selection alongside existing practice and race selection. Resolve content in sim/factory.ts. Keep Normal the default for old links. Load Alpine assets only on selection.
3. The factory already validates and copies content/cars/agp26.json and accepts vehicle parameters. Register the existing profile and pair each new profile with a Three.js car renderer. Both use sim/world.ts and the vehicle and tyre solvers.
4. Extend sim/track/surface.ts GroundQuery samples with directional friction and reference temperature. Feed each wheel sample into combined slip while retaining suspension height and rolling drag. Measure braking, steady cornering, coastdown and split-surface yaw at controlled temperatures before accepting snow and ice coefficients.
5. Build one original Alpine vehicle and one compact closed snow course. Use existing rendering, cameras and input. Benchmark frame times, draw calls and physics step cost against Normal on the same hardware.
6. TrackDefinition currently couples a closed spline to kerbs, gravel zones, barriers, sector gates and a grid offset. Preserve its loader for the four race tracks and Kestrel test circuit. Add explicit finish and reset semantics before open routes. Check AI lookahead, timing and geometry for end-to-start wrapping.
7. Stage acceptance requires a production build, applicable unit and browser checks, Normal scenario comparison and a recorded result. Keep additional environment families deferred.

## Outstanding

Project .git is read-only in this session and has no commits. Baseline commit pending. Browser verification and frame-time baseline pending. No gameplay source changes.

## Stage 1 — v3 presentation

Applied the RUSHFORM wordmark to the launcher, HUD, browser title, startup errors, phone controller, team display name and circuit signage. Added an R favicon. Retained the existing team ID, car model and control bindings. V3 typecheck and production build passed. The parent suite passed 132 tests. The v3 scenario repeated the Stage 0 acceleration, braking and lap results. Headless Edge exited during startup before loading the page, leaving the graphical smoke test pending.
