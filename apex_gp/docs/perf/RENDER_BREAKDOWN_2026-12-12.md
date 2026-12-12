# Render cost breakdown, feature/pit-lane (2026-12-12)

Method: `PERF_BREAKDOWN=1 BREAKDOWN_GROUPS='a|b' npx playwright test e2e/perf-breakdown.spec.ts` (`MODE=list` prints what is in
the scene). Headless Edge, 1920x1080, Medium, dynamic resolution off, 20-car race. Each group is hidden and shown in ABBA
order inside one race (8 measured blocks of 240 frames), so machine drift and the race's own trend hit both sides equally.
The numbers are what the frame gains when the group is hidden: an upper bound on what optimising it can give. Two repeats each.

| Group | frame ms saved (2 runs) | render CPU saved | draw calls | triangles per frame |
|---|---|---|---|---|
| Whole track scenery | 5.7, 5.6 | 3.7, 3.4 ms | -115, -90 | 3.6 M -> 1.1 M (-2.4 M) |
| Sun shadows (3 cascades) | 2.9, 3.4 | 1.8, 1.8 ms | -80, -105 | 3.5 M -> 1.3 M (-2.2 M) |
| Player's car (1 car) | 3.1, 2.6 | 2.2, 1.6 ms | -130, -90 | -0.5 M |
| 19 opponent cars | 3.5, 1.7 | 1.3, 0.9 ms | -160, -130 | -0.5 to -0.8 M |

The frame is about 18.5 ms. The four groups overlap (shadows draw the scenery and the cars), so they do not add up. The rest of
the frame (about 5 to 6 ms) is the fixed cost of the screen: post-processing, MSAA, sky and fill rate at 1080p.

Smaller pieces of the track, from the first pass (one run each, within the noise of about 2 ms): trees 1.9 ms (-1.5 M triangles),
grandstands and crowd 0.9, trackside objects 1.9 (but its draw calls rose, so noise), pit lane 0.7, ground AO and wear strips none,
forest backdrop about 1.

## Levels of detail are not the lever
Same race, same code, only the opponents' level-of-detail switch distances changed (`?lodd=a,b`, default 22 and 70 m), 2 runs each:

| Variant | frame p50 ms | CPU total ms | draw calls | triangles |
|---|---|---|---|---|
| default (22, 70) | 18.8, 18.2 | 18.0, 17.1 | 378, 395 | 3.8 M |
| every opponent on the lowest level | 18.8, 17.6 | 18.0, 16.7 | 324, 321 | 3.7 M |
| switch at 8 and 40 m | 23.7 (drifted), 17.3 | 21.0, 16.5 | 322, 329 | 3.7 M |
| every opponent on the full model | 24.3, 24.5 | 22.9, 22.4 | 1625, 1867 | 5.8 to 6.4 M |

The existing levels already save about 5 ms against the full model. Pushing opponents further down saves nothing measurable.

## What it means
1. The player's single car costs as much as all 19 opponents together (about 100 draw calls on the full model).
2. The track scenery and the shadows it casts are the biggest block, about 2.4 M triangles per frame, trees the largest part.
3. Opponents are already cheap; leave them.
4. A 126 ms stall appeared once, while hiding the forest groups; it did not reproduce in a repeat. The one-off 190 to 280 ms hitch
   from the baseline is still unexplained.
