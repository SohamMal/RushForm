# Vehicle Model v1 (M1)

Source: `src/sim/vehicle/` (`vehicle.ts`, `tyre.ts`, `params.ts`), parameters in `src/content/cars/agp26.json`.
Status: **physically structured, uncalibrated.** Parameter values are plausible order-of-magnitude estimates for a fictional ~800 kg downforce single-seater with a ~740 kW power unit and an 8-speed gearbox (raised from ~470 kW and 6 speeds on 2026-12-03 to match public figures for 2020–2022 F1 cars). They are not fitted to any real car, and nothing here claims professional accuracy.

## Frames and units
* SI units throughout (m, s, kg, N, rad).
* World: +X east, +Y north, +Z up. Body: +X forward, +Y left, +Z up. Yaw is counter-clockwise about +Z.
* Pitch is positive nose-down; roll is positive left-side-up.
* The renderer converts in exactly one place (`src/render/coords.ts`): three(x, y, z) = (X, Z, −Y).
* Wheel order: 0 FL, 1 FR, 2 RL, 3 RR.

## Integration
Fixed step at **500 Hz**, semi-implicit (symplectic) Euler. Forces are evaluated from the current state, then velocities are updated, then positions. The loop in `src/sim/loop.ts` accumulates real time, runs whole steps and returns an interpolation alpha. The renderer draws interpolated snapshots. Driver input is sampled once per step. Identical command sequences give bit-identical states (tested).

## Step order (matches the architecture document)
1. **Controls.** Gear requests (rising edges), shift timer, auto-gearbox assist. Steering with partial Ackermann: δ_inner/outer = δ + A·(δ_ideal − δ).
2. **Surface query** at each contact patch (`GroundQuery`). Returns grip, rolling resistance and a road-height profile (kerb ridges, gravel and grass noise).
3. **Suspension and normal loads.**
   * The sprung body has heave, pitch and roll DOFs. At each corner, compression = road height − (z − x·θ + y·φ).
   * Wheel force = static spring force + k·c + bump-stop + damper (separate bump and rebound rates).
   * Anti-roll bars add k_arb·(c_L − c_R) to the more-compressed side. Spring force is clamped ≥ 0, so a wheel can lift.
   * Fz = suspension force + unsprung weight + **geometric load transfer**, taken from the previous step's tyre forces:
     * longitudinal: anti-dive / anti-squat fraction of h·ΣFx/L;
     * lateral: per axle, F_y,axle · h_rc / track.
   * The elastic part acts through the body: pitch moment −(1−anti)·h·ΣFx·m_s/m, roll moment (h − h_rc)·ΣFy·m_s/m. In steady state the total transfer equals m·a·h/track (verified numerically).
4. **Tyre forces.** Transient slip, then the brush model (below).
5. **Powertrain.**
   * Torque curve table, closed-throttle friction torque (a + b·rpm), idle governor, rev limiter (fuel cut).
   * Automatic clutch: kinetic-friction torque with capacity rising from idle to launch rpm; it locks once speeds match and opens below stall rpm.
   * When locked, engine inertia is reflected to the driven wheels (I_e·G²/2 each).
   * Gearbox: 6 ratios + reverse, final drive, efficiency, shift times with a torque cut. Shifts are rev-matched (a seamless-shift approximation).
   * Rear differential: clutch-type LSD. Viscous coupling gain, clamped by preload + ramp × |input torque| (separate power and coast ramps).
6. **Brakes.** Total torque × pedal, split by bias. Static-friction lock handling at ω = 0.
7. **Wheel spin.** I·ω̇ = T_drive − R·Fx + T_rolling. This is integrated **implicitly linearised** in the tyre force (∂Fx/∂ω uses the brush stiffness fraction (1−φ)²), so the stiff tyre/wheel mode is stable at any load.
8. **Chassis.**
   * Planar: m(u̇ − r·v) = ΣFx + drag, m(v̇ + r·u) = ΣFy, I_z·ṙ = Σ(x·Fy − y·Fx).
   * Body heave, pitch and roll from suspension forces, downforce (applied at the axles) and inertial moments.
