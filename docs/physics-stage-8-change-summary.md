# Physics Architecture Stage 8 — Changed-file Summary

## New files

- `engine/physics/telemetry.js` — maps active solver, powertrain, controls and damage state into a read-only telemetry snapshot. Includes loaded four-wheel rig coordinates for provenance and offline tests.
- `engine/physics/physics-diagnostics.js` — checks numeric validity, extreme physics values, stability warnings and 120 Hz update-cost overruns.
- `engine/physics/testing.js` — isolated deterministic test runner for 0–100, 100–0, 200–0, constant-radius cornering, slalom, wheelspin, kerb/suspension and dry/wet braking tests. Uses production powertrain and vehicle-dynamics modules.
- `ui/css/physics-testing.css` — separate responsive styling for the physics laboratory, telemetry grids, wheel table, result history and diagnostics.
- `tests/physics-telemetry-testing.test.mjs` — 17 tests for telemetry projection, hydraulic pressure, diagnostics, scenarios, both cars, measured wheel geometry, comparison and local-only UI integration.
- `docs/physics-stage-8-test-report.md` — automated results, measured scenario values and verification limitations.

## Modified files

- `cars/ferrari/js/physics-config.js` — adds Ferrari-specific tyre thermal capacity, cooling and heat-generation parameters.
- `cars/porsche/js/physics-config.js` — adds Porsche-specific tyre thermal capacity, cooling and heat-generation parameters.
- `engine/game-engine.js` — publishes live physics telemetry snapshots from the active 120 Hz vehicle update; inspects physics values and timing for developer diagnostics.
- `engine/physics/tyre-physics.js` — integrates each tyre's temperature from slip/friction work and airflow cooling.
- `engine/physics/vehicle-dynamics.js` — carries tyre temperature and hydraulic brake-pressure outputs through each wheel state and reset.
- `engine/physics/braking.js` — records per-wheel hydraulic pressure after brake-pedal and ABS modulation, making pressure telemetry a real solver output.
- `ui/css/main.css` — imports the new dedicated testing stylesheet.
- `ui/js/markup.js` — adds the Physics Testing entry in Settings → Telemetry and a separate full-screen testing overlay with all requested telemetry, scenarios, results, history and hidden diagnostics.
- `ui/js/main.js` — opens/closes the testing overlay, renders telemetry, runs selected scenarios and comparisons, gates test execution during multiplayer, and saves/clears local result history.
- `README.md` — documents Stage 8 testing and telemetry behaviour.

## Behaviour notes

- Live telemetry values are read from the active four-wheel solver, powertrain state, braking state, controls and damage state. Brake pressure is exposed by the braking solver and includes ABS pressure modulation.
- The thermal model is per wheel and integrates force/slip work against configured thermal capacity and airflow cooling.
- Scenario runs use independent state and the production solver modules. They do not mutate the live player state or access network sessions.
- The active loaded car's wheel-rig positions are reused by a matching single-car scenario. A two-car comparison uses loaded rig geometry for the active car and physics-config geometry for the other car when its model is not loaded.
- Saved local history stores concise metrics rather than full physics state and retains at most 40 runs.
- Developer diagnostics remain hidden unless `?physicsDev=1` is present in the URL.

## Preservation

- No source files were removed.
- All 109 existing car-side model, texture and audio assets compare byte-identically with Stage 7.
- Existing multiplayer code, track generation, vehicle GLBs, wheel rigs, audio, cameras and driving controls were not replaced.
