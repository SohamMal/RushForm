# Apex GP 2.0: vehicle physics audit (2026-12-04)

Scope: an audit of the existing implementation before any further physics changes. No physics
code or car parameters were changed for this audit. Everything below comes from reading the
source and from measurement-only experiments.

Reproduce:
- `npx vite-node tools/audit/physics-audit.ts`
- `npx vite-node tools/audit/trail-turnin.ts`
- `python tools/audit/plots.py`

Data is in `docs/audit/data/`. Graphs are in `docs/audit/`.

Labels used in this report:
- **[BUG]** confirmed error.
- **[SUSPECT]** suspected implementation issue.
- **[CAL]** poorly calibrated or unverified parameter.
- **[PREF]** subjective handling preference.
- **[KEYS]** keyboard accessibility.

> **Working-tree state the reviewer should know about.** Another session continued after the
> handling discussion and has already made two changes that this audit did not make or approve:
> 1. `src/content/cars/agp26.json`: brake bias **0.57 → 0.60** (see §4 for whether the data supports this).
> 2. `src/input/keyboardShaper.ts`: a new speed-dependent keyboard turn-in rate (input layer only, see §5).
>
> The project is not under git, so there is no diff history. I recommend putting the project
> under version control before the next iteration.

---

## 1. Architecture assessment

| Layer | File | What it does |
|---|---|---|
| Fixed-step loop | `src/sim/loop.ts`, `src/sim/world.ts` | 500 Hz physics, rendering decoupled |
| Vehicle | `src/sim/vehicle/vehicle.ts` (`Vehicle.step`, sections 1–9) | Controls, surfaces, suspension and loads, tyres, powertrain, brakes and ABS, wheel spin, chassis, tyre relaxation |
| Tyre | `src/sim/vehicle/tyre.ts` (`brushTyre`) | Combined-slip brush (Fiala-type) model with post-peak decay |
| Parameters | `src/sim/vehicle/params.ts`, `src/content/cars/agp26.json` | Data-driven car |
| Driver aids | `vehicle.ts` (`TC_LEVELS`, `ABS_LEVELS`), `src/sim/brakingAssist.ts` | Assists act on torque, not on forces |
| Input shaping | `src/input/keyboardShaper.ts`, `src/input/input.ts` | Keyboard to analogue request; DOM-free |
| Telemetry and replay | `src/sim/telemetry/*`, `tools/telemetryState.ts`, `tools/replay-*.ts` | 100 Hz CSV, state rebuild from a CSV row |

Assessment: the structure is sound and worth keeping. Physics, aids and input are separate
layers, and the aids modify torque requests rather than tyre forces. The tyre model is a
recognised formulation (§2.1). The car is fully data-driven. A deterministic-run test already
exists (`tests/scenario.test.ts`).

The main structural gaps:
- There is no steering-actuator model (§5).
- Telemetry does not record assist levels.
- Replay rebuilds state from a CSV row rather than from a full snapshot (§6).

### Chassis model (vehicle.ts section 8, lines ~484–505)

- The body is 3-DOF planar (vx, vy, r) with semi-implicit Euler:
  `v̇x = ΣFx/m + r·vy`, `v̇y = ΣFy/m − r·vx`, `ṙ = Mz/Iz`.
- The sprung body adds heave, pitch and roll:
  - pitch moment `= Σ(−bx·Fsusp) + a·DFf − b·DFr − (1−anti)·h·ΣFx·ms/m`;
  - roll moment `= Σ(by·Fsusp) + (h − h_rc)·ΣFy·ms/m`.
- Normal loads come from the springs, dampers, bump stops and anti-roll bars (section 3, lines 329–376).
- Geometric (roll-centre and anti-dive/squat) transfer is added on top, using the previous step's tyre forces (a 2 ms lag; fine at 500 Hz).
- Aero acts on the sprung body, so downforce reaches the tyres through the springs.
- Notes:
  - **[SUSPECT]** Unsprung masses (72 kg in total) contribute no inertial load transfer. This underestimates transfer by roughly 5–9 %. Minor.
  - **[CAL]** Yaw inertia of 1300 kg·m² gives a dynamic index of Iz/(m·a·b) = 1300/(800·2.016·1.584) = **0.51**, a car that yaws very readily (§5). I have no measured F1 value to compare against. Treat this as unverified, not as wrong.

---

## 2. Tyre model audit (`src/sim/vehicle/tyre.ts`, vehicle.ts sections 4, 7 and 9)

