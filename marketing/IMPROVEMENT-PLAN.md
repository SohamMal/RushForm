# RUSHFORM improvement plan (from the marketing chat, 2026-12-18; revised 2026-12-18 after checking release/grand-prix)

Goal: more people come back the day after they first play, and more of them stay. Revenue follows from that.

## What the numbers say (CrazyGames, Basic Launch, about one day, all time)

| Metric | Result | Reading |
|---|---|---|
| Total plays | 663 | small sample, treat everything below as early |
| Avg. playtime | 3:50 | first-time CrazyGames visitors start in Practice, not a race, so most of this is likely practice laps |
| Day-1 retention | 1.99% | the weak spot: about 13 people came back the next day |
| Conversion | 71% | not benchmarked, do not over-read |
| CTR | 4.5% | not benchmarked, do not over-read |
| Revenue | EUR 0 | normal this early |

Not visible in the dashboard: ratings, comments, where players came from. Read those on the public game page before deciding.

Timing: CrazyGames is said to pause NEW submissions 21 Dec to 10 Jan, while live games can still be updated. Unconfirmed: check the developer portal before planning around it.

Wait one or two more days before judging retention: day-1 numbers on about 600 plays are noisy.

## What the live build already has (release/grand-prix)

Check this before building anything, so nothing is rebuilt:

- **First visit on CrazyGames goes straight to Practice** (`main.ts`, the `CRAZYGAMES && !seenGuide` branch), one click (the driving guide) from driving.
- **Championship saves between visits** in localStorage (`trackChoice.ts`), 4 to 18 rounds; the menu resumes it on the next round.
- **Practice keeps a best lap and a ghost car per circuit** (`practiceBest.ts`, `practiceGhost.ts`).
- **Result screens:** a championship race ends with "Championship standings →" and then "Next round". A single race ends with only **Main menu / Restart race** (`main.ts`, `showRaceResults`).
- **Defaults for a new race:** Medium difficulty, 9 opponents, grid from qualifying, 5 laps (`weekend.ts`).
- **"Coming soon" labels** on Career (main menu) and Formation lap (race settings) (`raceUi.ts`).

## Hypotheses to check (none of these is proven)

Ranked by how likely they are to move retention. Check each by playing the CrazyGames build cold, as a stranger would.

1. **A newcomer never gets from Practice to a race or the championship.** The return hooks exist (saved championship, practice best lap) but a first-time player lands in Practice and may never see them. Check what invites a player to race after a few practice laps, and how many clicks it takes to start a championship.
2. **The end of a single race leads nowhere.** Only "Main menu" and "Restart race" are offered. Candidate fix: add "Start a championship" and "Beat your best lap" as the obvious next actions.
3. **"Coming soon" items look unfinished.** Career and Formation lap show "Coming soon" to a newcomer. Cheap fix, a decision rather than a test: hide those rows in the CrazyGames build.
4. **Difficulty.** The owner's recorded races (P20, Hard) were a custom setup. Defaults are Medium with qualifying. Check where a newcomer usually qualifies and finishes; if near the back, consider an easier first race.
5. **Saving on CrazyGames.** Progress lives only in localStorage. CrazyGames offers an SDK data module that may persist better inside their iframe. Check how both behave before building more progress features (not yet verified).
6. **Mobile and low-end hardware.** Confirm the game starts on Low and stays smooth on an integrated GPU (a standing owner requirement), and what a phone visitor sees.
7. **Sound and feel.** Overtakes, contact and pit stops are silent moments in the recordings. Engine sound work sits on the unmerged `feature/engine-sound` branch; decide whether it joins this work or stays a separate job.
8. **A new return hook: daily challenge.** Same circuit and grid for everyone, one attempt shown on a small local board. The only truly new hook, and bigger work, so it comes after the cheap fixes.

## Suggested order

1. Read the CrazyGames page: ratings, comments, any repeated complaint. This beats every guess above.
2. Play the live build as a newcomer and write down every point where you would quit (hypotheses 1 to 4).
3. **Update A (cheap quit points, one bundle):** path from Practice to a race or championship, single-race end screen buttons, hide "Coming soon" rows, easier first race if needed. Show concepts for any visual change first.
4. **Update B (return hook):** daily challenge, or better use of the existing championship save, depending on what step 2 shows.
5. Ship each update to the live CrazyGames game, then compare day-1 retention before and after on the same dashboard.

## Owner ideas added 2026-12-18 (after Update A was built)

- **Features players never find.** The owner sees that new players never find the assists, cameras, rear view and similar options, so they only play the default setup. Today these hide behind keys (O assists, C camera, V rear view, H shortcuts) named once in the first-lap guide. Candidate fix: short hints at the right moment (for example "Press C for cockpit view" on the first straight, "Struggling in corners? O for assists" after an off-track), and Camera/Assists buttons in the pause menu. Cheap, and it fits the retention goal. Concept first. Proposed as **Update B**, before the return hook.
- **Story mode.** The player is a junior driver, and the story unfolds with drama, like the story modes of the big racing games. The base already exists on `feature/career`: academy, junior series, team offers, seasons, licence points, per-team cars, one save slot. What's missing is the story layer: named characters (a rival, a team boss, an engineer), scripted moments between races (messages, choices, a rival's crash, a contract twist), and stakes tied to results. A large job and a new version (career is 5.0.0-dev). Needs a written story outline approved before code. Proposed as **Update C / version 5**.
- **New tracks.** The live build already has about 19 circuits. More circuits help players who stay, not first-time players who never leave the first circuit. Lower priority for retention: fold into story mode (a new venue as a story beat) or after it.

## Rules from the owner (keep these)

- Visual changes: show a mockup or concept and get approval first. Look is F1-like, never an exact copy.
- Must run on normal hardware: start on Low on an integrated GPU.
- Verify before claiming: matched, one-variable comparisons before saying a change helped.
- Changes go on the release branch used for the CrazyGames build (release/grand-prix), not on a side branch that was never submitted.
- The per-circuit scenery (commit 729f600) is on main but not on release/grand-prix. Keep it out of Updates A and B unless the owner decides otherwise, so it does not muddy the retention comparison.
- Do not post or publish anything without asking.

## How to measure each change

- About 13 returning players a day is too few to tie a retention change to one small fix. Ship the cheap fixes as one bundle (Update A) and the return hook as a second (Update B), and treat results as a rough signal, not proof.
- Compare the same metrics: plays, avg. playtime, day-1 retention.
- Give each update at least two to three days of traffic before judging. The window to 10 Jan fits only a handful of updates.

## Prompt to paste in the other chat

> I am improving RUSHFORM (browser racing game, live on CrazyGames). The first day's numbers: 663 plays, average playtime 3:50, day-1 retention 1.99% (about 13 returning players). Read marketing/IMPROVEMENT-PLAN.md, especially "What the live build already has", so nothing is rebuilt. Play the CrazyGames build as a new player first (it starts in Practice), list where you would quit, then propose the smallest fixes as Update A (cheap quit points, one bundle) and Update B (return hook). Show concepts for anything visual before building. Work on release/grand-prix and leave the main-only scenery out.
