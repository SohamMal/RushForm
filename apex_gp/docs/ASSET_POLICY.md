# Asset Policy

1. **Provenance or it does not ship.** Every non-code asset (model, texture, HDRI, sound, font) has an entry in `ASSET_CREDITS.md` with author, source URL or "original", licence, date added and any modifications.
2. **Allowed licences:** original work made for this project; CC0; CC-BY 4.0 (with attribution in `ASSET_CREDITS.md` and in-game credits). Anything else needs explicit written approval from the project owner.
3. **Forbidden:**
   * assets ripped from commercial games;
   * real team names, logos or liveries; sponsor marks; driver names or likenesses;
   * official circuit *branding*: real circuit names or logos in-game, F1/FIA marks, sponsor boards. **Owner decision 2026-12-03:** real circuit *layouts* (centreline geometry and widths) may be used when the geometry comes from openly licensed data credited in `ASSET_CREDITS.md`, and the circuit ships under an original in-game name. Code ids and docs may name the real venue for reference;
   * fonts without a web-embedding licence.
4. **Car model (M2 gate):**
   * an original car, either a GLB (Blender → glTF 2.0) or authored in code (`src/render/car/`), at the simulated car's dimensions (wheelbase 3.60 m, track 1.60/1.55 m, tyre radii 0.360/0.360 m, overall width 2.00 m; 2022-era F1 proportions since 2026-12-03);
   * separate wheel nodes named `wheel_FL`, `wheel_FR`, `wheel_RL`, `wheel_RR`, with each wheel's origin at its hub centre;
   * PBR materials (base colour, metallic-roughness, normal), body origin at the CG ground projection, +X forward, +Y up;
   * a LOD0 triangle budget of ≤ 150k for the player car, with LOD1/LOD2 for M4 opponents.
   * A GLB is registered in `src/content/visuals.json`; `CarView.tryLoadGlb` then replaces the code-authored model.
5. **Interim placeholders** must be labelled in-game and listed below as placeholders. M1's track art is interim.
6. **Production compression:** KTX2/Basis textures and Meshopt or Draco geometry, decided in M2 after measurement.

## Car source decision (owner, 2026-12-03, revised the same day): option (a), authored in-house
The car is **AGP-26, an original design authored in code** (`src/render/car/`, `docs/CAR_MODEL.md`). Option (b), an open-licensed download, was tried first and failed (below). Reference models may be *looked at* for general 2022-era proportions; no mesh, texture or team-specific design from them is traced, imported or copied, and none of their files enter the repo.

Selection criteria that applied to option (b) candidates:
- licence stated on the source page is CC0 or CC-BY 4.0 (not CC-BY-NC, -ND or "editorial use");
- a generic open-wheel / formula-style car, **not** a replica of a real F1 car, team or livery;
- clean enough topology to split into body + four wheel nodes, ≤ 150k triangles after cleanup;
- PBR textures, or geometry clean enough to retexture.

**Rejected after download (2026-12-03):** Sketchfab "Formula 1 2022 Car" by Luis Adrian V. (luis.adrian.designs3D), CC Attribution, https://sketchfab.com/3d-models/formula-1-2022-car-65dcd974798f4f03be5cdf4f79e228d8. The download contains only `source/Ferrari Mission Winnow.blend` (Blender 2.83): the object is named `ferrari.001`, and it references unpacked textures `Livery1_diff.png`, `Wheeldecal1_diff.png`, `Rightupperarm1_nmap.png` from a folder named `PACK TEXTURAS F1`. So it is a real team's car, and its part and texture naming suggests it was extracted from a commercial game. Fails rules 3 and 4. Also rejected: "Formula 1 Car Midpoly" (real sponsor marks in its livery).

**Visual reference only, never shipped or downloaded into the repo (owner, 2026-12-03):** Sketchfab "2026 Redbull RB22" by Tyler_Dave (https://sketchfab.com/3d-models/2026-redbull-rb22-0a3d24a58e0549d591a5a48c22eec383). Use it to judge 2026-era proportions and aero shapes in the viewer. It is rejected as a game asset because it reproduces a real team's car and livery, and its provenance (possible game rip) cannot be verified.

**Ruled out (2026-12-03):** using a ripped game model, even lightly modified, was raised and ruled out; rule 3 stands.