### 2.1 Equations as implemented

```
mu   = mu0 · clamp(1 − ks·(Fz/Fz0 − 1), 0.6, 1.15) · surfaceGrip      (load sensitivity)
muX  = mu · muXScale,  muY = mu
Cκ   = cKappa · Fz · (Fz/Fz0)^(−e),  Cα = cAlpha · Fz · (Fz/Fz0)^(−e)  (stiffness ∝ Fz^(1−e), e = 0.25)
φx   = Cκ·κ / (3·muX·Fz),  φy = Cα·tanα / (3·muY·Fz),  φ = |(φx, φy)|
g(φ) = 1 − (1 − φ)³                         φ < 1   (Fiala brush: adhesion + partial sliding)
     = r + (1 − r)·exp(−(φ − 1)/d)          φ ≥ 1   (r = slideRatio 0.80, d = slideDecay 1.0)
Fx = g·muX·Fz·φx/φ,   Fy = g·muY·Fz·φy/φ
```

**Mathematical check:**
- The small-slip slope is dFy/dtanα = Cα, which is correct.
- The force direction follows the normalised slip vector, so `(Fx/muX·Fz)² + (Fy/muY·Fz)² = g² ≤ 1`. This is a correct friction ellipse, which the "combined" graph confirms: the envelopes are ellipses and never exceed the peak ellipse.
- The peak is at φ = 1, giving `tanα_peak = 3·mu·Fz/Cα` and `κ_peak = 3·muX·Fz/Cκ`.
- **[SUSPECT, minor]** At φ = 1 the force is continuous but its slope is not: dg/dφ is 0 just below the peak and −(1 − r)/d = −0.2 just above it. This shows as a visible corner at the top of each curve. It is not a stability problem, but it is unphysical and is easy to make C¹-continuous.
- The φ ≥ 1 branch is not part of classical brush theory: a pure brush model stays at full sliding friction. It is a deliberate extension that gives a drop beyond the peak. The source comments document it as uncalibrated.

### 2.2 Measured curves at nominal load (`docs/audit/data/tyre_*.csv`)

| | Front (Fz0 4000 N, μ 1.88) | Rear (Fz0 4600 N, μ 1.95) |
|---|---|---|
| Cornering stiffness at 1° | 2077 N/deg (119 kN/rad) | 2843 N/deg (163 kN/rad) |
| 50 % / 90 % / 100 % of peak Fy | 2.0° / 5.2° / **9.7°** | 1.7° / 4.5° / **8.3°** |
| Fy at 12°, 15°, 20°, 30° (% of peak) | 96, 91, 87, 82 | 93, 89, 85, 81 |
| Peak Fx (μx) at slip ratio | 1.97 at **κ = 0.169** | 2.05 at **κ = 0.176** |

![Lateral force](audit/fig_tyre_fy_alpha.png)
![Longitudinal force](audit/fig_tyre_fx_kappa.png)
![Combined slip](audit/fig_tyre_combined.png)
![Load sensitivity](audit/fig_tyre_load_sensitivity.png)

**Findings:**
- **[CAL]** The peak slip angle is large: 8–10° at nominal load, rising with load because Cα grows as Fz^0.75 while μ·Fz grows almost linearly. The peak slip ratio of 17 % is also high. These were never calibrated against tyre data. Because of the cubic shape, 90 % of the peak is reached at 4.5–5° and the last 10 % takes another 4–5°. That makes the limit wide and vague. The car also needs large slip angles; in the steady-state ramp the front reaches 8.5° at peak lateral g (§5). Reference data for racing slicks would settle this. I would not change it without a target.
- **[CAL]** Post-peak behaviour is gentle: the drop is only 13–19 % by 20–30°. So the "snap" the driver reported does **not** come from a cliff in the tyre curve. See §5 and §7 for where it does come from.
- **[CAL]** Load sensitivity is weak: ks = 0.10 (μ goes from 2.02 at 1 kN to 1.69 at 8 kN on the front). With weak sensitivity, lateral load transfer costs little grip. This means the anti-roll-bar and roll-centre balance (LLTD, about 48 % front in telemetry against a 44 % static front weight) hardly changes understeer and oversteer. The classic mechanical balance tools are therefore nearly ineffective in this car.
- **Relaxation (section 9, lines 508–529):**
  - The model is a first-order carcass deflection `ḋ = slipVelocity − |V|/σ·d`, integrated exactly over each step: `d ← d·e^(−|V|dt/σ) + …`. Steady state is κ = d/σ and tanα = d/σ, which is correct.
  - σ_long = 0.15 m and σ_lat = 0.25 m are constant, not dependent on load or slip. That gives a lag of 3.3 ms at 270 km/h and 12.5 ms at 72 km/h, so the tyre adds almost no lag at speed. **[CAL]** This is plausible but unverified.
  - Deflection is clamped at |φ| ≤ 4 to stop wind-up while sliding. That is reasonable.
