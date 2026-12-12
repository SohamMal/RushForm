# Design: Career mode (2026-12-12, proposal, no code)

Status: proposal, owner's answers to the open questions added 2026-12-12 (see "Owner decisions"). Nothing here is built.

## Owner decisions (2026-12-12)

1. **Entry:** the career starts with a junior series of 3 races; all three count equally toward the offer. First the player chooses a
   driver academy. Performance in the series decides the offer: the very bottom team or a low-midfield team. The player accepts
   or rejects it. The player gets up to 3 offers; if all are rejected the player must race the junior series again.
   Academies are equal in strength, but each has a sister team, as in real F1 (a Red Bull-style academy leads to a Toro
   Rosso-style team, a Mercedes-style one to a Williams-style team): the academy's sister team is always among the offers.
2. **Cars differ by team** for the player too. This needs a car performance modifier plus balance tests; it is no longer optional.
3. **Calendar:** at least 10 real F1 circuits for career (original names where branding is a risk, as with "Parco Reale").
   Only 5 exist today, so about 5 more are needed. The choice of which circuits is left to the designer (see below).
4. **One save slot** for now, no login, no server.
5. **Licence points** are in, as a second currency next to reputation.
6. **Driver ratings are visible** to the player as numbers.
7. **Driver replacement is scenario based**: the game scripts it (injury, sacking, retirement, a rookie arriving). The player
   cannot replace drivers. AI teams do not make free replacements.
8. **Seasons continue as long as the player wants** (no fixed end). **Laps per round are the player's choice, 5 to 20.**

## Designer choices (owner said "your choice", 2026-12-12)

- **Flat-only means:** the vehicle sim treats the ground as flat (no hills or banking). Circuits with big height changes would
  drive wrongly, so v1 uses circuits that are nearly flat in real life. Hilly ones (Spa, Austria, COTA, Interlagos, Suzuka's
  crossover) wait for the elevation project.
- **The 10 circuits:** the 4 existing real ones (Parco Reale = Monza, Valle Alto = Mexico, Ashby Fields = Silverstone,
  Sahra International = Sakhir; Kestrel Park is the test track and stays out) plus 6 new flat candidates: Melbourne, Montreal,
  Abu Dhabi, Baku, Shanghai, Lusail (spare: Las Vegas, Singapore). Final pick by track data quality. Original names where
  branding is a risk.
- **Licence points are penalty points, as in real F1:** stewards penalties from `stewards.ts` add points (typed values, for
  example 1 for track limits repeated, 2 for a collision with blame, 3 for an unsafe release). Points expire after 12 rounds.
  Reaching 12 within that window means a one-round ban: the round is skipped (the AI result stands in) and the points reset
  to a lower value. High points also lower the team's view of the player (reputation).
- **Save mechanism (no servers, no accounts):**
  1. Autosave to `localStorage` at every stable point (before each round, after each result, after offers, end of season).
  2. Write to two keys alternately (`rushform.career.v1.a` and `.b`, each with a sequence number and checksum); load the newest
     valid one, so a crash during a write cannot destroy the career.
  3. Ask the browser for persistent storage (`navigator.storage.persist()`) so it is not cleared under pressure.
  4. "Export save" and "Import save" as a small `.json` file (versioned, checksummed, sanitised on import by `sanitizeCareer`).
     The menu reminds the player to export at the end of each season. This is the only protection against the player
     clearing site data or changing browser.
  5. Show "last saved" in the career menu. No cloud, no login.
- **Long careers:** with no end, finished seasons are stored as compact summaries only (standings and moves), and AI drivers
  age and retire while seeded rookies arrive, so the grid never runs out.

Consequences for the sections below: the earlier "no licence points", "5 circuits" and "no mid-season changes" assumptions
are replaced by these answers.

## In plain words

Today there is a one-off Grand Prix weekend and a "Championship": a fixed calendar of rounds with points carried over
(`src/sim/race/championship.ts`, saved by the UI between page loads). Career mode is the same idea stretched over several
seasons: you join a team, the team's car and your own driver skills improve (or not) depending on results, contracts end,
better teams notice you, and the whole thing is saved so you can come back tomorrow.

## Scope

First version (what to build): single player; a junior series (about 3 races, academy choice) that leads to a first team offer;
then 3 to 10 F1 seasons; one save slot; the existing 10 fictional teams and 19 AI drivers (`roster.ts`) with visible driver
ratings; a calendar of at least 10 real circuits (`TrackId`: monza, mexico, silverstone, sakhir, kestrel and the Parco Reale
layout today, plus about 5 new ones); team and driver progression; team-dependent player car performance; licence points
and reputation; contracts, offers and transfers once per season; browser storage.
Out of scope for v1: car development with an R&D tree, finances and sponsors, multiplayer careers, cloud saves, weather
forecasts.

## Data model

