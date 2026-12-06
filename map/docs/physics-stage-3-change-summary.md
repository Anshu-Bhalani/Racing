# Physics Stage 3 — suspension and weight transfer change summary

## Implemented

1. Replaced the Stage 1 suspension placeholder with an active four-corner sprung-mass model in `engine/physics/suspension.js`.
2. Added independent spring and damper response, compression/rebound limits, progressive bump stops, front/rear anti-roll bars, road-height inputs and per-corner normal loads.
3. Added longitudinal and lateral weight transfer. Acceleration loads the rear axle; braking loads the front axle; cornering loads the outside tyres. Combined braking/cornering is evaluated in the same four-corner calculation.
4. Included aerodynamic downforce in vertical tyre load and passed the resulting four normal loads directly into `evaluateTyrePhysics()`.
5. Added damped chassis heave, pitch and roll response derived from spring deflections. Replaced the former acceleration-only pitch/roll assignment in `game-engine.js`.
6. Added 40 Hz downward sampling of the existing scene meshes, feeding separate road heights to each wheel at the 120 Hz physics step. Failed samples retain the last known surface height, with a zero-metre flat-road default.
7. Added independent vertical presentation for the original four wheel mounts, clamped to each vehicle's configured compression and droop travel. Existing steering/spin pivots, brake rotors and calipers are not reparented or renamed.
8. Updated both vehicle physics configurations with different spring, damper, anti-roll, travel, bump-stop and body-response settings.
9. Preserved the fixed-step loop, tyre force solver, engine/clutch/gearbox integration, collision systems and network-driven remote vehicle path.

## Files changed

- `engine/physics/suspension.js`
- `engine/physics/index.js`
- `engine/physics/vehicle-dynamics.js`
- `engine/game-engine.js`
- `cars/ferrari/js/physics-config.js`
- `cars/porsche/js/physics-config.js`
- `engine/physics/README.md`
- `README.md`
- `tests/physics-architecture.test.mjs`
- `tests/four-wheel-suspension.test.mjs` (new)
- `docs/physics-stage-3-change-summary.md` (new)
- `docs/physics-stage-3-test-report.md` (new)

## Preserved files and assets

The Ferrari and Porsche `vehicle.js` wheel setup files, both GLB models,
audio files, UI, controls, map assets and multiplayer implementation are not
modified by Stage 3. Wheel visual travel is applied to each already-created
mount and does not change GLB hierarchy.

## Calibration caveat

The spring/damper and geometry settings are simulator starting estimates.
They are not sourced from manufacturer setup sheets. Final tuning requires
interactive browser driving on the actual generated and component-based tracks.