- **Wheel spin (section 7):** uses an implicit linearisation with dF/dφ approximated by (1 − φ)². This is fine for pure slip; for combined slip it is an approximation that only affects how stable the integration is, not the forces.

---

## 3. Aerodynamics (`vehicle.ts` lines 329–334, `agp26.json` aero)

`q = ½·ρ·vx²`, `DF = q·ClA` split by a constant `balanceFront`, `Drag = q·CdA`.

| km/h | Downforce | DF / weight | Drag (power) | Static + aero front share |
|---|---|---|---|---|
| 100 | 2.17 kN | 0.28 | 0.53 kN (15 kW) | 0.439 |
| 200 | 8.70 kN | 1.11 | 2.12 kN (118 kW) | 0.437 |
| **270** | **15.85 kN** | **2.02** | 3.86 kN (290 kW) | 0.436 |
| 300 | 19.57 kN | 2.49 | 4.76 kN (397 kW) | 0.436 |

The figure of 15.8 kN at 270 km/h is correct, and ClA is the total downforce area.

![Aero](audit/fig_aero.png)

**Findings:**
- **Order of magnitude:** L/D is 4.1. With 740 kW and 92 % driveline efficiency, the power-limited top speed is `(P·η / ½ρCdA)^(1/3)` ≈ 100 m/s ≈ 359 km/h, against 344 km/h measured. These are consistent with each other and with published 2020-era F1 numbers. Not a bug.
- **Aero balance:** 43.5 % front, against 44 % static weight. The load share therefore stays about 0.44 at every speed, so the high-speed balance does not shift towards understeer as it does in most real cars (which usually run a somewhat more forward aero balance and a different shape). **[CAL]** This is a design choice and needs to be decided.
- **[SUSPECT]** There is no ride-height, pitch, yaw or roll sensitivity: downforce depends on vx only. Telemetry shows suspension travel of 27 mm front and 33 mm rear at 270 km/h. Above about 300 km/h both axles are past their bump-stop gaps (32.7 mm against 30 mm front, 38.7 mm against 35 mm rear), riding on the 400 kN/m bump stops. In cornering at high speed the outer wheels go further into the bump stops, and the front ones engage first because their gap is smaller. This adds high-speed front roll stiffness (understeer) and a sharp nonlinearity. **[CAL]** The springs are soft for this downforce, or the bump travel is small.
- `vy` is ignored in q. That is negligible.

---

## 4. Braking and load transfer

**Implementation (section 6, lines 449–464):**
- Brake torque per wheel = `brk · 14500 · (bias/2 or (1−bias)/2) · absFactor`.
- ABS lowers `absFactor` at up to 30/s when slip exceeds its target or the braking share of φ is too high, and raises it at 6/s otherwise. The floor is 0.1.
- Wheels lock through a static-friction clamp at ω = 0.
- There is no engine-braking compensation on the rear brakes (real cars do this with brake-by-wire).

### 4.1 Telemetry (drive 2026-12-03 19:03, straight-line full braking on asphalt)

| Speed band | Front share of Fz | Front share of Fx | Front SR | Rear SR |
|---|---|---|---|---|
| 100–150 | 0.57 | 0.56 | −0.114 | −0.113 |
| 150–200 | 0.57 | 0.54 | −0.133 | −0.145 |
| 200–250 | 0.58 | 0.60 | −0.157 | −0.110 |
| 300+ | 0.54 | 0.59 | −0.072 | −0.046 |

At bias 0.57 the front Fz share under braking equals the bias, so both axles run at nearly the same slip ratio.

### 4.2 Controlled experiment A: which axle passes its peak first?

Flat asphalt, ABS off, pedal ramped slowly (`braking_bias_sweep.csv`).

- At 100 km/h the front always goes first. Load transfer dominates here: front share 0.57–0.60.
- At 200 and 300 km/h the rear goes first at bias ≤ 0.54. From 0.56 up the front goes first.
- **At 0.57 the margin is small:** the front passes its peak at pedal 0.69 and the rear at 0.70 (200 km/h); 0.87 against 0.89 (300 km/h).

