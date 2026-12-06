# Physics stage 2 — change summary

## Implemented

- Replaced the direct scalar-speed/yaw movement model with a four-wheel force
  solver in `engine/physics/vehicle-dynamics.js`.
- Implemented per-wheel longitudinal slip ratio, lateral slip angle, tyre
  forces, grip capacity, friction-ellipse saturation, load sensitivity and
  relaxation in `engine/physics/tyre-physics.js`.
- Implemented per-wheel angular velocity integration, wheelspin detection and
  brake-induced wheel locking.
- Implemented per-wheel hydraulic brake torque distribution and front/rear
  brake bias in `engine/physics/braking.js`.
- Added a power-limited force adapter in `engine/physics/powertrain.js`; the
  established engine, clutch and gearbox logic remains the source of the force
  request.
- Integrated the solver into the existing 120 Hz update path in
  `engine/game-engine.js`. No second driving loop or duplicate control system
  was introduced.
- Extracted each wheel contact point from the active loaded GLB wheel rig after
  the model's existing alignment/scale setup. The solver uses these local
  positions for contact velocities and tyre-force yaw moments.
- Replaced shared wheel-spin rendering with four interpolated wheel rotation
  angles from individual wheel angular velocities.
- Added independent Ferrari AWD and Porsche RWD tyre/handling tuning values.
- Preserved track and multiplayer collision handling; remote vehicles continue
  to be positioned and animated from network snapshots.

## Updated files

- `engine/game-engine.js`
- `engine/physics/vehicle-dynamics.js`
- `engine/physics/tyre-physics.js`
- `engine/physics/braking.js`
- `engine/physics/powertrain.js`
- `engine/physics/index.js`
- `engine/physics/README.md`
- `cars/ferrari/js/physics-config.js`
- `cars/porsche/js/physics-config.js`
- `README.md`
- `tests/physics-architecture.test.mjs`

## Added files

- `tests/four-wheel-vehicle-dynamics.test.mjs`
- `docs/physics-stage-2-change-summary.md`
- `docs/physics-stage-2-test-report.md`

## Intentionally unchanged

- Ferrari and Porsche GLB models and wheel-rig source files
- Existing vehicle metadata `config.js` files
- Cockpit camera placement, audio manifests and sound assets
- UI, desktop/mobile controls and custom keyboard bindings
- Multiplayer networking and race-progress code
- Generated tracks, track assets and minimap modules
