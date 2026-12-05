# AI drivers and the Grand Prix (v0.1, 2026-12-05)

## What the AI is

Every AI car is an ordinary `Simulation` with the **same car parameters, tyres and physics as the
player** (`src/sim/race/race.ts` creates one per car). The AI never moves a car. It only writes a
`DriverCommand` (steer, throttle, brake) every 2 ms step, as the keyboard or gamepad layer does for the
player. AI cars use the assists a player can also pick: auto gearbox, ABS Medium and TC Medium. They
don't use the braking or steering assists.

Layers (`src/sim/ai/`), following TECHNICAL_ARCHITECTURE.md:

| Layer | Where | What it does |
|---|---|---|
| 1. Racing line + speed profile | `aiLine.ts` | The minimum-curvature line used for the on-track racing-line display. Its own curvature feeds the same curvature + braking speed model as the braking assist. Shared by all cars and cached per (grip, brake) factor. |
| 2. Planner | `aiDriver.ts` | Target speed one reaction time ahead, scaled by per-section consistency noise. It gets slower when the car is off the ideal line in a corner, wide of its planned line, or at the steering limit. |
| 3. Controller | `aiDriver.ts` | Steering: pure pursuit plus yaw-damping and cross-track terms. Road-wheel angle is capped at the grip-limited path angle plus the tyre's peak slip, so the AI doesn't steer past the front tyres' peak. It countersteers and lifts on oversteer. Pedals: proportional, with a progressive throttle squeeze and a lift on wheelspin. |
| 4. Racecraft | `aiDriver.ts` `chooseLane` | A lane planner at 50 Hz scores offsets every 0.5 m across the track. Costs: distance from the line (more in corners), lateral effort, and slower cars ahead. A lane is forbidden if a car alongside is in it or between us and it (leave a car's width). Required side clearance grows in slow corners. Passing is mostly on straights and in braking zones. |
| 5. Situations | `aiDriver.ts`, `race.ts` | Hold on the grid, launch reaction time, recovery steering after a spin. A car stopped off track or facing the wrong way for 3 s rejoins at the track edge, and only when no car is close behind on that side. |

Following: a car never closes on a car in its lane (now, or in the lane it's moving to). Its speed cap
anticipates the car ahead braking, from that car's deceleration over 0.35 s. With wheels overlapping,
the car behind yields.

**Difficulty** (`roster.ts`) changes only the fraction of estimated grip used for cornering and braking
(pace), consistency (per-section speed variation) and launch reaction. It never changes the car. Each
fictional driver has a rating that spreads pace inside the difficulty's window:

| Difficulty | Pace window | Solo lap range (Parco Reale) |
|---|---|---|
| Easy | 0.74 – 0.82 | ~1:35.0 – 1:32.5 |
| Medium | 0.83 – 0.90 | ~1:31.7 – 1:29.6 |
| Hard | 0.90 – 0.97 | ~1:29.6 – 1:28.8 |
| Expert | 0.96 – 1.03 | ~1:28.9 – 1:27.8 |

## Measured behaviour (headless, deterministic, 500 Hz)

Solo laps, `tools/ai-lap.ts`, second timed lap, all clean (no offs, no barrier hits):

| Pace | 0.72 | 0.78 | 0.85 | 0.90 | 0.94 | 0.97 | 1.00 | 1.03 |
|---|---|---|---|---|---|---|---|---|
| Lap (s) | 95.862 | 93.296 | 91.056 | 89.648 | 89.112 | 88.762 | 88.064 | 87.818 |

Races, `tools/ai-race.ts` (10 cars, Medium, player car on an AI autopilot):
* 2-lap races, seeds 1/2/3: everyone classified, no barrier hits. Contacts above 3 m/s closing speed: 4, 3 and 1 per race. Most are in the first chicane on lap 1.
* Cost: ~30 µs per car per step headless, ~38 µs in the browser. With 10 cars that is ~3 ms of simulation per 60 FPS frame.
* `tests/ai.test.ts`: solo laps match the qualifying table to 0.15 s. Cars stay still on the grid until lights out. A 6-car, 2-lap race completes with full classification, no barrier hits and no contact above 6 m/s. Results are deterministic per seed. Car contact conserves momentum.

## Race rules (`src/sim/race/`)

* Grid: one car every 8 m, alternating sides, pole 40 m behind the line.
* Start: five red lights, one per second, then out after a random 0.4–2.6 s. Cars are held with 25 % brake until lights out, which stays below the auto gearbox's "hold brake at rest = reverse" threshold.
* Positions: by distance covered. Gaps: from the time the leader passed each 5 m of race distance.
* Chequered flag when the leader completes the distance. Every other car finishes at its next line crossing, so lapped cars finish a lap down.
* Points: 25-18-15-12-10-8-6-4-2-1. The fastest lap is shown but gets no point.
* Car contact (`contacts.ts`): each car is three circles. The response is a restitution + friction impulse, the same model as the barriers. There is no damage.
* The player's R key rejoins the track in a race, and resets to the grid in practice.

## Qualifying

The player runs an out lap and up to 3 timed laps (Enter ends the session early). The best valid lap
counts. **AI qualifying times are not simulated laps.** Each one is that driver's measured solo lap at
its pace (`AI_LAP_TABLE` in `weekend.ts`, re-checked by the tests) plus a seeded spread that grows as
consistency drops. Running every AI through a real session would have meant either waiting for it in
real time or simulating 10–20 cars for several minutes headless.

## Known gaps / next steps

* No AI engine sound yet: only the player's car is heard.
* No damage, penalties, blue flags, safety car, pit stops or tyre strategy (pits and tyres are M5).
* Racecraft has no defending, and there is still some lap-1 contact in the first chicane.
* Only Parco Reale has an AI lap table. A new track needs `tools/ai-lap.ts` run and its row added.
* A 20-car grid (19 opponents) starts and runs, but its frame cost was not measured; scaling the measured 10-car cost suggests ~6 ms of simulation per 60 FPS frame.
