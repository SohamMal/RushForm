# Apex GP — 3D Browser Racing Simulator

A playable first prototype of a browser-based, 3D Formula-style racing simulator.

## Run it

Because this project uses JavaScript modules, serve the folder over HTTP rather than opening `index.html` directly.

### Option A: Python
```bash
cd apex_gp
python -m http.server 8000
```
Open http://localhost:8000

### Option B: VS Code
Install the **Live Server** extension, right-click `index.html`, and choose **Open with Live Server**.

Internet access is required on first load because Three.js is imported from its CDN.

## Controls

| Input | Action |
|---|---|
| W / ↑ | Accelerate |
| S / ↓ | Brake / reverse |
| A / ← | Steer left |
| D / → | Steer right |
| Space | Handbrake |
| C | Toggle chase / overhead camera |
| R | Reset car to the start |

## Current prototype

- Procedurally generated 3D circuit, road surface, kerbs, barriers, grandstands, trees and lighting
- Low-poly open-wheel single-seater car
- Chase and overhead camera modes
- Arcade-accessible but momentum-based vehicle model: acceleration, braking, drag, steering response, lateral grip and off-track slowdown
- Speed, gear estimate, lap timer, best lap, lap counter and track-position indicator
- Start/finish line and lap detection
- Keyboard controls and on-screen control hints

## Important simulation note

This is a foundation, not a validated motorsport physics model. The vehicle dynamics are intentionally transparent and isolated in `src/physics.js` so they can be replaced with a more rigorous bicycle/tire model. The track is generated locally and is not an official F1 circuit. No F1 team, driver, logo, trademarked livery or proprietary game asset is included.

## Project structure

```text
apex_gp/
├── index.html
├── README.md
├── ASTRA_INSTRUCTIONS.md
├── package.json
├── src/
│   ├── main.js
│   ├── physics.js
│   ├── track.js
│   ├── car.js
│   └── ui.js
└── docs/
    ├── PRODUCT_SPEC.md
    ├── TECHNICAL_PLAN.md
    ├── ACCEPTANCE_TESTS.md
    └── CHANGELOG.md
```
