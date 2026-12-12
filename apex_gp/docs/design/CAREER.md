# Design: Career mode (2026-12-12, proposal, no code)

Status: proposal for the owner to approve. Nothing here is built.

## In plain words

Today there is a one-off Grand Prix weekend and a "Championship": a fixed calendar of rounds with points carried over
(`src/sim/race/championship.ts`, saved by the UI between page loads). Career mode is the same idea stretched over several
seasons: you join a team, the team's car and your own driver skills improve (or not) depending on results, contracts end,
better teams notice you, and the whole thing is saved so you can come back tomorrow.

## Scope

First version (what to build): single player; 3 to 10 seasons; one save slot (more later); the existing 10 fictional teams and
19 AI drivers (`roster.ts`); a calendar of the existing circuits (`TrackId`: monza, mexico, silverstone, sakhir, kestrel
and the Parco Reale layout); a team and driver progression; contracts and transfers once per season; browser storage.
Out of scope for v1: car development with an R&D tree, finances and sponsors, multiplayer careers, cloud saves, weather
forecasts and mid-season driver changes by AI.

## Data model

```ts
interface Career {
  version: 1;
  id: string;                    // random, one per save
  createdAt: number;             // Date, display only (never used by simulation)
  seed: number;                  // all random draws derive from seed + season + event index, so a reload cannot re-roll
  difficulty: Difficulty;
  penalties: PenaltyMode;
  season: number;                // 1-based
  player: { name: string; skill: PlayerSkill; team: string; contract: Contract; reputation: number };
  teams: TeamState[];            // car performance per team, budget
  drivers: DriverState[];        // rating, age/experience, team, contract (AI drivers move between teams)
  calendar: TrackId[];           // this season
  championship: Championship;    // the existing type, reused one per season
  history: SeasonSummary[];      // finished seasons: standings, who moved
}
interface Contract { team: string; endsSeason: number; role: 'first' | 'second'; }
interface PlayerSkill { pace: number; consistency: number; racecraft: number; }   // 0..1, shown to the player
interface TeamState { id: string; carPace: number; reliability: number; pitCrew: number; budget: number; }
interface DriverState { code: string; rating: number; team: string; contractEnds: number; }
```

Everything is plain JSON (as `Championship` is), so `sanitizeCareer(raw)` validates it like `sanitizeChampionship` does.

## How it extends what exists

- `Championship` (one season) is reused unchanged: a career holds the current season's `Championship` and a list of finished ones.
  `standings()`, `constructorStandings()`, `recordRound()` and `sanitizeChampionship()` keep working. New code: `startSeason(career)`,
  `finishSeason(career)` which runs the off-season (progression, contracts, transfers) and returns the next `Career`.
- `roster.ts` currently has fixed ratings. Career overlays `DriverState.rating` and `TeamState.carPace`, and the AI skill
  function (`skillFor`) takes the overlay: carPace scales AI pace so a weak team's drivers are slower regardless of rating.
  Today the player always drives the same car; to show team differences the player's car needs a performance modifier
  (power or downforce scale), which touches the vehicle parameter path. Open question 2.
- `weekend.ts`: each round builds a `WeekendSettings` from the career (laps, opponents = field size, difficulty,
  penalties). Qualifying (see `QUALIFYING.md`) feeds the grid.
- `stewards.ts` penalties already exist; career adds a "super-licence points" idea only if wanted (open question 5).
- Pit and strategy systems under development are used as they are; career adds nothing there.
- Storage: `localStorage` key `rushform.career.v1` (the same pattern as `rushform.v4.*` keys). A page reload is part
  of normal play (changing track reloads the page, see `championship.ts` header), so the career must be saveable at every
  stable point: before each round, after each result.

## Progression rules (proposal, to be tuned with tests)

- After each round: player skill moves by small amounts from results versus expectation (finishing above the car's expected
  place raises racecraft, clean laps raise consistency, best lap versus AI reference lap raises pace). Cap +-0.02 per round.
- End of season: team budget from constructors' position; carPace of each team changes by budget rank plus a seeded
  random term; drivers age (rating drifts toward a peak) and contracts expire.
- Transfers: every driver whose contract ends enters a pool; teams pick in order of constructors' standings
  (worst picks first, as in "reverse order") with the player making offers' choices by reputation. Deterministic from the seed.

## Systems and files to add

`src/sim/career/career.ts` (pure data and rules), `progression.ts`, `transfers.ts`, `store.ts` (the only file touching storage),
`src/ui/careerUi.ts` (menus: new career, team choice, calendar, standings, off-season report). Tests next to the existing ones.

## Open questions for the owner

1. Is "pick a team" at the start the premise, or always start with the bottom team and earn the way up?
2. Should the player's car really differ between teams? It is the most visible reward but requires a car performance
   modifier and balance testing; alternative: only AI cars differ.
3. How many seasons and rounds per season (calendar of 5 circuits only today)? Round length (laps) defaults?
4. One save or several? Export/import of the save as a file (safe against cleared browser storage)?
5. Licence points or reputation as a second currency, or only results?
6. Are driver rating changes visible to the player (numbers) or hidden (only commentary)?
7. Should an AI team ever replace a driver mid-season?

## Build order and test plan

1. Types, `sanitizeCareer`, `newCareer(seed)`; tests: round trip JSON, rejects bad data, same seed gives the same career.
2. Season loop around `Championship`: `startSeason`, `recordRound`, `finishSeason`; tests: a 5-round season with fixed results
   gives the expected standings, bad input leaves the career unchanged, season counter increments.
3. Progression functions as pure maths with property tests (bounds respected, deterministic by seed, monotone in
   results).
4. Transfers; tests: no team has more or fewer than two drivers, every driver has exactly one team, the same seed gives the same moves.
5. Store (`store.ts`) with versioning and migration stub; tests with a fake storage object, quota-exceeded handling.
6. AI and car overlays wired into `skillFor` and the player car; regression test that a career with all teams equal reproduces today's race results exactly (golden-file).
7. UI and a Playwright smoke test of: new career, one race round with autopilot, reload, resume.

Risks: it must not slow the game down: all career maths happens between rounds, none in the frame loop. The save file
is small (a few kB). The race systems session's changes to `weekend.ts` or `roster.ts` would conflict: start step 6 only after
that lands.