![Bias sweep](audit/fig_brake_bias.png)

### 4.3 Controlled experiment B: brake hard, then turn in while easing off

Recorded scenario, `trail_turnin.csv`: 0.25 s full brake straight, then steer in over 0.3 s while the pedal falls to 0.3.

| | bias 0.54 | **0.57** | 0.60 | 0.63 |
|---|---|---|---|---|
| 230 km/h, ABS **off**, 3/5/7° turn-in: peak β | 1 / 13 / **25 (spin)** | **54 / 63 / 68 (spin)** | 0.6 / 1.3 / 1.3 | 0.6 / 1.1 / 1.1 |
| 230 km/h, ABS **medium** | 2.5 / 3.4 / 3.3 | 2.5 / 3.3 / 3.5 | 2.1 / 3.4 / 3.3 | 1.8 / 3.4 / 3.3 |
| 150 km/h, ABS off or medium | ≤ 2.9 everywhere | | | |

![Trail braking](audit/fig_trail_turnin.png)

**Conclusions:**
- **[CAL]** 0.57 is at the boundary where the rear locks first at high speed. With **ABS off** it produces genuine trail-braking spins at 230 km/h, and 0.60 removes them.
- With **ABS medium**, bias has essentially no effect on stability.
- So the bias change is justified **only for ABS-off driving**. The user's spin on asphalt at t = 201 s cannot be explained by bias if ABS was on. Telemetry does not record the assist level, so this cannot be settled from the CSV (§6).
- Recommended evidence-based setting: **0.58–0.60**. Real cars carry a forward margin like this so that the fronts lock first. Speed-dependent "brake migration" is an alternative to a fixed value.
- **[SUSPECT] ABS does not hold its slip target:** in experiment B at 150 km/h with ABS medium (target κ 0.13), the front slip ratio still reached **−0.32 to −0.41**, and the rear φ exceeded 1 (1.1–1.6). This looks like overshoot or a limit cycle: a 30/s release rate against a pedal giving 2× the lock torque. It needs a dedicated test before anyone changes it.
- Full pedal with ABS off locks both axles at every bias. Brake torque at 14,500 N·m is about 2× what is needed to lock at 100 km/h. This is plausible for a downforce car (it needs that torque at 300 km/h), but it makes the pedal very sensitive at low speed. **[KEYS]** for keyboard braking.

---

## 5. Steering response

**Chain today:**
1. Driver request: keys or stick.
2. `src/input/keyboardShaper.ts` (keyboard only) or the gamepad curve and deadzone.
3. `cmd.steer ∈ [−1, 1]`.
4. `Vehicle.step`: `δ = steer · 0.35 rad`, then Ackermann (30 %) per wheel (lines 312–321).
5. Tyre slip from the relaxation states.

**[SUSPECT/design] There is no physical steering-actuator model.** The road-wheel angle equals the command at once. There is no rack rate limit, no column compliance and no self-aligning torque feedback. With a gamepad, the front wheels can reverse full lock in one 2 ms step.

The separation of request, actuator and tyre force is the right structure. Today step 2 is the only place a rate limit exists, and it applies to the keyboard only.

**Controlled experiments (`steer_step*.csv`, `steer_ramp.csv`, flat asphalt, constant speed):**

| | 100 km/h | 200 km/h | 270 km/h |
|---|---|---|---|
| Step steer (about 1 g): yaw gain ÷ neutral-steer gain | 0.89 | 0.78 | 0.73 |
| Yaw-rate t90 / overshoot | 70 ms / 0 % | 58 ms / 5 % | 52 ms / 7.5 % |
| Slow ramp: peak ay | 2.27 g | 3.60 g | 4.89 g |
| Road-wheel angle at peak ay | 9.8° | 6.2° | 5.0° |
| Front / rear slip angle at peak | 8.1° / 4.2° | 8.6° / 4.9° | 8.7° / 5.4° |
| Past the peak | Understeer, no spin | Understeer, no spin | Understeer, no spin |

![Steering](audit/fig_steering.png)