```ts
interface Career {
  version: 1;
  id: string;                    // random, one per save
  createdAt: number;             // Date, display only (never used by simulation)
  seed: number;                  // all random draws derive from seed + season + event index, so a reload cannot re-roll
  difficulty: Difficulty;
  penalties: PenaltyMode;
  stage: 'academy' | 'junior' | 'offer' | 'f1';   // where the career is; junior series happens before any F1 team
  academy?: string;              // chosen driver academy (junior series, before the offer)
  junior?: { races: Championship; offer?: { team: string; accepted?: boolean } };
  season: number;                // 1-based F1 season (0 while in the junior stage)
  player: { name: string; skill: PlayerSkill; team: string; contract: Contract; reputation: number; licencePoints: number };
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

All of the original questions are answered (owner answers plus designer choices, see "Owner decisions" and "Designer
choices"). Remaining items to confirm when building:

1. Which fictional team is each academy's sister team (needs the `roster.ts` list; the mapping is data, not code).
2. The list of scripted driver-change scenarios (injury, sacking, retirement, a rookie arriving): content to write.
3. Numbers for licence points (thresholds below are a first guess, to tune with tests).
4. Which 5 extra circuits, and a look at TUMFTM track data for each (a licence and quality check per track, as before).

## Build order and test plan

1. Types, `sanitizeCareer`, `newCareer(seed)`; tests: round trip JSON, rejects bad data, same seed gives the same career.
1b. Junior stage: academy choice, a 3-race junior `Championship`, offer generation from results (bottom or low-midfield team),
   accept/reject; tests: same seed gives the same offer, reject rule works, good results give a better offer than bad ones.
2. Season loop around `Championship`: `startSeason`, `recordRound`, `finishSeason`; tests: a 5-round season with fixed results
   gives the expected standings, bad input leaves the career unchanged, season counter increments.
3. Progression functions as pure maths with property tests (bounds respected, deterministic by seed, monotone in
   results).
4. Transfers; tests: no team has more or fewer than two drivers, every driver has exactly one team, the same seed gives the same moves.
5. Store (`store.ts`) with versioning and migration stub; tests with a fake storage object, quota-exceeded handling.
6. AI and car overlays wired into `skillFor` and the player car; regression test that a career with all teams equal reproduces today's race results exactly (golden-file).
7. UI and a Playwright smoke test of: new career, one race round with autopilot, reload, resume.

Step 6 is now mandatory (cars differ by team) and is the riskiest: matched, one-variable balance tests per team are needed.
Adding about 5 circuits is its own project (track data, dressing, perf check per track) and can run in parallel.

Risks: it must not slow the game down: all career maths happens between rounds, none in the frame loop. The save file
is small (a few kB). The race systems session's changes to `weekend.ts` or `roster.ts` would conflict: start step 6 only after
that lands.

## Circuits (added 2026-12-12)

18 race circuits: the original four (Championship mode keeps them as its classic tour) plus 14 from TUMFTM (LGPL-3.0, original
names): Lakeshore Park, Ile Verte, Marina Crown, Jade Gate, Rimba, Kiefernwald Ring, Seaside Autodrom, Danube Valley, Costa
Dorada, Duinen, Lone Pine, Bela Vista, Alpenblick Ring, Ardennes Forest. The owner asked for all possible, so hilly ones
are included, **driven flat** (no hills or banking; Spa, Austin, Interlagos, Zandvoort and Spielberg feel different from real).
Not included: Suzuka (the track crosses itself; the track model cannot handle that). Not an F1 venue: IMS, Brands Hatch,
Norisring, Nuerburgring, Oschersleben, Moscow Raceway. Baku, Lusail, Las Vegas and Singapore are not in the database.
Known AI limit: at Expert difficulty the fastest driver (pace 1.03) hits the wall repeatedly on Spa and Zandvoort.

## Team cars (built 2026-12-12)

A team's `carPace` (0..1) becomes four multipliers on the shared car (`src/sim/vehicle/carSpec.ts`): engine torque, downforce,
drag and tyre grip. `carPace` 0.72 (RUSHFORM at the start) is the neutral spec, which changes no number at all (x * 1 is exact;
a test checks a run bit for bit, and every existing golden and replay test passes unchanged).

- **Player and AI cars:** every car in a career F1 round gets its team's spec (`RaceConfig.teamSpecs`). The AI scales its corner
  speeds with `specCornerFactor` (square root of grip, plus a little for downforce) so a faster car is also faster in corners and
  a slower one does not overshoot them. The junior series uses the standard car for everyone.
- **Qualifying:** AI qualifying times (no simulated session) are scaled by `lapFractionFor(carPace)`.
- **Calibration (one variable, solo AI lap at pace 0.9, `tools/car-spec-laps.ts`):** the bottom starting car (0.485) is 1.2 to 1.5 %
  slower than the reference and the top one (0.905) 1.1 to 1.7 % faster, so about 2.3 to 3.2 % from worst to best
  (Monza, Silverstone, Sakhir, Mexico), with no offs. First slopes (x2.2) gave 4 to 5 %, which with the driver spread was too much.
  Power is the biggest single part on these circuits; grip and downforce matter only because the AI now uses them in corners.
- **Not done:** pit-crew speed and reliability per team (stored in `TeamState`, not used yet), team liveries on the player's car,
  a human-driver check that the slowest team's car still feels drivable (the AI laps are clean; a person has not driven it).
