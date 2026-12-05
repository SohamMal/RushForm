# Handling Notes and Tuning Log

All numbers come from the deterministic simulation (500 Hz, flat ground) via `npm run scenarios`, which writes `telemetry/summary.txt` and per-lap CSVs. They describe **this model with these parameters**. They are not claims about any real car.

## Fourth human drive: stiffer tyres (2026-12-04 evening)

**Drive:** keyboard; steering assist Medium, ABS Low, TC High; **braking assist off**, where it was mostly on in drive 3, so the two drives are not fully matched. 246 s: one complete lap (93.05 s) and three restarts. No written comment from the player.

**Turn-in, same corner at the same speed** (`turnin_cmp.py` pairs entries by track position; only Curva Grande matched on speed, 289 vs 286 km/h, no brake):
* Rotation in 0.6 s was about the same: 17.0° → 17.8°, both 5.5 g.
* Lock 5.7° → 4.8°, peak front slip 10.0° → 6.8°, peak sideslip 5.4° → 2.9°.
* The car turned the same with less lock and half the rear slide, as the replays predicted.
* Peak sideslip was lower at every other corner too (1.5–3.1° vs 2.3–5.2°), but entry speeds there differed by 20–110 km/h, so those pairs are not comparable.

**The three restarts**, all running wide and then spinning on the way back:
* t 51, second-chicane exit at about 95 km/h on full throttle: wide onto the gravel, rejoined rotating, slide grew to 65°.
* t 92, braking from 336 km/h into the second chicane: went straight on at 120 km/h, onto the gravel, then spun rejoining on full lock and brake.
* t 236, Lesmo 1 exit at 175 km/h on full throttle: steering pinned at the assist's lock limit (0.44 → 0.42, falling with speed), sideslip 1°, front pushing while TC cut power. Wide over the gravel, spun on the grass.

**Steering-assist margins.** The fixed margins (0.06 / 0.1 / 0.16 rad) were about 0.35 / 0.58 / 0.94 of the old tyre's peak slip (0.171 rad). With the new tyre (peak 0.10 rad), Medium let the fronts run past their peak. The margins are now those fractions of the front tyre's peak slip (`GripEstimate.peakSlip`; a grip estimate without it keeps the old angles). New tyre: 0.035 / 0.059 / 0.094 rad.
* Incident replays (`tools/assist-margin-check.ts`; same state, recorded keys and assists; the fixed-margin replay reproduces the recorded lateral position within 0.1–0.9 m):

| incident | fixed margins | tyre-sized margins |
|---|---|---|
| second-chicane exit, t 49.9 | off track after 1.17 s, lock 12.9° | stays on, lock 10.5° |
| Lesmo 1 exit, t 233 | off after 2.68 s, lock 8.9°, beta 5.9° | off after 3.58 s, lock 6.6°, beta 4.7° |
| second-chicane entry, t 91.5 (overspeed) | off after 0.87 s | off after 0.87 s |

* Closed loop (`tools/human-keys.ts`, `MARGIN_SWEEP=1`, 10 seeds) — spins / spin-free runs / total time off track:

| assist | fixed margins | tyre-sized margins |
|---|---|---|
| Medium | 44 spins, 5/10 spin-free, 343 s off | 54 spins, 4/10 spin-free, 102 s off |
| High | 35 spins, 3/10 spin-free, 104 s off | 15 spins, 6/10 spin-free, 38 s off |

