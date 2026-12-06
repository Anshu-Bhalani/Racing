# Physics architecture — stage 1 test report

Date: 6 December 2026

## Implemented

- Fixed 120 Hz physics clock with a separate accumulator.
- Maximum 12 physics substeps per render frame and a 100 ms accepted frame-delta cap.
- Excess simulation backlog is discarded safely to avoid a spiral of death.
- Local vehicle pose and wheel rotation are interpolated for the Three.js render frame.
- Accumulator/interpolation state is reset while the document is hidden, in the multiplayer lobby, and in the track-component viewer.
- Added separated interfaces for vehicle dynamics, tyres, suspension, powertrain, braking, aerodynamics and collision damage.
- Added independent Ferrari and Porsche physics configuration files using SI units.
- Existing drivetrain, steering, clutch, gearbox, local track collision, multiplayer race state and remote network-driven car presentation remain connected.

## Automated checks

Command:

```sh
node --experimental-default-type=module --test tests/physics-architecture.test.mjs
```

Result: **6 passed, 0 failed**.

The tests cover one second of simulation at 30 FPS and 60 FPS (both produce 120 fixed steps), the 12-substep catch-up limit, accumulator reset, independent SI vehicle configurations and the registered architecture-only physics systems.

JavaScript syntax checks passed for all JavaScript files under `engine/`, `cars/`, `ui/` and `map/`. The original 149 project files outside the intended change set were byte-for-byte verified unchanged.

## Runtime test limitation

The project was served locally and a headless Chromium launch was attempted. The browser did not finish the page/model load within the execution window, so a full interactive driving session could not be verified here. This report therefore does not claim that steering, sound, wheel animation, cockpit camera or multiplayer were manually exercised in a live browser after this change. Those existing systems were preserved in code and checked for unchanged integration points where possible.

## Stage-one scope

The new tyre, suspension, chassis force, powertrain, braking, aerodynamics and collision-damage modules are explicit interfaces only and currently return `implemented: false`. They do not add forces to the active car. The values in the vehicle physics configs are starting estimates for later calibration, not manufacturer-certified data.