**Findings:**
- On flat asphalt at constant speed the car is **stable and limit-understeering at every speed**: the front saturates first and the rear never lets go in a pure steering ramp. The stability gradient is right.
- The car is fast to respond: t90 of 50–70 ms with up to 7.5 % overshoot, consistent with the low yaw inertia.
- At 270 km/h, **0.45° of road-wheel angle already gives 0.9 g** (about 2 g per degree in the linear range), and peak grip arrives at about 5°. On a keyboard without shaping, the old rate (1.2 full-locks per second, i.e. 24°/s of road wheel) crossed 5° in 0.2 s. This is the **[KEYS]** problem, not a physics problem.
- Peak achieved lateral g is about 89 % of the per-axle μ·Fz estimate (combined slip, load transfer and the front limit). `gripEstimate.ts` uses 0.92, so the two are consistent.

**Current keyboard shaper (input layer only; physics untouched):**
- Turn-in rate = `min(3/(1+v/50), gripAngle(v)/maxRW / T(v))`, where:
  - `gripAngle = atan(L·a_lat(v)/v²) + 0.035 rad`;
  - `T(v)` = 0.4 s rising to 0.5 s at 250 km/h.
- Return-to-centre rate = `min(5/(1+v/25), max(1.5·turnIn, 0.8))`.
- With the assist **off**, the angle is **not capped**. Holding the key continues to full lock, so the driver can still exceed the grip limit. This meets the requirement.
- Caveat: `gripAngle` adds only about 2° of slip, while the ramp above shows peak grip at 5° road wheel (270 km/h). After T seconds the driver therefore reaches about 3.9°, and holding longer reaches the peak. **[KEYS]** Whether that is the right feel is a preference question.
- Evidence so far: a simulated keyboard driver (0.1 s reaction, 0.1 s minimum tap) had 0 spins in 6 runs, against no finished lap in 2 of 3 runs with the old rate. With a 0.15 s reaction both rates still spin. The driver model copies a perfect controller late instead of anticipating, so those numbers are only comparative.

---

## 6. Telemetry and replay

**Replay fidelity:** `replay_fidelity.csv` restores from a row (`tools/telemetryState.ts`) and replays the recorded 100 Hz inputs for 1 s.
- On straights: position error 0–0.03 m.
- Mid-corner at 135–196 km/h: **0.27–0.54 m and up to 1.7° of yaw after 1 s**.
- That is good enough for qualitative A/B tests, not for exact resimulation of a spin.

**State not restored** (the hidden states):

| State | Where | Effect |
|---|---|---|
| `absFactor` per wheel | brakes | ABS phase at the start of a braking replay |
| `sumFxPrev`, `fyFrontPrev`, `fyRearPrev` | geometric load transfer | 1-step load error |
| `shiftTimer`, `pendingGear`, shift edge flags, `reverseTimer` | gearbox | replays starting mid-shift |
| `prevRoadHeight` per wheel | damper road velocity | spike on kerbs and grass at the start |
| Heave, pitch and roll rates | rebuilt by finite difference at 100 Hz | small suspension transient |
| Tyre deflections | rebuilt from CSV-rounded SR and α | fine at speed; poor when sliding (wind-up clamp) |
| Braking-assist state, keyboard-shaper state | outside the vehicle | assisted replays |
| **Assist levels (ABS, TC, braking, steering)** | **not in the CSV at all** | **cannot tell which aids were on** (blocks §4 conclusions) |

Inputs are recorded at 100 Hz while the simulation runs at 500 Hz, so replay holds each input for 5 steps (zero-order hold).

**Recommendation:**
- Add `Vehicle.snapshot()` / `restore()` (all fields, including private ones) and a world snapshot.
- Record raw `DriverCommand`s at 500 Hz, plus assist levels and car parameters, in a header.
- Bit-exact replay then follows, because the simulation is already deterministic (`tests/scenario.test.ts`).
- This is the foundation for the A/B experiment framework proposed earlier.

---

## 7. Representative telemetry (two drives on 2026-12-03)

From the 19:03 drive: 4 laps (104.5, 104.5, 88.5, 90.9 s), maximum speed 344 km/h. Input was keyboard with the steering assist off (inferred from |steer| up to 0.97 at 244 km/h and constant-rate ramps).

**Spin and slide incidents:** 17 events with |β| > 8° above 60 km/h.

- **15 of 17 had a wheel on grass (grip 0.5) beforehand.** Most were at Curva Grande (R 240–370 m, no kerbs because kerbs are generated only above curvature 0.009 1/m, i.e. R < 111 m). The sequence each time:
  1. A keyboard tap at 270 km/h gave 3–5° of road wheel and about 4.7 g.
  2. The car turned too far, towards the inside.
  3. The driver released the key and the car ran onto the inside grass.
  4. TC cut drive to 5 % and the car slid sideways at 10–13° β.
  5. Rejoining the asphalt at an angle spun it (up to 90°).
