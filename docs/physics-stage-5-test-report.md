# Physics Stage 5 — Test Report

## Result

**58 automated tests passed; 0 failed.** All 42 JavaScript source/test files pass `node --check`. Relative local import paths were checked and no missing relative imports were found.

## Stage 5 tests

1. ABS OFF permits low-grip wheel lock; ABS Level 5 modulates individual pressure and reduces measured braking slip.
2. Brake-balance selection changes front/rear wheel brake torque distribution.
3. Repeated braking heats the brake discs and triggers brake fade that reduces delivered torque.
4. Releasing the brakes cools hot discs.
5. Rear limited-slip differential transfers acceleration torque toward the slower rear wheel while preserving axle torque sum.
6. Porsche GT3 R differential configuration provides stronger locking than the LaFerrari configuration.
7. Traction control cuts drive torque when measured driven-wheel slip exceeds the selected target.
8. Traction control OFF leaves drive torque uncut.
9. TC intervention reaches the four-wheel solver and reduces total rear drive torque.
10. Engine braking is not misidentified as driven-wheel spin.
11. Stability control applies an individual corrective brake and drive-torque intervention for excess yaw.
12. Stability control improves lateral/yaw recovery in the tested oversteer state without an artificial speed cut.
13. Combined braking and cornering remains within the tyre friction ellipse for both vehicles.
14. Settings sheet contains ABS, TC, stability control and brake-balance controls and passes them into the physics integration.

## Previous-stage regression tests

The full test suite also re-ran Stage 1 fixed-step timing, Stage 2 four-wheel tyre forces and slide recovery, Stage 3 suspension/weight transfer, and Stage 4 engine/gearbox/hybrid tests. They all pass.

Test command:

```sh
node --test tests/*.test.mjs
```

Final test summary:

```text
1..58
# tests 58
# pass 58
# fail 0
```

Syntax validation:

```sh
find . -type f -name '*.js' -print0 | while IFS= read -r -d '' f; do node --check "$f"; done
find . -type f -name '*.mjs' -print0 | while IFS= read -r -d '' f; do node --check "$f"; done
```

Import validation: every relative static/dynamic import target found by the project scan exists. External browser imports (`three`, addons and Trystero) remain on the existing CDN import map.

## Asset preservation

Compared against the supplied Stage 4 ZIP:

- All 177 original archive files are still present.
- Ferrari and Porsche GLB model files are byte-identical.
- Ferrari and Porsche audio files are byte-identical.
- Both `cars/*/js/vehicle.js` wheel-rig files are byte-identical.
- No car model hierarchy or exported asset was modified.
- Stage 5 adds the `differential.js`, `driver-assists.js`, `advanced-braking-assists.test.mjs`, and two Stage 5 documentation files.

## Browser/manual test limitation

A headless Chromium launch against the local HTTP server timed out before a usable DOM snapshot was returned. Therefore the Settings sheet's rendered appearance, touch interaction, brake/wheel telemetry in the live 3D session, cockpit visuals and actual multiplayer session were not verified in-browser in this run. The physics controller and closed-loop behaviour were tested directly with deterministic Node simulations. The new controls are native Settings-sheet inputs and read by the existing engine loop.

## Remaining tuning

The Stage 5 values are simulation estimates. Please evaluate hot braking, braking while turning, traction-control intervention at launch, LSD behaviour on corner exit, and ESC intervention with each vehicle in the actual browser build. The simulator is not intended as a certified vehicle dynamics or motorsport ECU model.
