# Apex GP 2.0 — Technical Architecture

**Target:** high-quality browser-based 3D open-wheel racing simulator.  
**Driving:** serious simulation with documented, testable approximations.  
**Scope:** full single-player game, delivered through playable milestones.

## Engineering principles
1. Physics before feature count. One car must feel coherent before a full grid is added.
2. Simulation is independent of Three.js, DOM, audio and UI.
3. Fixed-step, deterministic simulation with render interpolation.
4. No claim of professional realism without calibration data and repeatable tests.
5. Full-game architecture, incremental playable delivery.
6. Desktop browser first, with keyboard/gamepad support and quality scaling.

## Recommended stack
| Layer | Choice | Reason |
|---|---|---|
| Language | TypeScript | Maintainable large codebase |
| Build | Vite | Fast development and production bundling |
| Rendering | Three.js | Mature browser 3D ecosystem |
| Vehicle physics | Custom fixed-step simulation | Tire and chassis behaviour need domain-specific control |
| World collision | Raycasts initially; optional Rapier | Keep tire physics under explicit control |
| Assets | Blender + glTF/GLB | Authored car, track and environment |
| Tests | Vitest + Playwright | Unit, deterministic integration and browser smoke tests |

## System architecture
```text
Application
├── Game State Machine: Menu / Garage / Practice / Qualifying / Race / Results / Championship
├── Simulation (fixed timestep, no rendering dependencies)
│   ├── Vehicle: chassis, suspension, tires, steering, powertrain, brakes, aero
│   ├── Track surface query
│   ├── Weather
│   ├── AI driver
│   ├── Race control
│   └── Timing / telemetry / replay
├── Presentation
│   ├── Three.js renderer and scene
│   ├── Car and track visual models
│   ├── Cameras, effects and audio
│   └── HUD and menus
├── Content: vehicle definitions, track definitions, setups, championships
└── Persistence: settings, best laps, championship progress
```

**Dependency rule:** Simulation modules must not import Three.js or browser UI APIs. Presentation consumes simulation snapshots. Inputs enter through typed commands.

## Vehicle physics

### Model progression
- Level 0: longitudinal acceleration, braking, drag and gears.
- Level 1: planar bicycle model for early steering/yaw work.
- Level 2: four-wheel model with individual tire forces, suspension and load transfer.
- Level 3: aero balance, differential, brake bias, tire temperature/wear and setup sensitivity.

The intended final baseline is four-wheel. The bicycle model is an intermediate tool, not the final product.

### Four-wheel simulation loop
At each fixed step:
1. Read controls.
2. Update engine torque, RPM and gearbox.
3. Calculate suspension compression and wheel normal loads.
4. Calculate per-wheel longitudinal slip ratio and lateral slip angle.
5. Evaluate tire forces with combined-slip limits.
6. Apply forces at wheel contact patches.
7. Add aero drag/downforce.
8. Integrate chassis linear and angular state.
9. Update wheel speed, brakes, tire temperature and wear.
10. Publish telemetry.

Use one explicit physics coordinate convention, e.g. body axes +X forward, +Y left, +Z up. Convert to Three.js Y-up only at the presentation boundary.

### Tires
Start with a documented brush/Fiala-style approximation. A simplified Pacejka Magic Formula may follow only with responsibly sourced/calibrated parameters.

Per tire: vertical load Fz, slip ratio kappa, slip angle alpha, longitudinal force Fx, lateral force Fy, surface grip, temperature and wear.

Combined slip must constrain resultant force. A friction ellipse is an acceptable first implementation:
`(Fx / (muX * Fz))^2 + (Fy / (muY * Fz))^2 <= 1`

Do not allow a tire to produce full braking and full cornering force simultaneously.

### Suspension and load transfer
Use spring-damper suspension at each wheel with rest length, travel, spring rate, damping and bump stop. Approximate dynamic load transfer and anti-roll contribution. Document simplifications; do not pretend to model chassis flex.

### Powertrain and brakes
Implement engine torque curve data, RPM, rev limiter, gear ratios, final drive, shift delay, differential approximation, brake torque and brake bias. A hard-coded speed-to-gear mapping is not acceptable as the final gearbox.

### Aerodynamics
First approximation:
- Drag = 0.5 × air density × CdA × speed²
- Downforce = 0.5 × air density × ClA × speed²
- Configurable front/rear aero balance.
Ground-effect sophistication is deferred until supported by credible data.

### Required telemetry
Speed, RPM, gear, throttle, brake, steering, yaw rate, sideslip, each wheel's Fz/Fx/Fy, slip ratio, slip angle, tire temperature/wear, aero load and lap delta.

