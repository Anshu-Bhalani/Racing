# Physics Stage 10 — AI Racing Opponents: Test Report

## Result

- Full automated regression suite after the solo AI availability fix: **174 passed, 0 failed**.
- AI-specific suite after the solo-mode expansion: **18 passed, 0 failed**.
- JavaScript module syntax validation: see the follow-up report bundled at the project root for the current full-project count.
- Original car directory comparison against Stage 9: **118 files checked, 0 missing, 0 changed**.

## AI-specific coverage

| Area | Verification |
|---|---|
| Generated route integration | AI requires the active closed generated geometry and consumes route points/cumulative chainage |
| Starting grid | First-row opponents start alongside the player; later rows are staggered behind |
| Opponent count | 0–6 supported, including 1 and 5 |
| Difficulty | Easy/Normal/Hard/Professional alter reaction, lateral-G target, braking confidence, speed consistency and mistake frequency; configured speed ceiling remains unchanged |
| Speed and gearing | Acceleration, corner speed targets, braking, wheel speed and gear selection remain finite and within the selected vehicle's configured ratios |
| Short/long circuits | Route-following tests pass on short geometry and a 20 km-class generated-route fixture |
| Corner handling | Curvature-derived racing-line offset and braking before a tight corner are verified |
| Wet conditions | Rain intensity reduces available AI cornering grip and safe target speed |
| Overtaking | Slower traffic causes lane selection; the AI does not release the safe-following speed target until its current lateral offset clears the leading vehicle |
| Defensive driving | AI holds a predictable base line when another car approaches from behind |
| Traffic following | A slower player ahead causes a closing-speed/reaction-gap/braking-distance speed target and immediate collision-avoidance braking when needed |
| Recovery | Off-road position returns toward generated route centreline; seeded mistakes and spins enter recovery behaviour |
| Finish | AI completes configured lap distance, marks FINISHED and participates in local standings |
| Multiplayer isolation | AI field is stopped/removed with the solo session, is not added to network state, and is only stepped in open-world solo mode |
| Rendering integration | Opponents clone the already-loaded vehicle hierarchy, retain front wheel flags for steering pivots and are marked non-collidable |
| UI | AI count and all four difficulty values are present; count is editable in every solo mode and difficulty is disabled only when count is zero |

## Regression coverage

The complete test run includes the existing Stage 1–9 test files for physics timing, four-wheel tyre dynamics, suspension, powertrain, brakes/ABS/TC/LSD/stability, road surfaces/weather, collision/damage, telemetry/physics testing, and solo race timing/ghost storage, plus the new AI suite.

The Stage 9 `engine/race-positions.js`, multiplayer networking, minimap, and generated map source were not edited for this stage. All 118 files under `cars/` were byte-compared with the Stage 9 workspace and remained unchanged.

## Implementation notes and limitations

- AI route following is based on the actual generated closed centreline and cumulative chainage. The tests use short and 20 km-class generated-route fixtures to verify scale independence. The generator's track seed, layout recipe and layout fingerprint code were not changed.
- Opponents use the currently selected vehicle's configuration and clone its loaded GLB hierarchy. This avoids unnecessary model loading; mixed Ferrari/Porsche AI grids are not currently offered.
- To keep six opponents stable, AI uses a reduced fixed-step route-following integrator with curvature-aware steering and speed/braking controls. It does not run six extra copies of the player's full four-wheel force solver. The player continues to run the production physics model.
- AI opponents are non-collidable visual/race participants. They use traffic awareness, safe spacing, lane changes and braking to avoid the player and each other; a separate rigid-body collision response for AI opponents is not implemented.
- The AI count is editable in all solo modes. Timed modes start their AI field with the green light; Free Drive starts its AI immediately and marks the field continuous so opponents keep circulating instead of stopping after the selected lap count.
- The AI-specific suite now includes a continuous Free Drive test that runs beyond the nominal lap count, plus source-level checks for the editable 0–6 selector and mode-independent AI creation.
- The current automated environment verified module logic, state integration and syntax. A live visual browser session and in-game handling pass were not completed, so opponent placement, model orientation and real-time pacing should still be manually checked in the browser.

## Commands

```sh
node --test tests/*.test.mjs
find . -type f \( -name '*.js' -o -name '*.mjs' \) -print0 | while IFS= read -r -d '' f; do node --check "$f"; done
```
