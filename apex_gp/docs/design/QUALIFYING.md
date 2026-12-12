# Design: Qualifying Q1 / Q2 / Q3 (2026-12-12, proposal, no code)

Status: proposal for the owner to approve. Nothing here is built.

## In plain words

Today "qualifying" is one session: you drive a fixed number of timed laps (`QUALI_LAPS` in `src/main.ts`), the best valid
lap is your time, the AI times are computed from their measured solo pace plus a seeded random spread
(`qualifying()` in `src/sim/race/weekend.ts`), and the result sets the grid. This document proposes the real three-part
format: Q1 (everyone, slowest five knocked out), Q2 (fifteen, slowest five out), Q3 (ten, fight for pole), played with the
existing penalty modes (off, standard, strict), where strict also deletes laps that break track limits.

## Scope

In scope: a Q1/Q2/Q3 session for the player with a 20-car field; knock-out rules; AI lap times per session that
fall and rise with track evolution, tyres and traffic; the player's laps judged by the penalty mode; a result screen after
each part; the final grid; grid penalties carried into the race. Out of scope for the first version: AI cars physically on
track during qualifying (the AI keeps using the measured-time model, see "Open questions"), rain-affected sessions,
red flags, sprint formats.

## Format

| Part | Cars at start | Knocked out | Length (default) |
|---|---|---|---|
| Q1 | field size N (up to 20) | slowest 5 (positions N-4..N) | 12 min, or 3 timed laps for "short" |
| Q2 | 15 | slowest 5 (11..15) | 10 min or 3 timed laps |
| Q3 | 10 | none, sets grid 1..10 | 8 min or 3 timed laps |

Fields smaller than 20 (the weekend menu allows 4, 6, 10, 20 cars): knock out `round(N/4)` per part, minimum one, and skip
Q2/Q3 when fewer than 8 cars. Drivers knocked out keep the grid slot of their last session time (11..15 sorted by Q2
time, 16..20 by Q1 time). Session length is time-based in the real thing; for a browser game the owner should choose
either "N timed laps" (simple, what exists) or a countdown clock (more tension). Proposal: countdown clock with a
lap cap, default "short".

## Rules per penalty mode

| Mode | Lap that leaves the track (all four wheels outside the line) | Other |
|---|---|---|
| off | counts, no lap is ever deleted | no messages |
| standard | counts (matches today: `timing.invalid` only marks a *reset* or a gate skipped as invalid) | impeding another car on a flying lap gets a warning only |
| strict | deleted: lap time is struck, the screen says "LAP DELETED, track limits" (uses `Stewards` limits logic: all four wheels outside for `LIMITS_TIME` = 0.12 s) | three deletions in one part = the part's best lap is the only one left; impeding = 3 grid places |

Note: today `Timing.invalid` (src/sim/timing/timing.ts) already invalidates a lap on all-four-wheels-off, for every mode.
That is already "strict" behaviour. To make off and standard more forgiving, `Timing` needs to read the mode: a flag
`invalidateOnTrackLimits`. That is a one-line change but `Timing` is outside this proposal's no-code scope, so it is listed
in the build order.

## Data model

```ts
type QualiPart = 'Q1' | 'Q2' | 'Q3';
interface QualiSession {
  version: 1;
  trackId: TrackId;
  seed: number;                 // seeds every AI time, so a restart gives the same AI times
  mode: PenaltyMode;
  part: QualiPart;
  field: number[];              // entry indices still in this part
  best: Record<number, number>; // entry -> best valid lap time in this part (seconds)
  deleted: { entry: number; lap: number; reason: 'track-limits' | 'impeding' }[];
  eliminated: { entry: number; part: QualiPart; time: number }[];
  clock: number;                // seconds left in the part
}
interface QualiResult { entry: number; driver: Driver; time: number; part: QualiPart }  // existing, + part
```

Result of the whole session: `gridOrder` input = Q3 order, then Q2 eliminated by Q2 time, then Q1 eliminated by Q1 time.
`gridOrder('qualifying', ..., quali)` already takes an ordered `QualiResult[]`, so the race side does not change.

## Systems it uses

- `qualifying()` and `aiLapEstimate()` in `weekend.ts`: AI lap time for a driver at a pace. Extend with a per-part
  modifier: track evolution (about -0.4 s from Q1 to Q3 on a green track), tyre choice (Q1/Q2 soft or medium, Q3 soft), and
  a per-lap random spread already seeded.
- `Timing` (lap and sector validity, `completedLaps`) for the player's laps.
- `Stewards` and `PenaltyMode` for the rules above. `stewards.ts` is currently being edited by another session, so the
  qualifying rules should *import* the constants (`LIMITS_TIME`) and not edit that file.
- `main.ts` `startQualifying/endQualifying`: generalise to a part state machine.
- Modal UI (`modal.show`) for the three result tables; `raceUi.ts` for the session HUD.
- Weekend settings (`WeekendSettings.grid = 'qualifying'`) already routes to qualifying.

## Open questions for the owner

1. Time-based (clock) or lap-based sessions?
2. Should AI cars be physically visible on track during qualifying (costs frame time: 20 cars is the heaviest case in the
   performance baseline), or stay as computed times (current approach)? Recommendation: computed times plus 2 to 3 "ghost"
   AI cars passing at random, as a visual only.
3. Is a tyre choice per part wanted (soft in Q3 only)? It would reuse the strategy modal.
4. Should a player knocked out in Q1 or Q2 be allowed to watch the rest at 4x speed (skip), or go straight to the grid?
5. Strict: is "3 grid places for impeding" wanted, or only lap deletion?
6. Default for fields below 8 cars: single session (current behaviour)?

## Build order and test plan

1. `quali/format.ts` (pure): `knockOut(field, times, count)`, `partsFor(fieldSize)`, `finalGrid(parts)`. Tests: sizes 20, 10, 6,
   ties (equal time, earlier setter ahead), a car with no time (NaN) goes last (current behaviour), same seed twice gives the
   same grid.
2. AI times per part: `aiPartTime(driver, part, seed, trackId)` with evolution; tests: monotone improvement Q1 to Q3
   on average, determinism per seed, spread bounded.
3. Lap validity by mode: add `invalidateOnTrackLimits` to `Timing`; tests: off and standard keep a lap with all wheels off
   (but still invalid after a reset), strict deletes it, a lap that returns to the track within 0.12 s is kept.
4. Session state machine in `main.ts` (render-free logic in `quali/session.ts`): parts advance, clock, elimination, player
   eliminated. Tests with a fake clock.
5. UI: part header, eliminated list, lap-deleted flash, between-part table. Browser smoke test (Playwright) covering
   Q1 to Q3 on one track with autopilot laps.
6. Save: store nothing across reloads except the chosen settings (a session is minutes long). If a reload happens the
   session restarts from Q1.
7. Grid penalties from the previous race (carry-over) are a separate follow-up.

Risks: the `main.ts` session code is the area the race-systems session also edits; do step 4 only after that work lands.
