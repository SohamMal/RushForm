# Driving Assists

Open the menu with **O** (or from the pause screen). Settings are saved in the browser.
Quick keys: **1** ABS, **2** TC, **3** gearbox, **4** steering assist, **5** braking assist (each cycles Off → Low → Medium → High).

Assists only change the driver's inputs and the engine and brake torque. The tyres, chassis, aero and powertrain physics are identical at every setting, with one exception: traction control on High (the Easy preset) gives more grip on grass and gravel, and its usage and stability cuts keep working there above 8 m/s, so beginners spin less. Asphalt grip never changes. While an assist is intervening, its HUD tag turns amber.

## Presets
| Preset | Braking assist | ABS | Traction control | Steering assist | Gearbox |
|---|---|---|---|---|---|
| **Easy** (default) | High | High | High | High | Auto |
| **Medium** | Low | Medium | Medium | Medium | Auto |
| **Pro** | Off | Off | Off | Off | Manual |

**On a phone** the gearbox is always automatic, steering assist is never below Low, and Pro is braking Off with ABS, traction control and steering at Medium (`src/mobile/phoneAssists.ts`).

**Auto rejoin** (`src/sim/autoRejoin.ts`, on by default, computer and phone): a car that has stood still for 5 seconds off the road or facing the wrong way is put back on the track where it is. In a race it waits for a gap. The lap in progress does not count. Driving away or Cancel stops the countdown; it never runs in the pit lane, before the start or after the finish.

## What each level does

**Braking assist** (`src/sim/brakingAssist.ts`)
* Adds brake, and lifts the throttle, when the car is faster than a safe speed for the corners ahead.
* The safe speed comes from a curvature-and-downforce profile of the circuit.
* It never steers, and it only acts when the car is on the track and pointing along it.

| Level | Profile grip | Tolerance before it brakes |
|---|---|---|
| Low | 100 % | 5 m/s (only catches big overspeed) |
| Medium | 92 % | 2.5 m/s |
| High | 85 % | 1 m/s |

**Anti-lock brakes** (`ABS_LEVELS` in `vehicle.ts`). Per-wheel brake-torque modulation.

| Level | Behaviour |
|---|---|
| Low | Lock-up only (braking slip > 18 %) |
| Medium | Slip 13 %, plus a combined-grip target φ 1.0 |
| High | Slip 10 %, plus a combined-grip target φ 0.8: keeps steering grip while braking, slightly longer straight-line stops |

The combined-grip target limits only the **braking share** of a tyre's grip: allowed φx = max(floor, √(φ² − φy²)), with a floor of 0.4 (High) and 0.5 (Medium). Cornering alone never releases the brakes. Before 2026-12-03 the whole φ was limited, so in a corner ABS dropped brake pressure to 10 % and the car could not brake while turning (`tests/trail_brake.test.ts`; at 200 km/h with steering, High went from 1.29 g to 1.78 g of braking with 2.1 g of cornering).

With ABS **Off**, full keyboard brake locks the fronts, and a locked tyre cannot steer. That is intended (Pro): modulate the brake, or use a gamepad trigger.

**ABS off with a keyboard.** A brake key is 100 % pedal. At high speed the downforce lets the fronts take it (5+ g from 300 km/h), but below about 220 km/h a held key locks them, and a locked tyre cannot steer. Tap or release the key to turn in, or use any ABS level. The game shows a hint when keyboard lock-ups last over 0.35 s with ABS off (2026-12-04).

**Traction control** (`TC_LEVELS` in `vehicle.ts`)
* It trims **positive engine torque only**; it never causes engine braking.

| Level | Behaviour |
|---|---|
| Low | Wheelspin only (driven slip > 14 %): the classic, simple TC |
| Medium | Also limits driven-tyre **combined** usage, φ = wheelspin + slip angle, at 0.85 (0.95 before the 740 kW engine). A rear tyre near its cornering limit lets go with little wheelspin, which plain wheelspin TC cannot see |
| High | φ 0.75 and slip 9 %, plus a stability term that cuts torque once the rear steps out more than 4° |

**Steering assist** (keyboard only, `src/input/keyboardShaper.ts`)
* Caps the road-wheel angle at roughly what the front tyres can use at the current speed, plus a margin. The tyres' capability comes from the car's own data (`estimateGrip`, 2026-12-04); before that it was a fixed estimate that capped the F1-grip car at about 60 % of its grip.
* The margin is 0.16 rad (Low), 0.10 rad (Medium) and 0.06 rad (High). A gamepad is never limited.
* At every level, Off included, the keyboard turn-in rate is capped at speed: holding a key for 0.4 s (0.5 s at 250 km/h) reaches the angle the tyres can use. A short tap at 270 km/h is under 1.5° of lock, so small corrections are possible (2026-12-04).

**Gearbox.** Auto shifts by rpm (hold the brake at rest for reverse). Manual uses E / Q.

## Evidence (from the player's 2026-11-30 lap)
Spin figures are with the 740 kW engine (2026-12-03). TC gains were raised for it: wheelspin gain 10 → 14, combined-usage gain 2.5 → 4, Medium φ 0.95 → 0.85. With 470 kW, Medium held the three spins to 7.7°, 8.0° and 6.1°.

The windows are saved in `tests/fixtures/player-lap-2026-11-30.json` and replayed in `tests/assists.test.ts`. A replay restores the recorded car state and feeds back the recorded inputs; it reproduced the recorded slides to within 0.3°.

| Incident | Off | Low | Medium | High |
|---|---|---|---|---|
| Full-throttle spin, 96 s, 182 km/h (peak sideslip, TC) | 53.9° | 33.8° | 9.1° | 7.0° |
| Full-throttle spin, 132 s, 145 km/h | 58.8° | 38.5° | 7.8° | 6.2° |
| Full-throttle spin, 220 s, 189 km/h | 89.6° | 63.6° | 5.2° | 4.7° |
| 242 km/h T1 entry, brake key held (furthest outside, braking assist) | 15.0 m (gravel) | 5.2 m | 5.2 m | 5.2 m (track edge 6.5 m) |

Cost: High TC adds 0.04 s to 0–100 km/h (2.54 s vs 2.50 s). High ABS stops in 24.0 m from 100 km/h vs 23.4 m on Medium.
