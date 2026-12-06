# Physics Stage 5 — Change Summary

## Scope

Implemented advanced per-wheel braking, ABS, traction control, a rear limited-slip differential, optional stability control, and driver-assistance settings on top of the Stage 4 project. The existing 120 Hz simulation loop remains the only local physics loop.

## Changed files

- `engine/physics/braking.js` — independent hydraulic brake torque, per-wheel ABS pressure modulation, brake temperature, airflow cooling, and fade.
- `engine/physics/driver-assists.js` — driven-wheel slip monitoring, traction-control torque intervention, yaw-error stability control, and individual corrective brake requests.
- `engine/physics/differential.js` — rear limited-slip torque transfer using speed difference, acceleration/deceleration locking, preload, and torque-bias limits.
- `engine/physics/vehicle-dynamics.js` — connects ABS/TC/ESC/LSD into the existing wheel/tyre force calculations; records brake and assist telemetry.
- `engine/physics/index.js` — registers the differential and driver-assistance systems.
- `cars/ferrari/js/physics-config.js` — LaFerrari brake thermal/ABS and milder road-hypercar LSD estimates.
- `cars/porsche/js/physics-config.js` — GT3-oriented brake thermal/ABS and stronger LSD estimates.
- `engine/game-engine.js` — reads live settings, passes them into the local physics step, and feeds TC/stability torque intervention back into the powertrain throttle calculation.
- `ui/js/markup.js` — adds ABS, traction control, stability control, and brake-balance controls to the existing Settings sheet.
- `ui/js/main.js` — restores and saves assistance preferences locally and updates the settings summary; no keyboard bindings were added.
- `ui/css/modern-ui.css` — styles the new settings controls.
- `engine/physics/README.md`, `README.md` — documents the active systems and calibration limits.
- `tests/advanced-braking-assists.test.mjs` — Stage 5 regression tests.
- `tests/physics-architecture.test.mjs`, `tests/four-wheel-vehicle-dynamics.test.mjs` — updates previous-stage assertions for the now-active ABS/assistance systems and explicitly test wheel locking with ABS OFF.

## Behaviour

### Braking and ABS

Brake torque is allocated per wheel using front/rear bias. The Settings sheet offers vehicle-default balance or selectable front-bias values. ABS supports OFF and five levels. Each wheel uses its measured braking slip to reduce/rebuild its own pressure scale. Hydraulic torque continues through the wheel angular dynamics and tyre friction ellipse.

Each brake rotor stores temperature. Brake torque multiplied by wheel angular speed produces heat input; speed-dependent cooling removes heat. Configured estimated fade thresholds reduce delivered torque as temperature rises. The LaFerrari and Porsche use separate rotor heat capacities, cooling and fade settings. Ferrari regenerative braking remains upstream of hydraulic pressure demand.

### Traction control

TC supports OFF and five levels. It measures driven-wheel slip ratio from the real contact-patch speed and simulated angular velocity. Excess slip reduces the engine/drive torque request through the powertrain and the wheel torque output. It does not reduce vehicle speed directly. Engine braking is excluded from positive wheelspin detection.

### Rear limited-slip differential

Both vehicles are rear-wheel drive and have a configured rear LSD. The solver uses individual rear wheel speeds, acceleration/deceleration locking fractions, preload, locking gain and a torque-bias cap. Under power it transfers torque toward the slower rear wheel; coast/engine braking uses the configured deceleration-lock behaviour. Ferrari and Porsche values differ and are simulation estimates, not published OEM service settings.

### Stability control

When enabled, a yaw-rate target is calculated from speed, steering angle and wheelbase. Excess yaw error combined with lateral motion can request a corrective front-wheel brake torque and reduce drive torque. The brake intervention is passed through the brake thermal/fade and tyre-force path. It does not apply a scripted scalar speed cut.

### Settings

Settings exposes ABS, TC, stability control and brake balance. Defaults are ABS Level 3, TC Level 3 and stability control ON; brake balance uses the active vehicle's configured default (62% Ferrari, 64% Porsche). Choices are persisted in local browser storage. No existing key bindings were changed or added. Manual H-pattern remains the default transmission mode.

## Preserved

- Ferrari and Porsche GLB models, audio assets, and `cars/*/js/vehicle.js` wheel-rig hierarchy files are unchanged from the Stage 4 ZIP.
- Existing wheel steering/rotation pivots, rotors and calipers are untouched.
- Existing engine, clutch, gearbox, powertrain, suspension, tyre, camera, map, multiplayer, track and race systems remain in the same project structure.
- Remote multiplayer cars remain network-driven; driver-assistance physics runs only on the local car's existing force solver.

## Calibration notes

The ABS slip targets and pressure rates, rotor thermal capacities/cooling/fade thresholds, and LSD preload/locking/torque-bias values are estimated simulation starting points. They are not OEM control-unit maps or factory setup sheets. Further interactive tuning is needed for brake pedal feel, hot-lap thermal behaviour, and each vehicle's preferred TC/ABS/ESC maps.
