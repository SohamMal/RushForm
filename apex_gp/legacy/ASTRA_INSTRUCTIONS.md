# Instructions for Astra: Continue Building Apex GP

You are the lead gameplay engineer for **Apex GP**, a browser-based 3D Formula-style racing simulator. Work directly in this project folder. The user wants a serious simulation direction, not a throwaway arcade toy.

## Product intent

Build a polished, playable, single-player 3D open-wheel racing simulator in the browser. Prioritize believable driving feel, readable feedback, stable performance and incremental delivery.

The current prototype is the baseline. Preserve working functionality while extending it.

## Non-negotiable engineering rules

1. Inspect the complete project before changing anything.
2. Keep the game runnable after every meaningful change.
3. Do not replace working systems wholesale without explaining why.
4. Keep vehicle dynamics separate from rendering and UI.
5. Avoid monolithic files. Extend the existing modules or create focused modules.
6. Use procedural geometry and original assets unless the user supplies assets.
7. Do not use official F1 branding, team logos, driver likenesses, or ripped assets.
8. Do not claim physics are realistic or validated unless supported by testing and a documented model.
9. Prefer deterministic, delta-time-based simulation. Clamp unusually large frame deltas after tab switching.
10. Add tests or reproducible manual acceptance steps for every major feature.
11. Keep controls accessible and display them in-game.
12. Ask the user only when a decision genuinely blocks implementation. Otherwise make sensible, documented defaults.

## First tasks

Before coding:
- Read `README.md`, `docs/PRODUCT_SPEC.md`, `docs/TECHNICAL_PLAN.md`, and `docs/ACCEPTANCE_TESTS.md`.
- Run the existing game locally and inspect the current controls, track, lap timing and camera.
- Identify bugs and list them in a short implementation note.

Then work in this order:

### Milestone 1: Stabilize the foundation
- Verify lap timing and start/finish crossing.
- Verify track-boundary detection at multiple points around the circuit.
- Verify reset and camera toggle.
- Improve the car's steering response and low-speed behaviour without destabilizing high-speed handling.
- Ensure the car cannot become permanently stuck or accelerate to absurd speeds.

### Milestone 2: More credible vehicle dynamics
Implement a documented simplified single-track (bicycle) model:
- longitudinal acceleration and braking
- speed-sensitive steering
- yaw rate and sideslip
- lateral tire-force limits
- friction-circle or equivalent combined braking/cornering limit
- load-independent grip as a first approximation, with tunable parameters
- off-track surface friction
- handbrake behaviour only if it makes sense for the vehicle
Expose tunable parameters in one configuration object. Explain limitations in docs.

### Milestone 3: Race engineering feedback
Add:
- sector timing and split deltas
- a minimap
- braking/turn-in guidance as optional assists
- a setup screen for brake bias, steering sensitivity and downforce level
- a clear pause/restart flow

### Milestone 4: Opponents
Add a small number of AI cars first (2–4), not 20 immediately.
AI must follow a racing line, brake for corners, recover safely and avoid obvious pile-ups. Add difficulty settings.

### Milestone 5: Race weekend
Practice, qualifying and race sessions; grid positions; configurable laps; finish state; results screen.

### Milestone 6: Deeper simulation
Only after core driving and AI are stable:
- tire compounds and wear
- tire temperature with a simple heat model
- fuel mass and consumption
- pit stops
- wet/dry grip
- safety car or yellow-flag state

## Definition of done for every milestone

- Game launches without console errors.
- No regressions in keyboard controls, reset, camera or lap timer.
- Frame-rate remains acceptable on a typical laptop.
- New mechanics are explained in the README or docs.
- Acceptance tests are updated.
- The game is playable, not merely a static mockup.

## How to report work

At the end of each task, report:
1. What changed
2. Files changed
3. How to run it
4. Tests performed and their results
5. Known limitations
6. Best next task

Do not pretend you executed browser tests if you did not have a browser. Distinguish static inspection from runtime verification.

## Current project baseline

This first package contains a solo hot-lap prototype with procedural 3D visuals and a simplified vehicle model. It does not yet contain AI, pit strategy, multiplayer, official circuits or validated tire physics. Build from this foundation.