* **Noise level of this driver model:** "fixed / Medium" is the drive-3 ×1.7 tyre case except Cα 56.1 → 56, and gave 44 spins against 18. Differences under about 2× across 10 seeds are therefore noise. The tyre change (156 → 18 spins) is well above that; the margin change is not.
* Kept as a consistency fix (the assist again stays the same fraction below the tyre's peak), **not** as a measured improvement.

**Still open:**
* Running wide on corner exit at full throttle (Lesmo 1 in both versions): the player was over the limit, and open-loop replays cannot show a lift.
* Spins when rejoining from gravel with the car already rotating.
* The braking assist braking through turn-in (drive 3).

## Third human drive: turn-in (2026-12-04)

**Player report** (keyboard, steering assist Medium, ABS Low, TC High; laps 96.8 / 93.3 / 89.9 / 103.0 / 106.0 s): "improved a lot, can attack better now but still not like the F1 game". Asked which part, the answer was **turn-in**.

**What the telemetry shows** (`tools/turnin-match.ts`; 41 corner-entry presses from centre, >70 km/h, on asphalt, held ≥ 0.5 s):
* At turn-in both axles were at the limit. Median peak front phi was 1.61 (past the tyre peak) and median peak sideslip 4.6°. Yaw rate was only 0.59 of the neutral-steer value for the wheel angle.
* The braking assist was often braking during turn-in (the player held throttle with 0.4–0.6 brake applied).
* The tyre's slip angle at peak force was the root: tan α = 3μ/Cα·(Fz/Fz₀)^0.25 gave about 10° at nominal load and 11–12° under downforce. The front needed a lot of lock and slip before it bit, and the rear slid at similar angles.

**Matched open-loop replays** (same restored states and recorded keys, one variable per row; medians):

| variant | heading 0.3 s | heading 0.6 s | ay 0.3 s | yaw/neutral | front phi | peak beta | beta > 6° |
|---|---|---|---|---|---|---|---|
| base (Cα 33/40) | 3.55° | 14.4° | 1.80 g | 0.59 | 1.61 | 4.6° | 2/41 |
| Cα ×1.3 | 3.87° | 14.8° | 2.02 g | 0.60 | 1.80 | 3.3° | 0/41 |
| Cα ×1.7 | 4.13° | 14.9° | 2.19 g | 0.61 | 2.06 | 2.3° | 0/41 |
| keyboard turn-in ×2 | 6.23° | 18.9° | 2.63 g | 0.40 | 1.91 | 5.1° | 7/41 |
| steering assist High | 3.55° | 14.4° | 1.80 g | 0.59 | 1.61 | 4.6° | 2/41 |
| front Cα 33→40 only | 4.15° | 16.2° | 2.04 g | 0.68 | 1.90 | 5.2° | 7/41 |
| front μ 1.88→1.95 | 3.76° | 15.1° | 1.90 g | 0.62 | 1.60 | 5.7° | 13/41 |
| aero balance .435→.46 | 3.71° | 15.3° | 1.87 g | 0.64 | 1.70 | 6.3° | 22/41 |
| front ARB 80→50 kN/m | 3.57° | 14.6° | 1.81 g | 0.60 | 1.62 | 5.1° | 4/41 |

Balance changes (front-only stiffness or grip, aero balance) rotate the car a little more but make the rear slide much more often. Faster keyboard steering rotates the car sooner but wastes more lock. Open loop holds each key as long as the player did, so this overstates the waste.

**Flat ground** (`tools/tyre-stiffness-check.ts`): the car's own yaw response is already quick, 63 % in 54–72 ms at 100–280 km/h. Stiffer tyres improve that by about 10 % and cut overshoot (280 km/h: 16 → 10 %). Peak lateral g is unchanged (ramp steer 2.26/3.60/5.06 g against 2.29/3.63/5.13 g). Autopilot lap: 94.26 → 93.49 s.

**Closed loop** (`tools/human-keys.ts`, keyboard driver model with 0.15 s reaction, assist Medium, pace 0.85, 10 seeds, 2 laps each):

| tyre Cα | runs finishing 2 laps | spin-free runs | total spins | median time off track | median lap |
|---|---|---|---|---|---|
| ×1.0 | 7/10 | 0/10 | 156 | 43 s | 124.6 s |
| ×1.3 | 8/10 | 2/10 | 54 | 16 s | 109.5 s |
| ×1.7 | 10/10 | 4/10 | 18 | 11 s | 108.0 s |

Keyboard turn-in ×2 alone (3 seeds, assist off and Medium) failed to finish a lap in 4 of 6 runs, the Curva Grande over-rotation again. Combined with Cα ×1.3 it was worse than the tyre change alone. So faster keyboard steering was rejected.

**Decision:** cornering stiffness raised on both axles, front 33 → 56 and rear 40 → 68 (×1.7, front/rear ratio kept). Peak slip is now about 5.7° front and 4.9° rear at nominal load (6.5° / 5.8° under downforce). Grip, aero, balance and the input layer are unchanged.

**Still open:** the steering-assist margins (0.06 / 0.1 / 0.16 rad) and `TURN_IN_SLIP` were set for the old tyre and may now be generous. The braking assist braking through turn-in also needs a look. Both wait for the player's next drive.

## Second human drive: keyboard steering at speed and brake bias (2026-12-04)

**Player report** (keyboard, 4 Monza laps: 104.5 / 104.5 / 88.5 / 90.9 s): "still too uncontrollable", but Parabolica can now be attacked with grip.

**Assists in use** (the CSV then had no assist channels, so these were inferred): steering assist **off**, since lock reached 97 % at 244 km/h; ABS **low**, the only level whose replay reproduces the t 201 s spin; TC on. Telemetry now records these directly.

### Steering
* `road_wheel_deg` is the mean of the two front-wheel angles after Ackermann, ≈ command × 20.05°.
* Key presses from centre above 200 km/h: median 0.10 s (10th–90th percentile 0.06–0.32 s), median peak 2.6°. The old turn-in rate at 250–280 km/h was 1.15–1.3/s, i.e. 23–26°/s, so a 0.10 s press gave ~2.7° (t 28.96: 0.10 s → 2.68°).
* Curva Grande, lap 1: a **0.19 s** press from centre at 265 km/h gave 4.4° and 4.8 g. The corner (R ≈ 240–370 m) needed ~2.2 g (0.8° kinematic plus front slip). The car rotated more than the corner, pointed inside and left the track on the inside at s ≈ 1390. (An earlier version of this note said a 0.1 s tap gave 3.8°; that misread the 0.2 s sample spacing.)
* `KeyboardShaper.turnInRate`: turn-in is capped so holding a key for 0.4 s, rising to 0.5 s at 250 km/h, reaches the grip angle (kinematic angle at the estimated capability + 0.035 rad). The old 3/(1 + v/50) applies wherever it is slower. Return is 1.5× turn-in, at least 0.8/s.

**Matched comparisons** (`tools/shaper-match.ts`; old shaper = verbatim copy of the previous logic; same restored state, 57 % bias, ABS low, TC medium, assist off):
* Key reconstruction from the recorded steer channel: the old shaper fed those keys reproduces the recorded steer within 0.006 mean / 0.027 max over the Curva Grande entry.
* Open loop, the player's own keys and pedals: both shapers leave the track at s ≈ 1390. The old one goes off the inside at 4.9 g peak and up to 75° of slide over 8 s. The new one goes off the outside at 1.85 g and 11°, because the same presses give a third of the lock. The new shaper needs presses about 2–3× longer, which a player would adapt to; open-loop keys cannot show that.
* Closed loop at Curva Grande alone (driver model following the test driver's line): no difference. Both stay on with a 0.1 s reaction; both touch grass with 0.15 s.
* Closed loop from 84 recorded states across the drive (>120 km/h, on asphalt, 8 s each):

| reaction / min tap | departures old → new | spins >20° | mean min edge margin | mean peak ay |
|---|---|---|---|---|
| 0.10 s / 0.06 s | 16 → 5 | 7 → 1 | 0.59 → 2.03 m | 2.85 → 2.53 g |
| 0.10 s / 0.10 s | 27 → 14 | 7 → 2 | −2.31 → 0.80 m | 3.35 → 2.73 g |
| 0.15 s / 0.10 s | 63 → 20 | 13 → 5 | −7.09 → −0.62 m | 3.96 → 2.99 g |

With 60 % bias the new shaper gives 5, 15 and 23 departures (the driver model brakes in a straight line, so bias barely matters there).

### Brake bias
* Under straight braking the front axle carried 54–58 % of the load (`fz` share), close to the old 57 % bias. Lateral load transfer is ~48 % front at every speed, so it is not the cause.
* `tools/bias-trace.ts` (t 200.3–202.3 s, 256 km/h, ABS low), per wheel `phi` (1 = friction peak):
  * The inside rear (rr, ~1.2 kN) passes its peak at every bias before yaw diverges at 201.35 s. That is after the brake is released at 201.30 s, so this is a release and turn-in, not a lock-up.
  * At 57 % the inside rear still has −0.12 braking slip at 201.35 s, against −0.035 at 54 % and −0.05 at 60 %. The outside rear then passes its peak at 201.40 s (phi 3.1 by 201.80 s) and the car spins. At 54 % and 60 % the outside rear stays ≤ 0.98.
  * The auto box had downshifted 4→3 at 201.25 s (≈ −590 N·m rear engine braking) at 54 % and 57 %. At 60 % it was still in 4th in this window.
* `tools/bias-robust.ts` (25 runs per bias: input timing shifted 0–40 ms, steering scaled 0.96–1.04):

| window | ABS | 54 % | 57 % | 60 % | 62 % |
|---|---|---|---|---|---|
| t 201 s, 256 km/h | low | 0/25 spins | **20/25** | 0/25 | 0/25 |
| t 201 s | medium | 0/25 | 0/25 | 0/25 | 0/25 |
| t 80 s, 283 km/h | low / medium | 0/25 | 0/25 | 0/25 | 0/25 |

* Decision: 60 % (no spins in any case tested). Open question: why the bad band sits near 57 % (residual inside-rear braking slip at release, ABS Low cycling phase and the downshift all line up there). It is not "the rears lock before the fronts": at 54 % they do and the car recovers.

### Replay fidelity
`tests/replay_fidelity.test.ts`, with the boundary inside an ABS intervention at Monza:
* A complete snapshot (`tools/simSnapshot.ts`) plus exact per-tick commands reproduces the run bit-for-bit.
* `restoreFromRow` from a CSV row (rounded to 4 decimals) drifts ≤ 5 mm and 0.007° over 2 s. It misses the load-transfer lag states, the ABS factors and precision, but none of them matters at this level.
* Replaying from raw key events also needs the shaper's steer, throttle and brake at the boundary. They can be taken from the row's `steer`, `throttle` and `brake`.

## Grip calibration after the first human drive (2026-12-04)

**Player report** (keyboard, 3 laps of Monza: 120.0 / 122.7 / 155.1 s): "cannot turn and brake at the same time, can't attack corners, feels heavy, slow corners very slow, no grip."

**What the telemetry showed** (`tools/replay-abs.ts`, which replays recorded braking zones at each ABS level):
* **ABS was off.** The front slip ratio sat at −0.4 to −0.6 through nearly every braking zone, so the fronts were locked. Replays matched only ABS Off: −0.43 against −0.42 recorded at 325 km/h, while every ABS level held −0.09 to −0.19. A brake key is 100 % pedal, and a locked tyre cannot steer. The 58° slide at Ascari and the 22 m off-line excursions at T1 and Parabolica all followed lock-ups.
* **The steering assist was on** and capped lock at 23 % above 240 km/h. Its cap was based on a fixed old grip estimate.
* **The car was under-gripped compared with F1:** 2.9 g at 250 km/h and about 3 g peak braking from 325 km/h, against 4–5 g and 5+ g for a real car. Tyre reference loads were 2.0/2.4 kN, so load sensitivity took 25–40 % of the grip at downforce loads. Understeer grew strongly with speed (r/r_neutral 0.56 at 252 km/h).

**Changes**

| Parameter | Before | After |
|---|---|---|
| Tyre μ front / rear | 1.70 / 1.78 | 1.88 / 1.95 |
| Tyre reference load front / rear | 2.0 / 2.4 kN | 4.0 / 4.6 kN |
| Load sensitivity | 0.12 | 0.10 |
| Front cornering stiffness | 30 | 33 |
| ClA / CdA / front aero balance | 3.2 / 1.05 / 0.42 | 4.6 / 1.12 / 0.435 |
| Brake torque | 9,700 N·m | 14,500 N·m |

**Results**

| Scenario | Before | After |
|---|---|---|
| Ramp-steer peak lateral, 72 / 126 / 180 / 252 km/h | 1.64 / 1.96 / 2.34 / 2.94 g | 1.95 / 2.55 / 3.28 / 4.52 g |
| Understeer r/r_neutral at 252 km/h | 0.56 | 0.69 |
| 200→0 km/h (ABS High) | 71 m, peak 2.9 g | 59 m, peak 4.1 g |
| 0–100 / 0–200 km/h | 2.71 / 5.21 s | 2.27 / 4.45 s |
| Terminal speed | 351 km/h | 349 km/h |
| Monza test-driver lap (80 % pace, centreline) | 115.9 s | 96.8 s |

* **Full brake with ABS off now behaves like an F1 car.** At 325 km/h it holds 5.3 g without locking, because of downforce. The fronts lock only below about 220 km/h if the pedal stays at 100 %, which is why real drivers bleed off pressure. With a keyboard, ABS (any level) is the practical choice. The game now shows "FRONTS LOCKED · ABS OFF · EASE OFF THE BRAKE TO TURN · 1 = ABS" when keyboard lock-ups last over 0.35 s.
* **Grip estimate from the car's data** (`src/sim/gripEstimate.ts`): the keyboard steering-assist cap, the braking assist and the test driver now derive grip from the car's tyres and aero. They had fixed numbers that held the new car to ~60 % of its grip.
* **Safe-speed profile** uses curvature averaged over ~25 m instead of the maximum over ±6 m. Survey noise had made Monza T1 look like an 8 m radius; it is about 20 m. Test-driver corner minima at 97 % pace: T1 41 → 65 km/h, Ascari 70 → 98, Parabolica 132 → 161. The test driver still follows the centreline, not a racing line.
* **Test updates:** the braking-assist regression replays the 30 Nov overspeed on the car it was recorded on (that entry is no longer an overspeed for the new car). The Kestrel lap-time floor drops from 55 s to 45 s.

## 740 kW power unit (2026-12-03)

Owner request: F1-level power. Torque 680 N·m at 10,000 rpm, near-constant ~740 kW from 11,000 rpm to the 12,500 rpm limiter; 8 gears (4.60 … 1.38, final 3.44) geared for ~360 km/h; 40/60 ms shifts; clutch 950 N·m. Mass, grip, aero and brakes unchanged.

| Scenario | 470 kW, 6 gears | 740 kW, 8 gears |
|---|---|---|
| 0–100 / 0–200 / 0–250 / 0–300 km/h (TC on) | 2.58 / 6.02 / 9.49 / 20.1 s | 2.71 / 5.21 / 6.92 / 9.75 s |
| Terminal speed (70 s) | 305 km/h | 351 km/h |
| Monza test-driver laps (80 % grip pace) | 120.1 s, vmax 300 | 115.9 s, vmax 337, 0 wall hits |
| Braking, cornering ramp | — | unchanged (within 0.5 m / 0.02 g) |

0–100 km/h is ~0.1 s slower: traction-limited, so 1st is now geared for ~110 km/h instead of ~120 km/h, and TC works harder.

Retuning for the extra torque:
* **Traction control** reacts harder: wheelspin gain 10 → 14, combined-usage gain 2.5 → 4, Medium φ target 0.95 → 0.85. On the player's recorded spins, Medium held 18.6° / 21.0° before the retune; now 9.1° / 7.8° / 5.2°.
* **Keyboard steering:** at high speed the turn-in rate was slower than self-centring (0.9 vs 1.26 rad/s at 265 km/h), so tapping a key averaged ~20 % too little lock and the car drifted wide in fast sweepers. Turn-in is now 3.0/(1 + v/50) per second, about equal to centring at speed.
* **Test driver** (test harness only) gained a cross-track term. Pure pursuit with a 40 m look-ahead let a 5 m steady offset build at 260 km/h; it's now about 3 m.

Still not like a real F1 lap: the Monza test lap is about 116 s against roughly 80 s for a real 2020 pole. Power is no longer the main gap. Cornering grip is: peak lateral is about 2.9 g at 250 km/h, against 4–5 g for a real car. Aero (ClA 3.2) and tyre grip are the next calibration step after a human drive.

## Baseline (2026-11-23, AGP-26 v1)

| Scenario | Result |
|---|---|
| 0–100 / 0–200 / 0–250 km/h | 2.50 s / 5.92 s / 9.39 s (TC on) |
| Terminal speed | ≈ 305 km/h after 70 s (drag-limited; 300 km/h reached at 20 s) |
| Braking 100 / 200 / 250 km/h → 0, ABS on | 24.1 m / 73.7 m / 100.6 m; peak 2.1 / 3.0 / 3.4 g |
| Braking, ABS off (wheels lock) | 23.6 m / 76.2 m / 104.9 m |
| Ramp-steer peak lateral, 72 / 126 / 180 / 252 km/h | 1.64 / 1.94 / 2.32 / 2.92 g, no spin |
| Understeer indicator r / r_neutral at 0.5 g | 0.85 / 0.69 / 0.60 / 0.52 (understeer grows with speed) |
| Braking from 108 km/h by surface | asphalt 28.0 m, kerb 30.6, wet 36.9, grass 48.2, gravel 63.0 |
| Test-driver laps, Kestrel Park (2,849 m), 80 % grip pace | 66.41 s flying, laps identical to the ms, 0 barrier contacts, max sideslip 2.7° |
| Same, no ABS / TC (progressive throttle) | 66.40 s |
| Keyboard bot (digital keys through KeyboardShaper), 78 % pace | 65.84 s vs 65.22 s analogue at the same pace; max sideslip 2.6° |

## Tuning decisions (with reasons)

1. **Rear cornering stiffness 34 → 40 and front 32 → 30 per unit load.** The first parameter set was almost exactly neutral-steer: the linear understeer gradient computed from the axle loads and stiffnesses was ≈ 0. It spun under light throttle in step-steer. Race cars run wider rear tyres. The result is a mild understeer gradient (r/r_neutral ≈ 0.85 at low speed).
2. **Rear μ 1.70 → 1.78 and rear Fz₀ 2000 → 2400 N.** With equal μ the front axle's grip share (≈ 0.434) sat right at the required share (0.44 = b/L). Any lift-off load transfer then tipped the car into oversteer at the limit. The larger rear tyre is represented by a higher nominal load and slightly higher μ. Lift-off at 1.3–1.5 g now tightens the line (sideslip ≤ 1.5°) instead of spinning.
3. **Brake torque 11,000 → 9,000 N·m.** The original value locked all four wheels at 200 km/h with ABS off. 9,000 N·m still locks at full pedal (verified), so ABS has a purpose.
4. **Keyboard self-centring slowed with speed** (input layer only). Releasing a key snapped the steering to centre at 4.5/s, so holding a small angle at 240 km/h needed key chatter and the car weaved. It's now 5/(1 + v/25) per second.
5. **Keyboard trail-brake limiter** (input layer, part of the steering assist). A digital key requests 100 % pedal. Mid-corner that saturates the front combined-slip budget (front slip 8.7°, ABS cutting) and the car ploughs wide. The cap is 1 − 0.7·(steer / steer-limit). Turning the steering assist off removes it.

## Observed behaviour (what the driver should feel)
* **Acceleration.** Traction-limited in 1st and 2nd. TC holds rear slip near 10 % on launch. Without TC, full throttle mid-corner in a low gear causes power oversteer (sideslip > 10° in the test), and TC contains it.
* **Braking.** Load moves forward (front Fz up, pitch nose-down). Downforce makes high-speed stops disproportionately short (200→0 is 3.1× the 100→0 distance, not 4×).
* **Turn-in.** Yaw builds through the tyre relaxation length (25 cm). Too much lock at speed saturates the fronts and the car pushes. It does not spin.
* **Mid-corner.** Mild steady understeer that increases with speed (aero balance 42 % front vs 44 % static weight).
* **Corner exit.** Progressive throttle is required without TC.
* **Off-track.** Grass and gravel take most of the grip and add drag; kerbs add a ridge input to the suspension.

## Player lap review (2026-11-30) and assist rework (2026-12-03)
The first human lap (keyboard) found two real problems that the scripted drivers had hidden:
* **Full-throttle spins at 145–190 km/h** (3 of them). The old TC watched wheelspin only. In those spins the rear tyres were past their combined limit (wheelspin 8–12 % **plus** slip angle 7–8°) while TC still allowed 66–84 % torque. The earlier note that TC "contains" power oversteer was only true for a slow corner and was wrong in general.
* **Running wide at a 242 km/h corner entry.** This was overspeed for the corner, made worse by the keyboard trail-brake limiter cutting the brake key to 30 %.

Changes, all driver aids (the vehicle physics and car parameters are unchanged):
* TC and ABS now have Off/Low/Medium/High levels. TC is aware of combined grip and limits positive torque only.
* ABS Medium/High also watch combined grip.
* New braking assist (automatic corner braking).
* The 30 % trail-brake cap is removed.
* Steering assist has levels.

Results on the replayed incidents: `docs/ASSISTS.md`. Note: on corner exit the car still needs throttle discipline with TC Off/Low; that is intended.

## Known issues / next tuning
* ABS Medium now beats locked wheels (23.4 vs 23.6 m from 100 km/h). High trades ~0.6 m for steering grip, by design.
* **Possibly too much understeer at high speed** (r/r_neutral 0.52 at 252 km/h). Needs a review with human drivers before changing aero balance.
* **One human lap so far** (keyboard, 2026-11-30); it drove the assist rework. The setup changes it suggested (softer diff lock or anti-roll/aero balance, which in replay also reduced the spins) are still open. They need another human session before any physics parameter changes.