- **2 of 17 happened on asphalt while braking into a turn** (t = 80.6 and 201.5 s).
  - The brake was released abruptly while steering.
  - Rear slip ratio reached −0.20 against −0.13 at the front during downshifts.
  - Inside-rear Fz fell to about 470–1200 N.
  - Experiment B reproduces this pattern only with ABS off and bias ≤ 0.57.
- Track-design factor: there is only 0.4 m of asphalt beyond the 12 m track edge before grass (`trackModel.surfaceAt`). Real circuits usually have wider asphalt or kerbs at fast-corner apexes. **[PREF/track]** This is a design decision, not physics.

---

## 8. Summary of identified issues

| # | Class | Issue | Evidence |
|---|---|---|---|
| 1 | **[KEYS]** | Keyboard steering rate at speed let a short tap exceed peak grip | §5, §7 (15/17 incidents) |
| 2 | **[CAL]** | Brake bias 0.57 equals the braking load share; the rear can lock first above about 200 km/h with ABS off | §4.2, §4.3 |
| 3 | **[SUSPECT]** | ABS medium lets slip overshoot well past target (−0.3 to −0.4 against 0.13) | §4.3 |
| 4 | **[SUSPECT]** | No steering-actuator model (instant road-wheel angle for gamepad) | §5 |
| 5 | **[SUSPECT]** | Replay misses hidden states; assist levels are not logged | §6 |
| 6 | **[CAL]** | Peak slip angle 8–10°, peak slip ratio 17 %: unverified and probably large | §2.2 |
| 7 | **[CAL]** | Load sensitivity 0.10: mechanical-balance tuning nearly ineffective | §2.2 |
| 8 | **[CAL]** | Bump stops engaged above about 280 km/h; no ride-height aero map | §3 |
| 9 | **[CAL]** | Aero balance equals static weight distribution (no high-speed balance shift) | §3 |
| 10 | **[SUSPECT, minor]** | Tyre curve has a slope corner at the peak (C⁰ but not C¹) | §2.1 |
| 11 | **[SUSPECT, minor]** | No unsprung-mass inertial load transfer | §1 |
| 12 | **[CAL]** | Yaw inertia (dynamic index 0.51) unverified | §1, §5 |
| 13 | **[PREF/track]** | Grass 0.4 m past the edge line; no kerbs at fast-corner apexes | §7 |

**No confirmed [BUG] was found.** The core equations are mathematically consistent: friction ellipse, relaxation steady state, load-transfer signs, aero split and power-limited top speed.

---

## 9. Prioritised plan (one step at a time, each with an A/B experiment)

1. **Replay foundation** (#5):
   - Full `snapshot/restore`.
   - Record commands at 500 Hz, assist levels and car parameters in the CSV header.
   - Done when replaying a recorded lap is bit-exact.
2. **Keyboard input** (#1):
   - Keep the shaper's rate-based approach. It is input layer only and does not cap the angle with the assist off.
   - Validate it with the user, and with the replay of a recorded keyboard session once item 1 exists.
3. **Steering actuator** (#4): add a physical rack-rate limit for all devices in `Vehicle.step`, separate from keyboard shaping. A/B: gamepad replay before and after.
4. **Brake bias** (#2): the evidence supports 0.58–0.60. **Decided 2026-12-04: keep 0.60**, the value already in the working tree. Revisit after the ABS check (step 5) and once the assist levels are logged.
5. **ABS overshoot** (#3): a dedicated test (slip-ratio trace under a full-pedal step at 100, 200 and 300 km/h), then a fix only if confirmed.
6. **Tyre calibration** (#6, #7, #10):
   - Choose reference targets (peak slip angle, load sensitivity).
   - Make the peak C¹-continuous.
   - Re-run the §2 and §5 graphs.
7. **Platform and aero** (#8, #9, #12): spring and bump-stop rates for the downforce, aero balance and yaw inertia. Check against the §5 ramp and step metrics.
8. **Track edges** (#13): kerbs or asphalt at fast-corner apexes (design).

Every step needs:
- a hypothesis;
- a controlled experiment, using the scripts in `tools/audit/`;
- a before/after CSV and graphs;
- the test suite run;
- a telemetry review of a human drive.
