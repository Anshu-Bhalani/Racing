# Physics stage 2 — test report

## Result

**Automated result: 16 passed, 0 failed.**  
All JavaScript files also passed Node's syntax check.

The four-wheel solver, tyre model and per-wheel brake distribution are active in
this stage. Suspension dynamics, physical collision damage and more detailed
powertrain simulation remain staged for later work. The existing engine,
clutch and gearbox remain the source of driver torque requests.

## Automated test coverage

The test suite was run with:

```bash
node --experimental-default-type=module --test tests/*.test.mjs
```

| Area | Checks | Result |
|---|---|---|
| Tyre friction | Four independent tyre results; combined longitudinal/lateral force is kept inside the friction ellipse; slip ratio and slip angle are finite | Passed |
| Drivetrain layouts | LaFerrari torque reaches all four wheels; Porsche torque reaches only the rear pair | Passed |
| Acceleration | Both vehicle configurations accelerate and produce per-wheel angular velocity | Passed |
| Wheelspin | High requested torque on a reduced-grip surface produces wheelspin telemetry without creating artificial straight-line lateral velocity | Passed |
| Braking and lock-up | Reduced-grip full braking produces locked-wheel states and high negative slip on both configurations | Passed |
| Cornering | Both configurations develop separate lateral tyre forces, yaw rate and lateral body velocity | Passed |
| Slide recovery | Both configurations reduce an initial lateral velocity after steering is released | Passed |
| Balance | Reducing front grip increases understeer relative to rear-grip loss; reducing rear grip increases oversteer | Passed |
| Low-speed steering | Steering at standstill does not create an artificial vehicle spin | Passed |
| Stage 1 timing | 120 fixed updates per second at both 60 FPS and 30 FPS; catch-up capped at 12 substeps; reset clears the accumulator | Passed |
| Vehicle configuration | Ferrari and Porsche have independent SI configurations | Passed |

## Representative simulation outputs

These are deterministic solver-harness measurements using each vehicle's own
configuration and a 1/120-second step. They are not claimed as measured real-car
performance figures or as a completed interactive browser test.

| Scenario | LaFerrari configuration | Porsche 992 GT3 R configuration |
|---|---:|---:|
| Speed after 2 seconds of straight acceleration at a 5.5 m/s² force request | 10.37 m/s | 10.35 m/s |
| Speed after 2 seconds of full braking from 30 m/s | 2.45 m/s | 2.52 m/s |
| Yaw rate after 3 seconds of cornering input | -0.767 rad/s | -0.919 rad/s |
| Lateral velocity after 2 seconds of neutral-steering slide recovery | 0.000 m/s | 0.000 m/s |

The separate low-grip braking test verifies all four wheels can reach a locked
state under the deliberately reduced friction configuration. The grip-balance
test verifies the expected relative understeer/oversteer response rather than
asserting a manufacturer-specific handling target.

## Integration checks

- `updateDrivetrain()` retains the existing engine-start, clutch, RPM, stall and
  manual/automatic gearbox logic, but passes a requested force to the physics
  solver instead of directly integrating chassis speed.
- `updateMotion()` calls the four-wheel solver from the existing fixed 120 Hz
  update loop. It does not create a second animation or driving loop.
- The runtime obtains all four contact positions from each loaded wheel rig's
  mount node after the existing model alignment and scaling. These positions
  are converted into car-local metres and are used for per-wheel contact
  velocity and yaw-moment calculations.
- `applyWheelRotations()` uses four separately interpolated wheel rotation
  angles. The existing steering pivots, wheel names, rotor/caliper hierarchy,
  model files and camera setup were not changed.
- The multiplayer update still publishes the local vehicle pose, heading,
  speed, yaw rate, steering and race progress. Remote vehicles continue to be
  updated from received network snapshots; the local four-wheel solver is not
  run for remote cars.
- Track boundary, registered track-component and multiplayer car collision
  paths remain in the existing game engine.

The physics unit tests use controlled four-wheel geometry derived from the
vehicle configuration. The runtime integration uses the actual transformed
wheel mount positions from the loaded GLB rigs. The live browser path was not
verified in this environment, so actual GLB load and rendered wheel motion
still require an interactive check on the target browser/device.

## Static checks

All `.js` files in the project passed:

```bash
find . -type f -name '*.js' -print0 | xargs -0 -n1 node --experimental-default-type=module --check
```

## Browser test limitation

A local HTTP server returned the project entry point successfully, but the
available headless Chromium process refused browser navigation with
`net::ERR_BLOCKED_BY_ADMINISTRATOR`. Consequently, interactive driving tests
for acceleration, braking, cornering, wheelspin, slide recovery, cockpit view,
audio and multiplayer were **not completed** here. The automated solver tests
above are successful, but they do not replace those in-browser checks.

## Calibration note

The Ferrari and Porsche tyre, inertia, brake and aerodynamic values are
independent starting estimates for this simulation. They are not
manufacturer-certified telemetry and will need in-game calibration against
repeatable speed, braking-distance and cornering targets on the actual tracks.
