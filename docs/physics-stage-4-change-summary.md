# Physics Stage 4 — Change Summary

## Scope

Stage 4 replaces the simplified gear-based acceleration calculation with an active engine, clutch, transmission and hybrid powertrain model. It builds on the Stage 3 four-wheel tyre and suspension solver.

## Main implementation

- Added `engine/physics/powertrain.js` with RPM-based torque interpolation, engine rotational inertia, idle governor, friction and engine braking, clutch engagement/slip, ratio/final-drive multiplication, drivetrain efficiency, shift interruption, rev limiting, gear-dependent speed limits, wheel torque distribution, and hybrid assistance/regeneration.
- Connected `updateDrivetrain()` to the new powertrain solver. The resulting per-wheel torque array is passed to the existing four-wheel vehicle dynamics system. The old predefined gear-acceleration calculation is no longer used for local-player propulsion.
- Preserved the existing `requestEngineStart()`, engine-start timer/interlock, engine-stall state, clutch controls, H-pattern gearbox gate, `updateAuto()`, and keyboard bindings.
- Kept manual H-pattern mode as the default. Automatic mode remains optional. Added an optional authentic transmission mode that can only be toggled while nearly stopped.
- Authentic mode uses Page Up / Page Down (or on-screen paddles). The LaFerrari exposes seven DCT ratios and manages clutch coupling; the Porsche exposes six sequential ratios, includes rev-matched downshifts and retains the low-speed clutch requirement. Neutral and Reverse remain selectable.
- Added hybrid state-of-charge telemetry for the LaFerrari and transmission mode/paddle controls to the UI.
- Corrected the LaFerrari to rear-wheel drive, consistent with published vehicle data and its existing rear-drive torque layout. Corrected the Porsche 992 GT3 R physics wheelbase to 2.507 m.
- Updated physics configuration validation to reject a soft limiter above the declared engine maximum RPM.

## Vehicle configuration

### Ferrari LaFerrari

- Naturally aspirated 6,262 cc V12, rated at approximately 800 CV / 588 kW.
- 120 kW HY-KERS motor and 2.3 kWh battery.
- Seven-speed dual-clutch transmission model; rear-wheel drive.
- Regenerative braking and battery state-of-charge tracking.

### Porsche 911 GT3 R (992)

- Naturally aspirated 4,194 cc rear-mounted flat-six, approximately 416 kW / 565 PS, maximum 9,250 rpm.
- Six-speed sequential dog-type transmission model; rear-wheel drive.
- Rev-matched downshift target and shift interruption; no hybrid motor.

## Estimates and assumptions

Publicly accessible manufacturer material does not provide a complete engine torque map, the full production gear-ratio set, final-drive ratio, reverse ratio, rotating-assembly inertia or the detailed shift/soft-limiter calibration used here. These values are labelled as estimates in the respective vehicle `physics-config.js` files. The Ferrari HY-KERS motor torque ceiling, regeneration limit, and initial battery state of charge are also simulation estimates; the published motor power and battery capacity are retained.

The 2026 Porsche GT3 R technical sheet is used for the GT3 R engine maximum RPM, output, displacement and transmission type. The physics model is an interactive simulation model, not an OEM ECU or factory service-data reproduction.

## Changed files relative to Stage 3

- `README.md`
- `cars/ferrari/js/config.js`
- `cars/ferrari/js/physics-config.js`
- `cars/ferrari/js/vehicle.js` (vehicle-ready transmission label only)
- `cars/porsche/js/config.js`
- `cars/porsche/js/physics-config.js`
- `engine/game-engine.js`
- `engine/physics/index.js`
- `engine/physics/powertrain.js` (new)
- `engine/physics/vehicle-dynamics.js`
- `tests/four-wheel-vehicle-dynamics.test.mjs`
- `tests/physics-architecture.test.mjs`
- `tests/powertrain.test.mjs` (new)
- `tests/powertrain-integration.test.mjs` (new)
- `ui/css/driving.css`
- `ui/js/keyboard-bindings.js`
- `ui/js/markup.js`

No GLB models, original wheel-rig hierarchies, steering pivots, rotor/caliper assemblies, audio assets, map assets, multiplayer transport files or race-position files were modified.
