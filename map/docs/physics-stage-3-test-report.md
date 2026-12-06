# Physics Stage 3 — test report

## Automated test summary

**25 automated tests passed; 0 failed.** The complete test command was:

```bash
node --test tests/*.test.mjs
```

The test suite includes the previous fixed-step, tyre-force, braking, steering,
wheelspin, locking, grip-balance and slide-recovery regressions, plus nine new
suspension/weight-transfer tests.

## New suspension tests

| Test | Result |
|---|---|
| Static four-corner loads balance vehicle weight for both cars | Passed |
| Acceleration transfers load rearward and braking transfers load forward | Passed |
| Left and right cornering load the outside tyres | Passed |
| Combined braking and cornering retains finite non-negative corner loads | Passed |
| Raised kerb compresses an individual corner and engages bump stop | Passed |
| Suspension damping settles after returning to flat road | Passed |
| Dynamic suspension loads feed tyre normal load and grip calculations | Passed |
| Uneven road heights affect integrated chassis, wheel loads and tyre grip | Passed |
| Ferrari and Porsche use distinct suspension calibration | Passed |

The automated suspension tests execute both vehicle configurations. The kerb
case supplies a 0.12 m raised surface to the front-left wheel; travel remains
bounded by the configured damper limit and produces body pitch/roll response.
The settling case then returns the vehicle to a level surface and verifies the
suspension oscillation energy decays.

## Regression tests retained

- 120 Hz fixed-step clock at 60 FPS and 30 FPS.
- Long-frame substep cap and clock reset.
- Ferrari AWD and Porsche RWD power distribution.
- Four-wheel tyre friction ellipse saturation.
- Acceleration, wheelspin and wheel locking.
- Cornering, understeer/oversteer grip response, low-speed steering and slide
  recovery.

## Integration checks

- `vehicle-dynamics.js` now calls `stepSuspension()` before tyre-force
  evaluation and supplies the returned per-wheel normal loads to the tyre model.
- Chassis position Y, pitch and roll are sourced from suspension body state.
- Each visual wheel mount receives bounded vertical movement; original
  `cars/ferrari/js/vehicle.js` and `cars/porsche/js/vehicle.js` are unchanged.
- Surface height sampling excludes the local car and remote multiplayer car
  groups. Remote cars continue to use network states and are not simulated by
  the local suspension solver.
- Existing XZ collision resolution retains the suspension-derived chassis Y.

## Validation limitations

The automated tests exercise the suspension/vehicle solvers in Node and verify
source-level integration. A headless Chromium smoke-test was attempted against
the local static server, but Chromium did not return a DOM before the execution
timeout, so interactive browser driving could not be verified. The tests also
do not prove that every generated track/GLB mesh is a suitable downward-raycast
surface. A live browser driving session is still required to calibrate ride
height, kerb contact, wheel travel and chassis pitch/roll for both cars. No claim
of manufacturer-accurate suspension data is made.
