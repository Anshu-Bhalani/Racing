# Physics Stage 7 — Changed File Summary

Stage 7 starts from the Stage 6 ZIP. The changes add impulse-based collision handling, component damage and safe damage feedback without changing the original car models or wheel-rig source files.

## Modified files

| File | Change |
|---|---|
| `engine/physics/collision-damage.js` | Replaced the placeholder with collision impulse resolution, contact episode tracking, impact severity, nine damage categories, wheel-specific faults, reset helpers and damage-effect outputs. Added a testable `resolveCollisionEvent()` orchestration function. |
| `engine/game-engine.js` | Connected collision events to corridor, swept track-component and multiplayer collisions. Removed fixed speed multipliers from collision paths. Added damage warnings, cloned front-lamp material handling, engine-smoke activation, vibration, per-wheel alignment response and reset integration. |
| `engine/physics/vehicle-dynamics.js` | Passes damage-derived suspension, alignment and grip modifiers into wheel dynamics. |
| `engine/physics/suspension.js` | Applies per-wheel damage multipliers to spring stiffness and damping. |
| `engine/physics/tyre-physics.js` | Applies per-wheel tyre-condition grip multipliers to the force limit. |
| `map/js/core/track-component-collision.js` | Retains swept collision detection and vertical filtering; returns impact contact metadata for impulse calculation. |
| `map/js/generation/random-track-generator.js` | Corridor boundary responses now include an inward normal and contact side so the engine can calculate an impact impulse. Track layout generation and the layout fingerprint are not changed. |
| `ui/js/markup.js` | Adds the collision damage warning element to the existing dashboard. |
| `ui/css/driving.css` | Styles the damage warning state. |
| `tests/physics-architecture.test.mjs` | Updates the architecture registry expectation for the now-active collision system. |

## Added files

- `tests/collision-damage.test.mjs` — 19 collision physics, damage, reset, swept-barrier, gantry-clearance and integration tests.
- `docs/physics-stage-7-test-report.md` — detailed validation report.
- `docs/physics-stage-7-change-summary.md` — this file.

## Preserved assets and behaviour

- 109 car-side model, texture and audio assets were compared to Stage 6 and remain byte-identical.
- `cars/ferrari/js/vehicle.js` and `cars/porsche/js/vehicle.js` are unchanged.
- Original GLB geometry, wheel mounts, steering pivots, rotation pivots, brake rotors and calipers are not edited.
- The model-specific four-player multiplayer collision polygons and swept checks remain in use.
- Remote vehicles remain network-driven.
- The raised traffic-light crossbar remains above the collision body's vertical range; ground-level gantry supports remain collidable.
- `resetCar()` clears all category and wheel damage, steering offsets, contact cooldown records, smoke visibility and cloned headlight materials, then restores normal power delivery through the cleared damage state.

## Test totals

- Automated regression tests: **91 passed, 0 failed**.
- JavaScript syntax checks: **38 passed, 0 failed**.
- Car-side asset comparisons: **109 unchanged**.
- Browser visual test: not completed; Chromium headless did not return the project DOM within the execution limit. See the test report for detail.