9. **Tyre deflection update** (relaxation, below). Telemetry is then published by `Simulation`.

## Tyre model
**Transient slip (relaxation length).** Each tyre carries carcass deflections u and v:

    du/dt = (ωR − V_x) − |V_x|·u/σ_x        κ' = u/σ_x
    dv/dt = −V_y       − |V_x|·v/σ_y        tan α' = v/σ_y

These are integrated with the exact exponential solution over a step (unconditionally stable). At standstill they act as tyre springs, so a parked car holds still without any "snap to zero" hack. Below 3 m/s a fading slip-velocity damping term (τ_x = 8 ms, τ_y = 20 ms) settles the spring modes. Deflections are clamped at normalised slip φ = 4 so they cannot wind up while sliding.

**Combined-slip brush (Fiala-style), isotropic in normalised slip.**

    φx = Cκ·κ/(3 μx Fz),  φy = Cα·tanα/(3 μy Fz),  φ = |(φx, φy)|
    g(φ) = 1 − (1 − φ)^3                       for φ < 1
         = r + (1 − r)·exp(−(φ − 1)/d)          for φ ≥ 1   (sliding fall-off, r = slideRatio)
    Fx = g·μx·Fz·φx/φ,   Fy = g·μy·Fz·φy/φ

Properties (unit-tested):
* small-slip stiffness equals Cκ and Cα;
* (Fx/μxFz)² + (Fy/μyFz)² = g² ≤ 1, so the friction ellipse always holds;
* full braking and full cornering force cannot coexist;
* friction peaks and then falls toward r × peak.

**Load dependence.**
* μ(Fz) = μ₀·(1 − k·(Fz/Fz₀ − 1)), clamped to [0.6, 1.15]·μ₀ (degressive).
* Stiffness C = c·Fz·(Fz/Fz₀)^−0.25, so the peak slip angle grows slightly with load.
* The rear tyre has a higher Fz₀ and μ₀ to represent its larger size. This is a parameter choice; it is documented in HANDLING_NOTES.

**Surface** grip multiplies μ.

## Aerodynamics
Drag = ½ρ·CdA·u², Downforce = ½ρ·ClA·u², split front/rear by a balance fraction and applied at the axles (so it loads the springs and pitches the body). No ride-height or yaw sensitivity yet.

## Driver aids (never alter physics)
* **ABS:** per-wheel brake-torque modulation when slip ratio < −12 %.
* **TC:** engine-torque factor driven by driven-wheel slip above 10 %.
* **Auto gearbox:** rpm thresholds; holding the brake at rest selects reverse.
* **Keyboard shaping** (`src/input/keyboardShaper.ts`, input layer): pedal ramps, a speed-dependent steering rate, a steering-angle assist and a trail-brake limiter. Gamepad input is analogue and passes through a deadzone and response curve only.

## Barriers
`Simulation.resolveBarriers()` checks the four body corners against the barrier offset and applies a planar rigid-body impulse at the contact point: restitution 0.25, Coulomb friction 0.35, plus positional correction. There is no damage model.

## Known simplifications (deliberate, to revisit)
* Flat ground plane (z = 0) plus road-height profile only. No elevation, camber or banking yet; M2/M3 track data will add them.
* Sprung CG coincides with the total CG in x. Unsprung masses have no vertical dynamics (rigid tyres vertically).
* Geometric load transfer lags one step (2 ms).
* No camber or toe effects, no self-aligning torque, no steering-system compliance or force feedback.
* No tyre temperature or wear (published as NaN; scheduled for M5). No fuel mass.
* Aero has no ride-height, pitch or yaw sensitivity and no wake effects.
* Drag acts through the CG height, so it adds no pitch moment of its own.
* The ABS and TC controllers are simple heuristics. ABS is slightly worse than locked wheels at 100 km/h (see HANDLING_NOTES).
* The differential's viscous-mode inertia includes reflected engine inertia (a slight over-estimate).
