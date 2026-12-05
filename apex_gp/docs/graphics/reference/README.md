# Graphics reference: F1 25 (Mexico), T-cam

`f1-25-mexico/1.webp` … `13.webp`: screenshots the owner sent on 2026-12-05 as the
look to aim for. **Reference only.** We copy the *qualities* (light, density, materials),
never assets, real sponsor branding, team liveries or the circuit's real signage.
Our track stays "Parco Reale" with fictional sponsors.

Compare against our current shots in `../phase1/` and `../phase2/`.

## What makes the reference look real

| Area | Reference (shot #) | Ours today |
|---|---|---|
| **Grandstands** | Huge, steep, tiered stands with dark stair aisles splitting them into blocks; steel roof canopies on columns; scaffold-like substructure visible underneath (1, 5, 7, 8, 13). | One long low curved wall-stand, no aisles, no roof, flat slab underneath (phase2/stand-foot-on). |
| **Crowd** | Thousands of individual small people, dense, mostly team colours (red/white/green), with flags waving above; reads as *noise* at distance, as *people* up close (1, 5, 8, 10). | Large coloured rectangles on a navy background; reads as seats, not people. |
| **Kerbs** | Red/white, short stripes, raised profile with a visible lip and shadow; wide flat painted run-off (white/orange/blue patterns) behind them; worn and tyre-marked (1, 2, 3, 5, 9). | Plain white edge line; no sawtooth kerb profile, no painted run-off. |
| **Grass** | Not one flat green: lighter dry patches, mowing variation, darker edges near walls, slight yellowing (2, 3, 4, 9). | Uniform saturated green texture. |
| **Trees** | Dense, tall, *varied* broadleaf + palms, irregular silhouettes, sunlight through gaps, layered depth (2, 3, 4, 10, 11). | Small round "lollipop" and cone trees in a single row. |
| **Barriers** | Tall wall with continuous sponsor boards, debris fence on curved posts above it, gaps for marshals (2, 3, 4, 6, 10). | Low boards + straight chain fence; posts thin and too regular. |
| **Trackside clutter** | Chevron boards on corner exits, bollards, marshal posts, tents, cranes, giant TV screens, light towers, bridges over the track, gantry banners (2, 6, 7, 9, 12). | Start gantry and boards only. |
| **Asphalt** | Rubbered racing line, braking marks, darker patches, subtle sheen in sun (1, 5, 13). | Done in Phase 1 + track wear; close. |
| **Light** | Warm low sun, crisp long car shadows, soft haze far away, slightly desaturated colours (6, 7, 9, 13). | Phase 1 fixed most of it; shadows still softer/less contrasty. |

## Proposed work, with web budget in mind

All changes are measured on the Radeon 860M with the ABBA perf test before they stay.

**Phase 3 – trees** (`src/render/track/trees.ts`, `scenery.ts`)
- Taller, irregular broadleaf crowns + a palm type; 3–4 size classes; clumps, not rows.
- Two-layer depth: instanced 3D trees near the track, impostor cards / skyline strip far away.
- Budget: one instanced draw call per tree type; impostors beyond ~150 m.

**Phase 4 – trackside** (new files in `src/render/track/`)
1. **Kerbs**: real sawtooth/raised kerb mesh with red/white stripes, normal-mapped lip, wear; painted run-off zones behind them.
2. **Grandstands**: modular tiered stand (block + aisle + roof canopy + truss underneath), placed in sections, so a stand looks like the reference instead of a wall.
3. **Crowd**: GPU-instanced people as tiny billboard cards from a small atlas (several poses and shirt colours), in team-colour mixes, with a cheap vertex "bob" so they move; flags on poles. Far stands fall back to a noise texture. Target: ~20–40k people in a single draw call.
4. **Barriers**: taller wall + debris fence on curved posts, boards continuous.
5. **Clutter**: chevron boards at corner exits, marshal posts, tents, light towers, a big screen, a bridge.
6. **Grass**: variation map (dry patches, mowing stripes, darker near walls).

Phase 5 (car materials) is unchanged.
