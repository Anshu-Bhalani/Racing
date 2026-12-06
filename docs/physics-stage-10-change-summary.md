# Physics Stage 10 — AI Racing Opponents: Change Summary

## Added

- `engine/ai-racing.js`: isolated single-player AI field, route sampling, curvature estimation, inside-apex line bias, look-ahead/pure-pursuit steering, braking preview, configured speed ceilings, gear selection, rain/grip adaptation, traffic awareness, overtaking lane choice, safe following, defensive line holding, off-road recovery, seeded mistakes/spin recovery, lap-distance completion and standings.
- `tests/ai-racing.test.mjs`: deterministic automated coverage for AI field creation, grid slots, 0–6 opponent counts, difficulty calibration, acceleration/braking/gear selection, short and long route following, wet grip, overtaking, safe following, racing-line bias, braking into corners, defensive behaviour, off-road recovery, finish order, mistakes/spin recovery, multiplayer separation and UI wiring.
- Solo setup controls in `ui/js/markup.js` for 0–6 opponents and Easy/Normal/Hard/Professional difficulty.

## Updated

- `engine/game-engine.js`: creates an AI field for every single-player generated-circuit mode; starts timed-mode opponents on the solo green light and starts Free Drive opponents immediately; advances them in the existing fixed-step loop; renders opponents by cloning the already-loaded active vehicle hierarchy; interpolates AI position/heading/wheel rotation; shows live player position in timed sessions; and removes AI visuals/state when the generated circuit or solo session is cleared.
- `README.md`: documents Stage 10 architecture and run instructions.

## Behaviour and compatibility

- AI route following consumes `soloRaceGeometry`, derived from the current generated circuit's actual `roadAlignment`/centreline and cumulative distance. No fixed circuit waypoint array, generated-track recipe change, track seed change, or layout-fingerprint change was introduced.
- Vehicle speed ceilings and gear selection are derived from the selected car's own configured gearbox ratios, final drive, redline and wheel radius. Difficulty changes driving quality and consistency, not the configured top-speed ceiling.
- Opponents use the selected player's already-loaded vehicle model/configuration. `Object3D.clone(true)` reuses existing geometry and avoids extra GLB downloads/parses; wheels are rebound by their existing pivot names and front-wheel identity.
- The AI uses a reduced fixed-step kinematic route-following integrator for stable performance with up to six distant opponents. The player continues to use the full four-wheel physics solver. AI vehicles are marked non-collidable and are not added to multiplayer or network snapshots.
- Free Drive uses a continuous AI field so opponents keep circulating rather than stopping after a finite race distance. The 0–6 count selector remains editable in every solo mode; AI difficulty is disabled only when the count is zero.
- Existing multiplayer modules, multiplayer race-position tracking, traffic-light/grid-lock logic, minimap, generated-track logic and car-side files are unchanged.

## Verification

See `physics-stage-10-test-report.md` for automated results and limitations.
