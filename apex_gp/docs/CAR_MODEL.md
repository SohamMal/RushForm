# AGP-26 car model (v0.1)

The player car is an **original design authored in code**: `src/render/car/`. It replaces the M1 interim model. Owner decision 2026-12-03 (see `ASSET_POLICY.md`).

## Design basis
* **Proportions:** public 2022-era F1 technical-regulation envelopes, matched to the simulated car in `src/content/cars/agp26.json`. That means a 3.60 m wheelbase, 2.0 m overall width, about 5.6 m length, 18-inch wheels (0.72 m tyres) with wheel covers, the halo, a ground-effect floor with a diffuser, a four-element front wing, a spoon-shaped rear wing with beam wing, and front-wheel winglets.
* **Shapes:** this project's own. Reference models were only looked at for general proportions (`ASSET_POLICY.md`). No mesh, texture or team-specific feature was traced or copied.
* **Livery:** original "Apex GP" team in navy and lime, race number 26, invented wordmarks ("APEX", "APEX GP", "KESTREL ENGINEERING"). No real sponsors, teams or tyre brands appear.

## Code
| File | Role |
|---|---|
| `geom.ts` | Builders: `loft` (smooth body through key sections, monotone-cubic, with UVs), `wing` (inverted airfoil swept along a spline; tips can roll into endplates), `floorPlate`, `plate`, `strut`, `latheZ`, `mirrorZ` |
| `materials.ts` | Clear-coated paint, carbon weave (canvas), rubber with a compound-band sidewall, and the livery painted in loft UV space (u along the car, v around each section) |
| `agp26Model.ts` | The car: survival cell and nose, airbox, cockpit and driver, halo, sidepods with undercut, floor, plank, edge and diffuser, wings, suspension, wheels |
| `../carView.ts` | Merges the static body into one mesh per material, attaches wheels to the simulated steer and spin transforms, and keeps the GLB override hook |

## Budget
About **132k triangles** (limit 150k), about 20 body draw calls after merging, plus the wheel parts. There are no LODs yet; LOD1/LOD2 are needed for M4 opponents.

## Viewing it
`showroom.html` is a development-only page that is not included in the production build. Run the dev server and open `/showroom.html?az=30&el=10&dist=6.5`. The parameters are `az`/`el` in degrees (az 0 = front), `dist` and `tx`/`ty` in metres, `fov`, and `steer` in radians for the front wheels.

## Known gaps (v0.1)
* Suspension is static geometry. It does not follow wheel travel or steering.
* Cockpit interior, steering wheel and mirror reflections are not modelled.
* Sidepods have a letterbox inlet, undercut, downwash ramp and louvres; the inlet has no internal radiator detail and the pod-to-chassis join has no fillet. The rear wing is a spoon mainplane with rolled endplates and a slotted DRS flap, but the flap does not open (no DRS animation) and there are no endplate louvres. The front wing is a 4-element slotted stack with tip roll-ups, but has no visible adjuster or nose-to-wing fairings. The floor edge is simplified. There are no tyre-wear or dirt effects.
* There are no LODs and no GLB export. If needed, the model can be exported once it is final.
* Accepted by the owner on 2026-12-03 ("car is ok now"); the gaps above are parked, not scheduled.
