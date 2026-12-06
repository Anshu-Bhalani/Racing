# Physics Architecture Stage 8 — Test Report

## Scope

Stage 8 adds a separate Physics Testing workspace, live telemetry sourced from the active vehicle solver, repeatable offline test scenarios, local result history, and developer diagnostics. The normal driving HUD is not expanded; the entry point is in **Settings → Telemetry → Open testing**.

The offline test runner creates independent vehicle and powertrain state and advances the same `stepPowertrain()` and `stepVehicleDynamics()` functions used by the game. It does not control the live car and does not join, publish to, or simulate multiplayer participants.

## Validation results

| Validation | Result |
|---|---:|
| Automated project tests | **108 passed / 108 total** |
| JavaScript syntax checks | **50 passed / 50 total** |
| Failed automated tests | **0** |
| ZIP integrity | **Passed** |
| Removed baseline files | **0** |

Run the full automated suite with:

```sh
node --experimental-default-type=module --test tests/*.test.mjs
```

The syntax validation used `node --experimental-default-type=module --check` against every `.js` and `.mjs` file.

## Repeatable physics-run measurements

The following are outputs from the current calibrated simulation modules using the vehicle physics configurations and their configured reference wheel geometry. They are model test results, **not manufacturer performance claims or validated real-world test data**.

| Scenario metric | Ferrari LaFerrari | Porsche 911 GT3 R |
|---|---:|---:|
| 0–100 km/h acceleration | 6.55 s | 7.43 s |
| 100–0 km/h braking distance | 47.81 m | 40.85 m |
| 200–0 km/h braking distance | 187.50 m | 151.55 m |
| Constant-radius maximum lateral G | 1.01 g | 0.93 g |
| Slalom maximum lateral G | 1.45 g | 1.60 g |
| Wheel-spin maximum longitudinal slip ratio | 4.875 | 3.893 |
| Kerb-test maximum suspension travel | 27.3 mm | 28.4 mm |
| Dry 100–0 km/h braking distance | 47.81 m | 40.85 m |
| Wet 100–0 km/h braking distance | 48.98 m | 42.89 m |

The test runner also records maximum speed, maximum longitudinal G, maximum slip angle, maximum downforce, run duration, distance, final RPM/gear, and hybrid battery state where applicable.

### Geometry provenance

When the selected vehicle is loaded in the simulator, its four wheel mount coordinates and wheel radii are copied from the existing `vehicle.js` wheel rig into the live telemetry snapshot. A single-car test uses those measured hardpoints when they match the selected model. In a two-car comparison, only the currently loaded car can provide live rig geometry; the other car uses its own declared physics-configuration geometry. The result records `wheelLayoutSource` and `wheelbaseUsedM` so this distinction is visible in saved records.

## Telemetry verification

The live telemetry projection is fed from `fourWheelPhysicsState`, `powertrainState`, the active vehicle physics configuration, live controls, and the collision-damage state. The displayed values include:

- Vehicle speed, engine RPM/torque, gear, throttle, clutch, steering angle and longitudinal/lateral G.
- Brake pressure read from each wheel's hydraulic pressure state in `braking.js`, including ABS pressure modulation.
- Individual wheel speed, longitudinal slip ratio, slip angle, longitudinal/lateral tyre force, tyre temperature, brake temperature and suspension compression.
- Aerodynamic downforce, overall and category damage, and LaFerrari battery charge.

Tyre temperature was not previously part of the wheel state. Stage 8 adds a per-wheel thermal integration based on tyre slip/friction work and airflow cooling, using the individual vehicle's thermal parameters. It is not a displayed fixed constant.

## Developer diagnostics

The diagnostics panel is hidden by default and appears only when the page URL includes `?physicsDev=1`. It reports non-finite state fields, extreme speed/acceleration/yaw/slip/suspension values, physics-step timing overruns, warning counts and maximum measured update cost.

## Local result storage

Users explicitly save the current result set through **Save results locally**. Compact scenario metrics and a timestamp are stored in browser `localStorage` under `fp-physics-test-results-v1`. The most recent 40 runs are retained. Saved results can be reviewed or cleared in the testing workspace.

## Isolation and compatibility checks

- Physics Testing entry and run handlers reject multiplayer mode.
- The test runner does not import or call multiplayer/network modules.
- Test state is created independently for every run.
- Existing H-pattern, authentic transmission and normal Settings keyboard bindings are unchanged.
- The existing driving HUD remains uncluttered; all additional telemetry is inside the separate overlay.
- Stage 1–7 regression tests continue to pass.
- All existing vehicle models, textures and audio assets remain unchanged from Stage 7.

## Browser verification limitation

The automated simulation, UI markup integration, local-storage wiring, event wiring and syntax checks passed. A headless Chromium launch did not return a usable page capture before its timeout in this environment. Therefore, actual visual layout, user interaction in a full browser, and live driving telemetry appearance remain unverified here and should be checked in the target browser.
