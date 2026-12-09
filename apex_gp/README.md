# Apex GP

**Mobile preview — v2.02.** Open the game on a touch phone, select a steering mode and enter the paddock. Tilt needs HTTPS and motion access. Change mode or re-centre from Pause → Driving controls. The standalone preview is in `release/apex-gp-v2.02/`.

A browser-based open-wheel racing simulator, rebuilt on a deterministic four-wheel vehicle simulation.

**Latest release — v2.01** (package version `2.0.1`). Play Grand Prix, Championship, or Practice on four circuits, with optional phone controls. The ready-to-host build is in [release/apex-gp-v2.01](../release/apex-gp-v2.01/). See the [changelog](docs/CHANGELOG.md) for release details.

## Run it

Requires Node.js 20+ (developed on Node 26).

```powershell
npm install
npm run dev          # http://localhost:5173
```

Play the production build without a dev server: `npm run build`, then double-click `..\Play Apex GP.cmd` (or `python launch.py`).

### Controls

| Action | Keyboard | Gamepad (standard) |
|---|---|---|
| Throttle / brake | W / S (arrows; Space also brakes) | RT / LT |
| Steer | A / D (arrows) | Left stick |
| Shift up / down | E / Q | RB / LB |
| Camera (chase / cockpit / trackside) | C | Y |
| Reset to grid | R | Back |
| Pause | P / Esc | Start |
| Telemetry overlay / export CSV | T / X | |
| Driving assists menu (Easy / Medium / Pro, per-assist levels) | O | |
| Cycle ABS / TC / gearbox / steering / braking assist | 1 / 2 / 3 / 4 / 5 | |
| Graphics preset (Low / Medium / High) | G | |
| Help | H | |

With the auto gearbox, holding the brake at rest selects reverse.
Assists (default preset: Easy) change only driver inputs and torque, never the tyre or chassis physics. See `docs/ASSISTS.md`.

## Develop

```powershell
npm run check        # typecheck (full + DOM-free sim) + lint + unit/scenario tests + production build
npm test             # Vitest
npm run test:e2e     # Playwright smoke test (headless system Microsoft Edge; builds first)
npm run scenarios    # repeatable manoeuvres -> telemetry/*.csv + telemetry/summary.txt
```

## Architecture (short)

```
src/sim/       headless simulation: no three.js, no DOM (lint + tsconfig.sim.json enforce it)
  vehicle/     params schema, brush tyre, four-wheel Vehicle
  track/       TrackModel (spline, spatial grid, surfaces), track definition schema
  timing/      gates, sectors, laps, delta
  telemetry/   fixed-channel ring buffer, CSV
  loop.ts      fixed-step accumulator + interpolation alpha
  world.ts     Simulation = vehicle + track + barriers + timing + telemetry
src/content/   versioned JSON: car, track, visual-asset manifest
src/render/    three.js only: coordinate conversion (single place), scene, track view, car view, cameras
src/input/     keyboard/gamepad -> typed DriverCommand
src/ui/        HUD, telemetry overlay
tests/         Vitest; e2e/ Playwright; tools/ scenario + diagnostic scripts
```

Physics frame: +X east, +Y north, +Z up; body +X forward, +Y left. Three.js conversion: (x, y, z) = (X, Z, −Y), in `src/render/coords.ts` only.

## Documents
- `docs/REBUILD_AUDIT.md`: audit of the legacy prototype and migration plan
- `docs/VEHICLE_MODEL.md`: equations, integration and simplifications
- `docs/HANDLING_NOTES.md`: measured baseline and tuning log
- `docs/ASSISTS.md`: what each assist level does, with evidence
- `docs/MILESTONES.md`: acceptance status, with evidence
- `docs/ASSET_POLICY.md`, `ASSET_CREDITS.md`: asset rules and provenance
- `docs/CHANGELOG.md`

## Honesty notes
Vehicle parameters are plausible, **uncalibrated** estimates for a fictional car. Nothing here is validated against a real vehicle. No real teams, drivers, logos or circuits are used.