### Physics tests
- Stationary car remains still with no input.
- Throttle accelerates; drag limits terminal speed.
- Braking distance behaves monotonically under controlled scenarios.
- Left/right steering is symmetric.
- Combined-slip forces stay inside the configured tire envelope.
- More downforce increases high-speed cornering capability.
- Off-track grip changes stopping/cornering behaviour.
- Long runs produce no NaN, infinity or unbounded energy.
- Replaying identical inputs yields identical state within tolerance.

Do not claim “realistic physics” until tests pass and handling is compared against documented reference behaviour.

## Track and surface system
Final tracks are data-driven, not arbitrary procedural road strips. Track definitions include centerline spline/elevation, boundaries, road width, surfaces, kerbs, runoff, pit lane, speed limit, start/finish, sector gates, marshal zones, racing line and braking references.

Nearest-point queries must handle spline wraparound and nearby parallel track sections. Use a spatial index rather than scanning all samples every frame.

Surface queries return grip, rolling resistance, roughness and wetness for asphalt, kerb, grass, gravel and wet asphalt.

## AI architecture
AI cars use the same vehicle simulation as the player. Do not animate them along a spline as the final solution.

Layers:
1. Racing line and target speed profile.
2. Planner for braking, turn-in, apex and exit.
3. Controller (PID/feed-forward initially).
4. Racecraft (attack, defend, leave space, choose passing side).
5. Situation handling (traffic, flags, pit entry, recovery).

Start with 2–4 opponents. Expand grid size only after safe passing is stable. Difficulty changes pace, consistency and mistake rate, not hidden physics.

## Race weekend
State machine: menu → garage → practice → qualifying → grid → race → results → next event.

Systems: session duration/laps, qualifying order, grid formation, sector timing, penalties, pit lane, pit stops, tire rules, flags, classified results and points. Keep rules separate from vehicle physics.

## Graphics and asset pipeline
Target a polished modern browser game, not unsupported AAA claims:
- Detailed original/licensed open-wheel car GLB, correct proportions and clean topology.
- PBR bodywork, carbon, metal, rubber and glass.
- Authored circuit surface, kerbs, barriers, pit buildings, grandstands and vegetation.
- Directional/environment lighting, selective high-quality shadows, tone mapping and restrained post-processing.
- LODs, instancing, frustum culling and resolution scaling.
- Keyboard/gamepad controls and accessible HUD.

Use Blender → glTF/GLB. Track provenance and licenses in `ASSET_CREDITS.md`. Compress textures/geometry for production. No ripped game assets, unlicensed liveries, team logos or driver likenesses.

Three.js WebGL2 is the baseline. Optional WebGPU must have tested fallback. Provide Low/Medium/High presets. Aim for stable 60 FPS at 1080p on a representative mid-range laptop on Medium, but only report performance after measuring.

## Cameras, UX and audio
Chase camera with look-ahead, cockpit camera, trackside/replay camera and collision avoidance. Gamepad deadzones/calibration, configurable sensitivity, pause and focus-loss handling. Engine RPM layers, gear shifts, tire scrub, wind and kerb audio. HUD includes speed, gear, RPM, lap/sector/delta, position, flags and tire state.

## Data and persistence
Versioned JSON schemas for cars, tracks, setups and championships. Validate at load. Persist settings, best laps and championship progress with schema versioning/migration.

## Testing and CI
Vitest unit tests for tire, suspension, drivetrain and timing. Deterministic fixed-step scenarios: straight acceleration, threshold braking, constant-radius corner, chicane, kerb strike, off-track recovery and wet track. Playwright browser smoke tests. CI runs typecheck, lint, tests and production build.

## Milestones
- M0: audit, TypeScript/Vite, lint/test/build, asset policy, baseline performance.
- M1: credible driving vertical slice: one car, one test circuit, four-wheel physics v1, controls, chase camera, lap timing and telemetry.
- M2: graphics pass: car GLB, circuit environment, materials, lighting, shadows, LODs and presets.
- M3: race systems: sectors, practice, qualifying, grid, race, results and persistence.
- M4: AI: 2–4 opponents using the same physics, racing line and racecraft.
- M5: strategy: tire compounds, temperature/wear, fuel, pit lane/stops and weather.
- M6: championship: multiple tracks, calendar, points, standings and save/load.
- M7: polish: audio, replays, accessibility, browser compatibility and QA.

A milestone is done only when acceptance tests pass and a playable build is demonstrated.
