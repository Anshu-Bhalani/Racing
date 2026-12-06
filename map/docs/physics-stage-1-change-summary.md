# Physics architecture — stage 1 change summary

## Updated existing files

- `engine/game-engine.js` — integrates the 120 Hz fixed-step clock, moves local drivetrain/movement and input smoothing into fixed updates, interpolates local vehicle pose and wheel rotation for rendering, and resets timing when the page or simulator view is inactive.
- `README.md` — documents the new architecture, per-car config location and test command.

## Added physics architecture

- `engine/physics/fixed-step-clock.js`
- `engine/physics/index.js`
- `engine/physics/vehicle-dynamics.js`
- `engine/physics/tyre-physics.js`
- `engine/physics/suspension.js`
- `engine/physics/powertrain.js`
- `engine/physics/braking.js`
- `engine/physics/aerodynamics.js`
- `engine/physics/collision-damage.js`
- `engine/physics/README.md`

## Added vehicle configurations

- `cars/ferrari/js/physics-config.js`
- `cars/porsche/js/physics-config.js`

Both configs use SI units and are marked as starting estimates for later calibration. Existing `cars/ferrari/js/config.js` and `cars/porsche/js/config.js` were left unchanged.

## Added verification files

- `tests/physics-architecture.test.mjs`
- `docs/physics-stage-1-test-report.md`

The added force-based system modules deliberately remain inactive interfaces. No new external physics library or build tool was introduced.
