# Technical Plan

## Runtime
- HTML entry point
- JavaScript ES modules
- Three.js via CDN import map
- No build step required for the initial prototype
- Serve over local HTTP

## Module responsibilities
- `main.js`: application lifecycle, renderer, scene, input loop, camera and orchestration
- `physics.js`: vehicle state integration and tunable handling parameters
- `track.js`: procedural closed circuit, road mesh, kerbs, scenery and nearest-track query
- `car.js`: procedural open-wheel car mesh
- `ui.js`: HUD updates and lap-time formatting

## Coordinate convention
Three.js world up is +Y. The circuit lies in XZ. Car forward is local -Z. Positive yaw rotates the car around +Y.

## Simulation loop
- Read input state
- Clamp frame delta
- Integrate vehicle dynamics using fixed substeps
- Query track proximity and surface state
- Update car transform
- Update chase camera
- Update HUD and lap crossing

## Future architecture
Consider introducing:
- `input.js` for keyboard/gamepad abstraction
- `timing.js` for sector and lap timing
- `ai/` for racing-line and opponent logic
- `vehicle/` for tire and drivetrain models
- `tracks/` for authored track definitions

## Performance
Use instanced meshes for repeated scenery when the scene grows. Keep shadows selective. Avoid per-frame geometry allocation.

Cornering uses a kinematic bicycle below 5 m/s and in reverse. Above that speed the two axles develop saturating lateral acceleration from their slip angles. Braking consumes grip at both axles and driving consumes rear grip. The model assumes fixed axle loads and flat ground. Tire temperature, aerodynamic load and suspension travel are outside this model.

Handling update: axle normal loads now include speed-squared downforce and filtered longitudinal weight transfer. Drive torque falls as rear slip demand rises. Separate front and rear brake limits preserve lateral capacity. These are assisted keyboard controls with approximate tire behavior and no per-wheel lockup simulation.
