# Stage 12 — Physics-Driven Audio, Cockpit Feedback and Performance

## Baseline

Stage 12 was built from `Ferrari_Porsche_Simulator_Physics_Architecture_Stage11.zip`. The existing vehicle GLBs, wheel rigs, car audio folders, keyboard bindings, multiplayer modules and camera anchor constants were preserved.

## Automated results

- **167/167 Node test cases passed** (`node --experimental-default-type=module --test tests/*.test.mjs`).
- **47/47 JavaScript files passed syntax checks** with Node's module syntax checker.
- **All relative JavaScript import paths resolved** in a static import-path scan.
- **59 Ferrari audio manifest clips and 48 Porsche audio manifest clips** were checked. Every referenced clip exists in its own vehicle audio directory and is non-empty.
- Representative Ferrari/Porsche engine, Ferrari aero and Porsche rolling MP3 files were identified by `file` and `ffprobe` as MP3 audio at 44.1 kHz, mono.
- Both original GLB JSON chunks were inspected. Ferrari headlight and brake-light nodes and Porsche headlight, rear-light and `WIPER` nodes exist. Neither model exposes a distinct turn-signal/indicator node.
- A local static server returned HTTP 200 for `index.html`.

## What the automated tests cover

1. Physics audio signals use the live wheel, powertrain, braking, suspension and aerodynamic state. With physics state absent, wheel slip, tyre squeal, brake work and aero signals remain zero rather than being guessed from pedal input.
2. Engine load, wheelspin, wheel lock, kerb transitions, ABS level, brake work, brake thermal power, wheel temperatures, suspension compression/rebound and downforce are mapped from their simulation state.
3. Ferrari HY-KERS motor torque, motor power, gearbox-input speed and regenerative power control the procedural hybrid audio signal. The Porsche configuration produces no hybrid signal.
4. The engine thermal estimate heats from combustion power and cools from base and airflow cooling. Thermal config values are documented estimates, not OEM temperature specifications.
5. All audio manifest references resolve to clips in the selected car's own folder. The Porsche pack does not load missing Ferrari tyre/aero clips.
6. Original model nodes are checked for lights and Porsche wipers; no unsupported turn-signal node is invented.
7. Feedback preferences, touch-only haptic gating, model-template cache, mobile mirror resolution, adaptive render functions and existing instanced track-component rendering are checked.

## Baseline preservation checks

No project files were removed. These files are byte-identical to Stage 11:

- `ui/js/keyboard-bindings.js`
- `engine/multiplayer.js`
- `engine/race-positions.js`
- `cars/ferrari/js/vehicle.js` and `cars/porsche/js/vehicle.js`
- `cars/ferrari/js/audio-manifest.js` and `cars/porsche/js/audio-manifest.js`
- `cars/ferrari/model/ferrari.glb` and `cars/porsche/model/porsche.glb`
- `cars/ferrari/audio/` and `cars/porsche/audio/`
- `map/js/rendering/track-components.js`

The cockpit camera anchor constants are unchanged. `applyRenderProfile()` and `updateAdaptiveRenderScale()` are byte-identical to Stage 11. The existing mirror geometry and update staggering remain; touch devices use 128 × 128 mirror targets and desktop uses 256 × 256. Existing repeated track components already use `THREE.InstancedMesh`, so their rendering implementation was not replaced.

## Browser and device verification limits

The local HTTP server served the project, but headless Chromium did not complete a screenshot/navigation before the execution timeout. Consequently, this report does **not** claim visual/runtime verification for:

- Ferrari and Porsche audio balance or listening quality.
- Visible headlight/brake-light brightness or Porsche wiper sweep direction/clearance.
- Cockpit warning badge placement on an actual rendered dashboard.
- PC keyboard driving, mobile touchscreen driving or device haptics.
- Live multiplayer lobby idling and multiplayer driving.
- Measured FPS, frame-time, GPU memory or texture-memory improvement on physical devices.

Those behaviours require manual testing in a normal desktop browser and on a supported touch device. The Stage 12 automated tests validate the data mapping, asset references, source integration and structural invariants; they do not substitute for listening or visual inspection.

## Known asset limitations

- Ferrari: the original V12 clips are retained. The Ferrari audio folder has no dedicated HY-KERS motor recording, so a restrained procedural electric whine is synthesized only when the powertrain reports actual motor torque/power or regeneration. It is not represented as an OEM recording.
- Porsche: the original flat-six clips are retained. The Porsche manifest has no aero or tyre-squeal/lockup/skid recordings; these missing channels use low-level procedural wind, rolling and tyre-noise layers. No Ferrari sound is substituted.
- Ferrari GLB: no windshield-wiper hierarchy was found, so the wiper control reports unavailable for Ferrari.
- Neither GLB includes an identifiable turn-signal indicator mesh/node, so no turn-signal animation was fabricated.
- Engine-temperature warnings use per-car thermal-response estimates. These are simulator calibration values, not manufacturer coolant-temperature telemetry.

## Final result

The automated suite, syntax checks, relative-import scan, asset-manifest checks and ZIP integrity checks pass. Browser visuals, sound quality, physical-device controls and multiplayer runtime remain unverified in this environment.
